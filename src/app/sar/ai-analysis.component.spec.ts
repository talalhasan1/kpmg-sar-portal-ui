import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AccountInfo } from '@azure/msal-browser';
import { of, throwError } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import { AiAnalysisQuestion, AssessmentDetails } from '../api/api.models';
import { EntraAuthService } from '../auth/entra-auth.service';
import { AiAnalysisComponent } from './ai-analysis.component';

class FakeEntraAuthService {
  enabled = true;
  account = signal<AccountInfo | null>({ environment: 'test', username: 'owner@example.com', idTokenClaims: { oid: 'owner-oid' } });
  userId = signal<string | null>('owner-oid');
  isAdmin = signal(false);

  isEnabled(): boolean {
    return this.enabled;
  }

  canEditOwnedSar(): boolean { return true; }
}

class FakeSarApiService {
  updateCalls = 0;
  detailsCalls = 0;
  analysisCalls = 0;
  updateError: unknown = null;
  analysisResponse = aiAnalysis();

  getAiAnalysis() {
    this.analysisCalls += 1;
    return of(this.analysisResponse);
  }
  getAssessmentDetails() {
    this.detailsCalls += 1;
    return of(assessmentDetails('AWAITING_CHECKLIST_REVIEW', 'owner-oid'));
  }
  updateAiAnalysisResponses() {
    this.updateCalls += 1;
    if (this.updateError) return throwError(() => this.updateError);
    return of({ assessmentId: 'assessment-1', updatedCount: 1, responseVersion: 2, workflowVersion: 2, status: 'recalculation_queued' as const });
  }
}

describe('AiAnalysisComponent ownership and workflow gating', () => {
  let api: FakeSarApiService;
  let auth: FakeEntraAuthService;
  let fixture: ComponentFixture<AiAnalysisComponent>;
  let component: AiAnalysisComponent;

  beforeEach(() => {
    api = new FakeSarApiService();
    auth = new FakeEntraAuthService();
    TestBed.configureTestingModule({
      imports: [AiAnalysisComponent],
      providers: [
        { provide: SarApiService, useValue: api },
        { provide: EntraAuthService, useValue: auth },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'assessment-1' } } } },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true) } }
      ]
    });
    fixture = TestBed.createComponent(AiAnalysisComponent);
    component = fixture.componentInstance;
    component.assessmentId.set('assessment-1');
  });

  ['AWAITING_CHECKLIST_REVIEW', 'COMPLETED', 'COMPLETED_WITH_LIMITATIONS'].forEach(state => {
    it(`allows the owner to edit in ${state}`, () => {
      setDetails(state, 'owner-oid');

      expect(component.canEdit()).toBeTrue();
    });
  });

  [
    'INTAKE_SAVED',
    'INTAKE_COMPLETED',
    'PARALLEL_ENRICHMENT_IN_PROGRESS',
    'CHECKLIST_GENERATION_IN_PROGRESS',
    'REPORT_GENERATION_IN_PROGRESS',
    'CHECKLIST_VALIDATION_QUEUED',
    'FAILED',
    'CANCELLED'
  ].forEach(state => {
    it(`keeps the owner read-only in ${state}`, () => {
      setDetails(state, 'owner-oid');

      expect(component.canEdit()).toBeFalse();
    });
  });

  it('keeps a different owner read-only', () => {
    setDetails('AWAITING_CHECKLIST_REVIEW', 'different-owner-oid');

    expect(component.canEdit()).toBeFalse();
  });

  it('keeps sar.admin read-only even when the admin owns the assessment', () => {
    auth.isAdmin.set(true);
    setDetails('AWAITING_CHECKLIST_REVIEW', 'owner-oid');

    expect(component.canEdit()).toBeFalse();
  });

  it('does not grant access from a matching requestedBy username', () => {
    setDetails('AWAITING_CHECKLIST_REVIEW', 'different-owner-oid', 'owner@example.com');

    expect(component.canEdit()).toBeFalse();
  });

  it('keeps local development editable when Entra auth is disabled', () => {
    auth.enabled = false;
    setDetails('REPORT_GENERATION_IN_PROGRESS', 'different-owner-oid');

    expect(component.canEdit()).toBeTrue();
  });

  it('selects the response option returned by selectedOptionId', () => {
    setDetails('AWAITING_CHECKLIST_REVIEW', 'owner-oid');
    api.analysisResponse = {
      ...aiAnalysis(),
      questions: [{
        ...question(),
        selectedOptionId: 'option-one-team',
        answerValue: null,
        options: [
          { optionId: 'option-one-team', optionCode: 'one_team', optionLabel: 'One Team', riskWeight: 1, riskBand: 'low', riskSignal: null },
          { optionId: 'option-firmwide', optionCode: 'firmwide', optionLabel: 'Firmwide', riskWeight: 5, riskBand: 'high', riskSignal: null }
        ]
      }]
    };

    component.loadAnalysis();
    fixture.detectChanges();

    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    expect(select.value).toBe('option-one-team');
    expect(component.questions()[0].localRiskBand).toBe('low');
    expect(component.questions()[0].riskSignal).toBeNull();
  });

  it('does not submit AI changes when editing is not allowed', () => {
    setDetails('REPORT_GENERATION_IN_PROGRESS', 'owner-oid');
    component.questions.set([{
      ...question(),
      localRiskBand: null,
      localRiskScore: null,
      localOptionWeight: null,
      localRemarks: 'Updated remarks'
    }]);
    component.changedQuestionIds.set(new Set(['question-1']));

    component.saveReview();

    expect(api.updateCalls).toBe(0);
    expect(component.actionError()).toBe('AI review editing is unavailable for your account or the assessment workflow state.');
  });

  it('reloads details and analysis on a 409 without retrying or polling', () => {
    setDetails('AWAITING_CHECKLIST_REVIEW', 'owner-oid');
    component.analysis.set(aiAnalysis());
    component.questions.set([{ ...question(), localRemarks: 'Updated remarks' }]);
    component.changedQuestionIds.set(new Set(['question-1']));
    api.updateError = new HttpErrorResponse({ status: 409, statusText: 'Conflict' });

    component.saveReview();

    expect(api.updateCalls).toBe(1);
    expect(api.detailsCalls).toBe(1);
    expect(api.analysisCalls).toBe(1);
    expect(component.changedQuestionIds().size).toBe(0);
    expect(component.actionError()).toBe('This assessment changed while you were reviewing it. The latest analysis has been reloaded. Review your changes and try again.');
  });

  it('keeps the existing AI save error for non-409 responses', () => {
    setDetails('AWAITING_CHECKLIST_REVIEW', 'owner-oid');
    component.analysis.set(aiAnalysis());
    component.questions.set([{ ...question(), localRemarks: 'Updated remarks' }]);
    component.changedQuestionIds.set(new Set(['question-1']));
    api.updateError = new HttpErrorResponse({ status: 500, statusText: 'Server Error' });

    component.saveReview();

    expect(api.updateCalls).toBe(1);
    expect(api.detailsCalls).toBe(0);
    expect(api.analysisCalls).toBe(0);
    expect(component.actionError()).toBe('AI review changes could not be saved. Refresh the assessment and try again.');
  });

  function setDetails(state: string, ownerUserId: string, requestedBy = 'other@example.com'): void {
    component.assessmentDetails.set(assessmentDetails(state, ownerUserId, requestedBy));
  }

  afterEach(() => fixture.destroy());
});

function assessmentDetails(state: string, ownerUserId: string, requestedBy = 'other@example.com'): AssessmentDetails {
  return {
    assessmentId: 'assessment-1',
    requestedBy,
    owner: { userId: ownerUserId, username: 'owner@example.com', role: 'requester' },
    workflow: { currentState: state, workflowVersion: 1, createdAt: null, updatedAt: null, completedAt: null, errorSummary: null }
  } as AssessmentDetails;
}

function aiAnalysis() {
  return {
    assessmentId: 'assessment-1',
    latestAnalysisRun: { analysisRunId: 'run-1', status: 'completed', createdAt: null },
    questions: []
  };
}

function question(): AiAnalysisQuestion {
  return {
    questionId: 'question-1',
    questionNumber: '1',
    questionText: 'Test question',
    domain: 'Test',
    selectedOptionId: null,
    answerValue: 'Answer',
    options: [],
    riskBand: null,
    questionWeight: null,
    optionWeight: null,
    riskScore: null,
    riskSignal: null,
    whyItMatters: null,
    reviewerRemarks: 'Existing remarks'
  };
}
