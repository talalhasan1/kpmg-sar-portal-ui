import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import { AssessmentDetails, VendorReputationCurrentStatus, VendorReputationLiveEvidence, VendorReputationView } from '../api/api.models';
import { EntraAuthService } from '../auth/entra-auth.service';
import { VendorReputationComponent } from './vendor-reputation.component';

class FakeEntraAuthService {
  enabled = false;
  userId = signal<string | null>('owner-oid');
  isAdmin = signal(false);

  isEnabled(): boolean { return this.enabled; }
  canActOnOwnedSar(): boolean { return true; }
}

class FakeSarApiService {
  currentQueue: VendorReputationCurrentStatus[] = [];
  currentFallback = vendorCurrent('running');
  detailsResponse = vendorAssessmentDetails('owner-oid');
  viewResponse = vendorView('high', 'High risk rationale.');
  detailsCalls = 0;
  currentCalls = 0;
  viewCalls = 0;
  evidenceCalls = 0;
  verifyCalls = 0;
  hitlCalls = 0;

  getVendorReputationCurrent() {
    this.currentCalls += 1;
    return of(this.currentQueue.shift() || this.currentFallback);
  }

  getAssessmentDetails() {
    this.detailsCalls += 1;
    return of(this.detailsResponse);
  }

  getVendorReputationView() {
    this.viewCalls += 1;
    return of(this.viewResponse);
  }

  getVendorReputationLiveEvidence() {
    this.evidenceCalls += 1;
    return of(liveEvidence());
  }

  verifyVendorTrustCenter() {
    this.verifyCalls += 1;
    return of({ status: 'accepted' });
  }

  submitVendorHitlReview() {
    this.hitlCalls += 1;
    return of({ status: 'accepted' });
  }
}

describe('VendorReputationComponent polling', () => {
  let api: FakeSarApiService;
  let auth: FakeEntraAuthService;
  let fixture: ComponentFixture<VendorReputationComponent>;
  let component: VendorReputationComponent;

  beforeEach(() => {
    api = new FakeSarApiService();
    auth = new FakeEntraAuthService();
    TestBed.configureTestingModule({
      imports: [VendorReputationComponent],
      providers: [
        { provide: SarApiService, useValue: api },
        { provide: EntraAuthService, useValue: auth },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'assessment-1' } } } }
      ]
    });
    fixture = TestBed.createComponent(VendorReputationComponent);
    component = fixture.componentInstance;
    component.assessmentId.set('assessment-1');
    component.jobId.set('job-1');
  });

  afterEach(() => fixture.destroy());

  it('continues polling requested, queued, running, and retry statuses', fakeAsync(() => {
    api.currentQueue = [
      vendorCurrent('requested'),
      vendorCurrent('queued'),
      vendorCurrent('running'),
      vendorCurrent('retry'),
      vendorCurrent('completed', 'job-1')
    ];

    component.loadReport();
    expect(api.currentCalls).toBe(1);
    expect(api.viewCalls).toBe(0);

    tick(2000);
    expect(api.currentCalls).toBe(2);
    expect(api.viewCalls).toBe(0);
    tick(2000);
    expect(api.currentCalls).toBe(3);
    tick(2000);
    expect(api.currentCalls).toBe(4);
    tick(2000);
    expect(api.currentCalls).toBe(5);
    expect(api.viewCalls).toBe(1);
    expect(api.evidenceCalls).toBe(1);
  }));

  it('loads view and evidence for completed_with_limitations and stops', fakeAsync(() => {
    api.currentQueue = [vendorCurrent('completed_with_limitations', 'job-1')];

    component.loadReport();
    tick(4000);

    expect(api.currentCalls).toBe(1);
    expect(api.viewCalls).toBe(1);
    expect(api.evidenceCalls).toBe(1);
    expect(component.report()).toBe(api.viewResponse);
  }));

  it('loads available job data and stops at awaiting_hitl_review', fakeAsync(() => {
    api.currentQueue = [vendorCurrent('awaiting_hitl_review', 'job-1')];

    component.loadReport();
    tick(4000);

    expect(api.viewCalls).toBe(1);
    expect(api.evidenceCalls).toBe(1);
    expect(component.soc2Status()).toBe('Available');
  }));

  ['failed', 'cancelled'].forEach(status => {
    it(`stops polling at ${status}`, fakeAsync(() => {
      api.currentQueue = [vendorCurrent('running'), vendorCurrent(status)];

      component.loadReport();
      tick(2000);
      tick(4000);

      expect(api.currentCalls).toBe(2);
      expect(api.viewCalls).toBe(0);
      expect(component.loading()).toBeFalse();
    }));
  });

  it('starts polling after Trust Center verification succeeds without repeating the POST', fakeAsync(() => {
    api.currentQueue = [vendorCurrent('running'), vendorCurrent('completed', 'job-1')];
    component.trustCenterUrl.set('https://trust.vendor.com');
    component.assessmentDetails.set(vendorAssessmentDetails('owner-oid', 'AWAITING_CHECKLIST_REVIEW'));

    component.verifyTrustCenter();
    expect(api.verifyCalls).toBe(1);
    tick(2000);
    tick(2000);

    expect(api.verifyCalls).toBe(1);
    expect(api.viewCalls).toBe(1);
    expect(api.evidenceCalls).toBe(1);
  }));

  it('polls current status after HITL review succeeds without repeating the POST', fakeAsync(() => {
    api.currentQueue = [vendorCurrent('running'), vendorCurrent('completed', 'job-1')];
    component.assessmentDetails.set(vendorAssessmentDetails('owner-oid', 'AWAITING_CHECKLIST_REVIEW'));

    component.submitHitlReview();
    expect(api.hitlCalls).toBe(1);
    expect(api.currentCalls).toBe(0);
    tick(2000);
    tick(2000);

    expect(api.hitlCalls).toBe(1);
    expect(api.viewCalls).toBe(1);
    expect(api.evidenceCalls).toBe(1);
  }));

  it('does not load view or evidence while the job is running', fakeAsync(() => {
    api.currentQueue = [vendorCurrent('running'), vendorCurrent('queued')];

    component.loadReport();
    tick(2000);
    tick(2000);

    expect(api.viewCalls).toBe(0);
    expect(api.evidenceCalls).toBe(0);
  }));

  it('does not load view when a terminal status has no job id', () => {
    api.currentQueue = [vendorCurrent('completed')];

    component.loadReport();

    expect(api.viewCalls).toBe(0);
    expect(api.evidenceCalls).toBe(0);
  });

  it('cancels polling when the component is destroyed', fakeAsync(() => {
    api.currentQueue = [vendorCurrent('running')];

    component.loadReport();
    tick(2000);
    expect(api.currentCalls).toBe(2);

    fixture.destroy();
    tick(6000);

    expect(api.currentCalls).toBe(2);
  }));

  it('keeps only one polling subscription active', fakeAsync(() => {
    api.currentQueue = [vendorCurrent('completed', 'job-1')];

    component.pollVendorReputation();
    component.pollVendorReputation();
    tick(2000);

    expect(api.currentCalls).toBe(1);
    expect(api.viewCalls).toBe(1);
  }));

  it('treats the polling timeout as still processing', fakeAsync(() => {
    api.currentFallback = vendorCurrent('running');

    component.loadReport();
    tick(60000);

    expect(component.actionSuccess()).toContain('still underway');
    expect(component.loading()).toBeFalse();
    expect(api.verifyCalls).toBe(0);
    expect(api.hitlCalls).toBe(0);
  }));

  it('loads assessment ownership details in addition to Vendor Reputation data', () => {
    component.ngOnInit();

    expect(api.detailsCalls).toBe(1);
    expect(api.currentCalls).toBe(1);
    expect(component.assessmentDetails()?.owner?.userId).toBe('owner-oid');
  });

  it('allows the owner to use Vendor Reputation mutation controls', () => {
    auth.enabled = true;
    component.assessmentDetails.set(vendorAssessmentDetails('owner-oid', 'AWAITING_CHECKLIST_REVIEW'));
    component.jobId.set('job-1');
    component.trustCenterUrl.set('https://trust.vendor.com');

    component.verifyTrustCenter();
    component.submitHitlReview();

    expect(component.canWriteAssessment()).toBeTrue();
    expect(api.verifyCalls).toBe(1);
    expect(api.hitlCalls).toBe(1);
  });

  it('keeps HITL editable for an owner awaiting HITL review', () => {
    auth.enabled = true;
    component.assessmentDetails.set(vendorAssessmentDetails('owner-oid', 'AWAITING_CHECKLIST_REVIEW'));
    component.jobId.set('job-1');
    component.trustCenterUrl.set('https://trust.vendor.com');
    component.currentStatus.set('completed');

    component.verifyTrustCenter();
    component.submitHitlReview();

    expect(component.canWriteAssessment()).toBeTrue();
    expect(component.canEditHitl()).toBeTrue();
    expect(api.verifyCalls).toBe(1);
    expect(api.hitlCalls).toBe(1);
  });

  ['CHECKLIST_VALIDATION_QUEUED', 'REPORT_GENERATION_IN_PROGRESS', 'COMPLETED', 'COMPLETED_WITH_LIMITATIONS', 'FAILED', 'CANCELLED'].forEach(workflowState => {
    it(`blocks HITL mutations after the checklist gate in ${workflowState}`, () => {
      auth.enabled = true;
      component.assessmentDetails.set(vendorAssessmentDetails('owner-oid', workflowState));
      component.jobId.set('job-1');
      component.trustCenterUrl.set('https://trust.vendor.com');
      component.currentStatus.set('awaiting_hitl_review');

      component.verifyTrustCenter();
      component.submitHitlReview();

      expect(component.canEditHitl()).toBeFalse();
      expect(api.verifyCalls).toBe(0);
      expect(api.hitlCalls).toBe(0);
    });
  });

  ['PARALLEL_ENRICHMENT_IN_PROGRESS', 'CHECKLIST_GENERATION_IN_PROGRESS', 'AWAITING_CHECKLIST_REVIEW'].forEach(workflowState => {
    it(`allows HITL editing for an owner in ${workflowState}`, () => {
      auth.enabled = true;
      component.assessmentDetails.set(vendorAssessmentDetails('owner-oid', workflowState));
      component.currentStatus.set('completed');

      expect(component.canWriteAssessment()).toBeTrue();
      expect(component.canEditHitl()).toBeTrue();
    });
  });

  it('fails closed for null and unknown workflow states', () => {
    auth.enabled = true;
    component.assessmentDetails.set(vendorAssessmentDetails('owner-oid', null));
    expect(component.canEditHitl()).toBeFalse();

    component.assessmentDetails.set(vendorAssessmentDetails('owner-oid', 'UNKNOWN_STATE'));
    expect(component.canEditHitl()).toBeFalse();
  });

  it('blocks Vendor Reputation mutations for a different owner and sar.admin', () => {
    auth.enabled = true;
    component.assessmentDetails.set(vendorAssessmentDetails('different-owner', 'AWAITING_CHECKLIST_REVIEW'));
    component.jobId.set('job-1');
    component.trustCenterUrl.set('https://trust.vendor.com');

    component.verifyTrustCenter();
    component.submitHitlReview();
    expect(component.canWriteAssessment()).toBeFalse();
    expect(api.verifyCalls).toBe(0);
    expect(api.hitlCalls).toBe(0);

    auth.userId.set('owner-oid');
    auth.isAdmin.set(true);
    expect(component.canWriteAssessment()).toBeFalse();
  });

  it('blocks all mutations for a different owner', () => {
    auth.enabled = true;
    component.assessmentDetails.set(vendorAssessmentDetails('different-owner', 'AWAITING_CHECKLIST_REVIEW'));
    component.jobId.set('job-1');
    component.trustCenterUrl.set('https://trust.vendor.com');

    component.verifyTrustCenter();
    component.submitHitlReview();

    expect(component.canWriteAssessment()).toBeFalse();
    expect(component.canEditHitl()).toBeFalse();
    expect(api.verifyCalls).toBe(0);
    expect(api.hitlCalls).toBe(0);
  });

  it('preserves Vendor Reputation authorization behavior when local auth is disabled', () => {
    component.assessmentDetails.set(vendorAssessmentDetails('different-owner', 'COMPLETED'));

    expect(component.canWriteAssessment()).toBeTrue();
    expect(component.canEditHitl()).toBeFalse();
  });

  it('allows HITL mutations when local auth is disabled and awaiting review', () => {
    component.assessmentDetails.set(vendorAssessmentDetails('different-owner', 'AWAITING_CHECKLIST_REVIEW'));
    component.jobId.set('job-1');
    component.trustCenterUrl.set('https://trust.vendor.com');

    component.verifyTrustCenter();
    component.submitHitlReview();

    expect(component.canEditHitl()).toBeTrue();
    expect(api.verifyCalls).toBe(1);
    expect(api.hitlCalls).toBe(1);
  });

  it('keeps terminal HITL controls disabled while the section remains visible', () => {
    auth.enabled = true;
    component.assessmentDetails.set(vendorAssessmentDetails('owner-oid', 'CHECKLIST_VALIDATION_QUEUED'));
    component.report.set(api.viewResponse);
    fixture.detectChanges();

    const hitlSection = fixture.nativeElement.querySelector('#hitl-review') as HTMLElement;
    expect(hitlSection).not.toBeNull();
    expect(hitlSection.querySelector('input[type="url"]').disabled).toBeTrue();
    expect(hitlSection.querySelectorAll('select')[0].disabled).toBeTrue();
    expect(hitlSection.querySelectorAll('select')[1].disabled).toBeTrue();
    expect(hitlSection.querySelector('textarea').disabled).toBeTrue();
    expect(hitlSection.querySelector('button.vendor-primary-button').disabled).toBeTrue();
    expect(hitlSection.querySelector('button:not(.vendor-primary-button)').disabled).toBeTrue();
    expect(fixture.nativeElement.textContent).not.toContain('Re-run reputation check');
  });

  it('does not render the rerun action for a pending Vendor Reputation assessment', () => {
    component.report.set(vendorView());
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Assessment pending');
    expect(fixture.nativeElement.textContent).not.toContain('Re-run reputation check');
  });
});

function vendorAssessmentDetails(ownerUserId: string, workflowState: string | null = 'AWAITING_CHECKLIST_REVIEW'): AssessmentDetails {
  return {
    assessmentId: 'assessment-1',
    owner: { userId: ownerUserId, username: `${ownerUserId}@example.com`, role: 'owner' },
    workflow: { currentState: workflowState, workflowVersion: 1, createdAt: null, updatedAt: null, completedAt: null, errorSummary: null }
  } as AssessmentDetails;
}

function vendorCurrent(status: string, jobId: string | null = null, errorSummary: string | null = null): VendorReputationCurrentStatus {
  return { assessment_id: 'assessment-1', status, job_id: jobId, error_summary: errorSummary };
}

function vendorView(riskBand: 'low' | 'medium' | 'high' | 'not_assessed' = 'high', riskRationale = 'Test rationale.'): VendorReputationView {
  return {
    id: 'view-1',
    status: 'completed',
    vendor_name: 'Test vendor',
    product_name: 'Test product',
    pipeline_profile: 'default',
    requires_analyst_review: false,
    created_at: '2026-08-08T00:00:00Z',
    hitl_review: {
      trust_center_url: 'https://trust.vendor.com',
      soc2_auto_status: 'Available',
      soc2_reviewer_status: 'Available',
      iso27001_auto_status: 'Unknown',
      iso27001_reviewer_status: 'Unknown',
      review_status: 'awaiting_review'
    },
    overallAssessment: { riskBand, riskRationale, aiSummary: 'Test summary.', signalCounts: { positive: 1, neutral: 0, negative: 0 }, generatedAt: '2026-08-08T00:00:00Z' }
  };
}

function liveEvidence(): VendorReputationLiveEvidence {
  return { web: [], news: [], structured: [] };
}
