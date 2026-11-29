import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import { AssessmentDetails, AssessmentDocument, DocumentChecklist, DocumentChecklistItem, InherentRiskResponse, IntakeOverview, IntakeOverviewQuestion, IntakeQuestionUpdateRequest, ReportPreview, VendorReputationCurrentStatus, VendorReputationView } from '../api/api.models';
import { SarDetailComponent } from './sar-detail.component';
import { EntraAuthService } from '../auth/entra-auth.service';

class FakeEntraAuthService {
  enabled = false;
  userId = signal<string | null>('owner-oid');
  isAdmin = signal(false);

  isEnabled(): boolean { return this.enabled; }
  canEditOwnedSar(): boolean { return true; }
  canActOnOwnedSar(): boolean { return true; }
}

class FakeSarApiService {
  detailsQueue: AssessmentDetails[] = [];
  lastDetails = assessmentDetails('AWAITING_CHECKLIST_REVIEW', 1);
  checklistResponse = documentChecklist();
  documentsResponse: AssessmentDocument[] = [assessmentDocument()];
  intakeResponse: IntakeOverview | null = null;
  inherentRiskResponse: InherentRiskResponse | null = null;
  vendorCurrentResponse = vendorCurrent();
  vendorCurrentQueue: VendorReputationCurrentStatus[] = [];
  vendorViewResponse = vendorView();
  reportPreviewResponse: ReportPreview | null = reportPreview();
  updateQuestionError: unknown = null;
  submitChecklistError: unknown = null;
  calculateCalls = 0;
  uploadCalls = 0;
  deleteCalls = 0;
  checklistItemReviewCalls = 0;
  getDetailsCalls = 0;
  intakeCalls = 0;
  updateQuestionCalls = 0;
  updateQuestionPayloads: IntakeQuestionUpdateRequest[] = [];
  submitCalls = 0;
  checklistCalls = 0;
  documentCalls = 0;
  vendorCurrentCalls = 0;
  vendorViewCalls = 0;
  reportPreviewCalls = 0;

  getAssessmentDetails(): Observable<AssessmentDetails> {
    this.getDetailsCalls += 1;
    this.lastDetails = this.detailsQueue.shift() || this.lastDetails;
    return of(this.lastDetails);
  }

  submitDocumentChecklistReview() {
    this.submitCalls += 1;
    if (this.submitChecklistError) return throwError(() => this.submitChecklistError);
    return of({ checklistRunId: 'run-1', reviewId: 'review-1', status: 'accepted' as const });
  }

  updateQuestionResponse(_assessmentId: string, _questionId: string, payload: IntakeQuestionUpdateRequest) {
    this.updateQuestionCalls += 1;
    this.updateQuestionPayloads.push(payload);
    if (this.updateQuestionError) return throwError(() => this.updateQuestionError);
    return of({ questionId: 'question-1', selectedOptionId: null, answerValue: 'Updated answer' });
  }

  calculateInherentRisk() { this.calculateCalls += 1; return of({}); }
  uploadAssessmentDocument() { this.uploadCalls += 1; return of({}); }
  deleteAssessmentDocument() { this.deleteCalls += 1; return of({}); }
  createDocumentChecklistItemReview() { this.checklistItemReviewCalls += 1; return of(this.checklistResponse.items[0]); }

  getDocumentChecklist() {
    this.checklistCalls += 1;
    return of(this.checklistResponse);
  }

  getAssessmentDocuments() {
    this.documentCalls += 1;
    return of({ documents: this.documentsResponse });
  }

  getIntakeOverview() { this.intakeCalls += 1; return of(this.intakeResponse); }
  getInherentRisk() { return of(this.inherentRiskResponse); }
  getReportPreview() { this.reportPreviewCalls += 1; return of(this.reportPreviewResponse); }
  getVendorReputationCurrent() {
    this.vendorCurrentCalls += 1;
    return of(this.vendorCurrentQueue.shift() || this.vendorCurrentResponse);
  }
  getVendorReputationView() {
    this.vendorViewCalls += 1;
    return of(this.vendorViewResponse);
  }
}

describe('SarDetailComponent checklist submission polling', () => {
  let api: FakeSarApiService;
  let auth: FakeEntraAuthService;
  let component: SarDetailComponent;
  let fixture: ComponentFixture<SarDetailComponent>;

  beforeEach(() => {
    api = new FakeSarApiService();
    auth = new FakeEntraAuthService();
    TestBed.configureTestingModule({
      imports: [SarDetailComponent],
      providers: [
        { provide: SarApiService, useValue: api },
        { provide: EntraAuthService, useValue: auth },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true), url: '/sar/assessment-1' } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'assessment-1' }, queryParamMap: { get: () => null } } } }
      ]
    });
    fixture = TestBed.createComponent(SarDetailComponent);
    component = fixture.componentInstance;
    component.assessmentId.set('assessment-1');
    prepareChecklistSubmission();
  });

  it('continues polling through checklist validation and report generation', fakeAsync(() => {
    api.detailsQueue = [
      assessmentDetails('CHECKLIST_VALIDATION_QUEUED', 2),
      assessmentDetails('REPORT_GENERATION_IN_PROGRESS', 3),
      assessmentDetails('COMPLETED', 4, availableReport())
    ];

    component.submitChecklistReview();
    tick();
    expect(api.getDetailsCalls).toBe(1);
    expect(component.checklistSuccess()).toBe('Checklist validation is in progress.');

    tick(2000);
    expect(api.getDetailsCalls).toBe(2);
    expect(component.checklistSuccess()).toBe('Checklist accepted. Report generation is in progress.');
    expect(component.activeTab()).toBe('Checklist');

    tick(2000);
    expect(api.getDetailsCalls).toBe(3);
    expect(component.canOpenReportPreview()).toBeTrue();
    expect(component.activeTab()).toBe('Assessment Report');
    expect(api.reportPreviewCalls).toBe(1);
    expect(api.submitCalls).toBe(1);
  }));

  it('does not stop at report generation in progress', fakeAsync(() => {
    api.detailsQueue = [
      assessmentDetails('REPORT_GENERATION_IN_PROGRESS', 2),
      assessmentDetails('REPORT_GENERATION_IN_PROGRESS', 2),
      assessmentDetails('COMPLETED_WITH_LIMITATIONS', 3, availableReport())
    ];

    component.submitChecklistReview();
    tick();
    tick(2000);
    expect(api.getDetailsCalls).toBe(2);
    expect(component.submittingChecklistReview()).toBeTrue();

    tick(2000);
    expect(api.getDetailsCalls).toBe(3);
    expect(component.canOpenReportPreview()).toBeTrue();
    expect(component.activeTab()).toBe('Assessment Report');
    expect(api.reportPreviewCalls).toBe(1);
    expect(api.submitCalls).toBe(1);
  }));

  it('keeps the report tab available while gating preview and download on workflow state', () => {
    component.details.set(assessmentDetails('CHECKLIST_GENERATION_IN_PROGRESS', 2));
    fixture.detectChanges();
    const reportTab = Array.from(fixture.nativeElement.querySelectorAll('nav button') as NodeListOf<HTMLButtonElement>)
      .find(button => button.textContent?.trim() === 'Assessment Report');

    expect(component.canOpenReportPreview()).toBeFalse();
    expect(component.canDownloadReport()).toBeFalse();
    expect(reportTab?.disabled).toBeFalse();

    component.selectTab('Assessment Report');
    expect(component.activeTab()).toBe('Assessment Report');
    expect(api.reportPreviewCalls).toBe(0);

    component.details.set(assessmentDetails('AWAITING_CHECKLIST_REVIEW', 2));
    expect(component.canOpenReportPreview()).toBeTrue();
    expect(component.canDownloadReport()).toBeFalse();

    component.details.set(assessmentDetails('COMPLETED', 2, availableReport('report-stale', 'stale')));
    expect(component.canOpenReportPreview()).toBeTrue();
    expect(component.canDownloadReport()).toBeFalse();

    component.details.set(assessmentDetails('COMPLETED', 2, availableReport()));
    expect(component.canOpenReportPreview()).toBeTrue();
    expect(component.canDownloadReport()).toBeTrue();
  });

  it('enables report preview without a final report and keeps the download disabled', () => {
    component.details.set(assessmentDetails('AWAITING_CHECKLIST_REVIEW', 2));

    component.selectTab('Assessment Report');
    fixture.detectChanges();

    expect(component.activeTab()).toBe('Assessment Report');
    expect(api.reportPreviewCalls).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Architecture document');
    expect(fixture.nativeElement.textContent).toContain('Not provided');
    expect((fixture.nativeElement.querySelector('.report-download-button') as HTMLButtonElement).disabled).toBeTrue();
  });

  it('renders the inherent risk report preview headings', () => {
    component.details.set(assessmentDetails('AWAITING_CHECKLIST_REVIEW', 2));

    component.selectTab('Assessment Report');
    fixture.detectChanges();

    const previewHeader = fixture.nativeElement.querySelector('.report-preview-header') as HTMLElement;
    const documentTitle = fixture.nativeElement.querySelector('.report-document-title') as HTMLElement;

    expect((previewHeader.querySelector('h2') as HTMLElement).textContent?.trim()).toBe('Inherent Risk Report');
    expect(previewHeader.querySelector('.section-kicker')).toBeNull();
    expect(previewHeader.textContent).not.toContain('Board-ready Initial SAR Report');
    expect(previewHeader.textContent).not.toContain('Residual Risk is intentionally excluded.');
    expect((documentTitle.querySelector('h1') as HTMLElement).textContent?.trim()).toBe('Inherent Risk Report');
    expect(documentTitle.textContent).toContain('KPMG CANADA');
    expect(documentTitle.textContent).not.toContain('Pre-Final Security Assessment Report');
    expect(documentTitle.querySelector(':scope > span')).toBeNull();
  });

  it('keeps report preview enabled through validation, generation, and completed states', () => {
    [
      'AWAITING_CHECKLIST_REVIEW',
      'CHECKLIST_VALIDATION_QUEUED',
      'REPORT_GENERATION_IN_PROGRESS',
      'COMPLETED',
      'COMPLETED_WITH_LIMITATIONS'
    ].forEach(state => {
      component.details.set(assessmentDetails(state, 2));
      component.activeTab.set('Checklist');

      component.selectTab('Assessment Report');

      expect(component.canOpenReportPreview()).withContext(state).toBeTrue();
      expect(component.activeTab()).withContext(state).toBe('Assessment Report');
    });
  });

  it('renders an incomplete checklist in the early report preview', () => {
    const preview = reportPreview();
    preview.documentChecklist.status = 'incomplete';
    preview.documentChecklist.summary = 'One required document is missing.';
    preview.documentChecklist.missingRequiredCount = 1;
    preview.documentChecklist.items = [{
      itemId: 'item-1',
      documentType: 'Architecture document',
      baseVerdict: 'Required',
      effectiveVerdict: 'Required',
      detectedFileStatus: 'missing',
      detectedDocumentId: null,
      reviewerVerdict: null,
      reviewerReason: null
    }];
    api.reportPreviewResponse = preview;
    component.details.set(assessmentDetails('AWAITING_CHECKLIST_REVIEW', 2));

    component.selectTab('Assessment Report');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('1 missing');
    expect(fixture.nativeElement.textContent).toContain('One required document is missing.');
    expect(fixture.nativeElement.textContent).toContain('Missing');
  });

  it('allows the assessment owner to write in the applicable workflow states', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.intake.set(completeIntakeOverview());

    expect(component.canWriteAssessment()).toBeTrue();
    expect(component.canCalculateInherentRisk()).toBeTrue();

    component.details.set(ownedDetails('AWAITING_CHECKLIST_REVIEW', 'owner-oid'));
    expect(component.canEditChecklist()).toBeTrue();
  });

  it('allows an INTAKE_SAVED owner to edit the intake controls', () => {
    auth.enabled = true;
    api.intakeResponse = completeIntakeOverview();
    fixture.detectChanges();
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    fixture.detectChanges();

    expect(component.canEditIntakeDraft()).toBeTrue();
    expect(fixture.nativeElement.querySelectorAll('select').length).toBeGreaterThan(0);
    expect(fixture.nativeElement.querySelectorAll('textarea').length).toBeGreaterThan(0);
    expect(fixture.nativeElement.textContent).toContain('DRAFT INTAKE');
    expect(fixture.nativeElement.textContent).toContain('Editable draft');
  });

  it('selects the persisted option returned by the intake API', () => {
    auth.enabled = true;
    const overview = completeIntakeOverview();
    const question = overview.sections[0].questions[0];
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.intake.set(overview);
    fixture.detectChanges();

    const select = fixture.nativeElement.querySelector(`#answer-${question.questionId}`) as HTMLSelectElement;

    expect(select.value).toBe(question.selectedOptionId);
    expect(select.selectedOptions[0].textContent?.trim()).toBe('Yes');
  });

  it('initializes an editable dropdown from the API selectedOptionId', () => {
    auth.enabled = true;
    const overview = completeIntakeOverview();
    const question = overview.sections[0].questions[0];
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    api.intakeResponse = overview;

    component.loadIntakeOverview();
    fixture.detectChanges();

    expect(component.questionDrafts()[question.questionId].selectedOptionId).toBe('option-1');
    const select = fixture.nativeElement.querySelector(`#answer-${question.questionId}`) as HTMLSelectElement;
    expect(select.value).toBe('option-1');
    expect(select.selectedOptions[0].textContent?.trim()).toBe('Yes');
  });

  it('keeps the intake read-only after leaving INTAKE_SAVED', () => {
    auth.enabled = true;
    api.intakeResponse = completeIntakeOverview();
    fixture.detectChanges();
    component.details.set(ownedDetails('COMPLETED', 'owner-oid'));
    fixture.detectChanges();

    expect(component.canEditIntakeDraft()).toBeFalse();
    expect(fixture.nativeElement.querySelectorAll('select').length).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('textarea').length).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('Read-only responses');
  });

  it('disables Calculate inherent risk when a required persisted answer is missing', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.intake.set(incompleteIntakeOverview());

    expect(component.requiredIntakeResponsesComplete()).toBeFalse();
    expect(component.canCalculateInherentRisk()).toBeFalse();
  });

  it('disables Calculate inherent risk while a local draft differs from persisted state', () => {
    auth.enabled = true;
    const overview = completeIntakeOverview();
    const textQuestion = overview.sections[0].questions[1];
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.intake.set(overview);
    component.setDraftAnswer(textQuestion.questionId, 'New local answer');

    expect(component.hasUnsavedIntakeDraftChanges()).toBeTrue();
    expect(component.canCalculateInherentRisk()).toBeFalse();
  });

  it('enables Calculate inherent risk when all required persisted answers exist', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.intake.set(completeIntakeOverview());

    expect(component.requiredIntakeResponsesComplete()).toBeTrue();
    expect(component.canCalculateInherentRisk()).toBeTrue();
  });

  it('does not let an unanswered optional question block Calculate inherent risk', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.intake.set(completeIntakeOverview());

    expect(component.canCalculateInherentRisk()).toBeTrue();
  });

  it('keeps Calculate disabled when a required triage response is missing', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.intake.set(intakeWithTriage(null));

    expect(component.requiredIntakeResponsesComplete()).toBeFalse();
    expect(component.canCalculateInherentRisk()).toBeFalse();
  });

  it('includes persisted required triage responses and ignores unanswered optional triage questions', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.intake.set(intakeWithTriage('architecture-option', true));

    expect(component.requiredIntakeResponsesComplete()).toBeTrue();
    expect(component.canCalculateInherentRisk()).toBeTrue();
  });

  it('renders triage risk domain and required metadata from the API response', () => {
    component.details.set(assessmentDetails('INTAKE_SAVED', 1));
    component.intake.set(intakeWithTriage(null));
    fixture.detectChanges();

    const triageCard = Array.from(fixture.nativeElement.querySelectorAll('.intake-answer-card') as NodeListOf<HTMLElement>)
      .find(card => card.textContent?.includes('What is the estimated user base?'));

    expect(triageCard).toBeDefined();
    expect(triageCard?.textContent).toContain('Architecture');
    expect(triageCard?.textContent).toContain('Required');
    expect(triageCard?.textContent).not.toContain('General');
  });

  it('does not render normal autosave progress or success text', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.intake.set(completeIntakeOverview());
    fixture.detectChanges();

    const editorText = fixture.nativeElement.querySelector('.intake-answer-editor')?.textContent || '';

    expect(fixture.nativeElement.querySelector('.intake-auto-save')).toBeNull();
    expect(editorText).not.toContain('Changes save automatically');
    expect(editorText).not.toContain('Saving…');
    expect(editorText).not.toContain('Saved');
  });

  it('shows an autosave error only under the question that failed', () => {
    auth.enabled = true;
    const overview = completeIntakeOverview();
    const questionA = overview.sections[0].questions[0];
    const questionB = overview.sections[0].questions[1];
    api.updateQuestionError = new HttpErrorResponse({ status: 500, statusText: 'Server Error' });
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.intake.set(overview);

    component.saveAnswer(questionA);
    fixture.detectChanges();

    const cards = Array.from(fixture.nativeElement.querySelectorAll('.intake-answer-card') as NodeListOf<HTMLElement>);
    const cardA = cards.find(card => card.textContent?.includes(questionA.label));
    const cardB = cards.find(card => card.textContent?.includes(questionB.label));

    expect(cardA?.querySelector('.intake-save-error')?.textContent).toContain('The answer could not be saved.');
    expect(cardB?.querySelector('.intake-save-error')).toBeNull();
  });

  it('does not send an audit reason in draft intake PATCH requests', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.saveAnswer(intakeQuestion());

    expect(api.updateQuestionCalls).toBe(1);
    expect(api.updateQuestionPayloads[0].reason).toBeUndefined();
  });

  it('sends only selectedOptionId for option draft autosave', () => {
    auth.enabled = true;
    const overview = completeIntakeOverview();
    const question = overview.sections[0].questions[0];
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.intake.set(overview);

    component.saveAnswer(question);

    const payload = api.updateQuestionPayloads[0];
    expect(payload.selectedOptionId).toBe('option-1');
    expect(Object.prototype.hasOwnProperty.call(payload, 'answerValue')).toBeFalse();
    expect(payload.expectedWorkflowVersion).toBe(1);
    expect(Object.prototype.hasOwnProperty.call(payload, 'reason')).toBeFalse();
  });

  it('sends only answerValue for text draft autosave', () => {
    auth.enabled = true;
    const question = intakeQuestion();
    component.details.set(ownedDetails('INTAKE_SAVED', 'owner-oid'));
    component.setDraftAnswer(question.questionId, 'Draft text');

    component.saveAnswer(question);

    const payload = api.updateQuestionPayloads[0];
    expect(payload.answerValue).toBe('Draft text');
    expect(Object.prototype.hasOwnProperty.call(payload, 'selectedOptionId')).toBeFalse();
    expect(payload.expectedWorkflowVersion).toBe(1);
    expect(Object.prototype.hasOwnProperty.call(payload, 'reason')).toBeFalse();
  });

  it('prevents a read-only user from editing or calculating the intake draft', () => {
    auth.enabled = true;
    const question = intakeQuestion();
    component.details.set(ownedDetails('INTAKE_SAVED', 'different-owner'));
    component.intake.set(completeIntakeOverview());

    component.queueTextSave(question, 'blocked local edit');
    component.saveAnswer(question);
    component.calculateInherentRisk();

    expect(Object.keys(component.questionDrafts()).length).toBe(0);
    expect(api.updateQuestionCalls).toBe(0);
    expect(api.calculateCalls).toBe(0);
  });

  it('updates the overview inherent-risk card from the inherent-risk API response', () => {
    api.inherentRiskResponse = {
      ...inherentRisk(),
      status: 'completed',
      analysisRunId: 'risk-run-2',
      inherentRisk: { level: 'high', label: 'High', highRiskQuestionCount: 3, sourceText: 'Updated risk.' }
    };
    component.details.set({
      ...assessmentDetails('AWAITING_CHECKLIST_REVIEW', 2),
      risk: { latestRunId: 'risk-run-2', latestRunStatus: 'completed', riskRunId: 'risk-run-2', level: 'not_assessed', score: null, highRiskQuestionCount: 0, executiveSummary: null, errorSummary: null, startedAt: null, completedAt: null, calculatedAt: null }
    });

    component.loadInherentRisk();
    fixture.detectChanges();

    expect(component.details()?.risk?.level).toBe('high');
    expect(component.details()?.risk?.highRiskQuestionCount).toBe(3);
    expect(fixture.nativeElement.querySelector('.sar-overview-risk strong')?.textContent.trim()).toBe('High');
  });

  it('makes a different owner and sar.admin read-only while preserving local mode writes', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('INTAKE_SAVED', 'different-owner'));
    expect(component.canWriteAssessment()).toBeFalse();
    expect(component.canCalculateInherentRisk()).toBeFalse();

    auth.userId.set('different-owner');
    auth.isAdmin.set(true);
    expect(component.canWriteAssessment()).toBeFalse();

    auth.enabled = false;
    expect(component.canWriteAssessment()).toBeTrue();
  });

  it('blocks every SAR mutation for read-only access', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('INTAKE_SAVED', 'different-owner'));
    component.calculateInherentRisk();

    component.details.set(ownedDetails('AWAITING_CHECKLIST_REVIEW', 'different-owner'));
    const item = documentChecklist().items[0];
    component.checklist.set(documentChecklist());
    component.documents.set([assessmentDocument()]);
    component.setChecklistVerdict(item.itemId, 'Recommended');
    component.setChecklistReason(item.itemId, 'Reviewer reason');
    component.uploadChecklistDocument(item, { target: { files: [new File(['content'], 'document.pdf')] } } as unknown as Event);
    component.deleteChecklistDocument(assessmentDocument());
    component.saveChecklistItemReview(item);
    component.submitChecklistReview();

    expect(api.calculateCalls).toBe(0);
    expect(api.uploadCalls).toBe(0);
    expect(api.deleteCalls).toBe(0);
    expect(api.checklistItemReviewCalls).toBe(0);
    expect(api.submitCalls).toBe(0);
  });

  it('keeps available reports readable for read-only users', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('COMPLETED', 'different-owner', availableReport()));

    expect(component.canOpenReportPreview()).toBeTrue();
  });

  it('renders the persisted Vendor Reputation summary from the report preview response', () => {
    const summary = 'Persisted Vendor Reputation summary';
    api.reportPreviewResponse = reportPreview({ summary });
    component.details.set(assessmentDetails('COMPLETED', 1, availableReport()));

    component.selectTab('Assessment Report');
    fixture.detectChanges();

    expect(api.reportPreviewCalls).toBe(1);
    expect(api.vendorCurrentCalls).toBe(0);
    expect(api.vendorViewCalls).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('Inherent Risk Assessment');
    expect(fixture.nativeElement.textContent).toContain('Vendor Reputation');
    expect(fixture.nativeElement.textContent).toContain(summary);
    expect(fixture.nativeElement.textContent).toContain('Business Contact Details');
  });

  it('does not render a Vendor Reputation section when the report preview value is null', () => {
    api.reportPreviewResponse = reportPreview(null);
    component.details.set(assessmentDetails('COMPLETED', 1, availableReport()));

    component.selectTab('Assessment Report');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Vendor Reputation');
    expect(fixture.nativeElement.textContent).toContain('Business Contact Details');
  });

  it('does not render a Vendor Reputation section when its summary is null', () => {
    api.reportPreviewResponse = reportPreview({ summary: null });
    component.details.set(assessmentDetails('COMPLETED', 1, availableReport()));

    component.selectTab('Assessment Report');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Vendor Reputation');
    expect(fixture.nativeElement.textContent).toContain('Business Contact Details');
  });

  it('shows the read-only access chip when Entra access is not writable', () => {
    auth.enabled = true;
    component.details.set(ownedDetails('COMPLETED', 'different-owner'));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Read-only access');
  });

  it('clears a stale report preview when checklist review is submitted', () => {
    component.reportPreview.set({} as ReportPreview);

    component.submitChecklistReview();

    expect(component.reportPreview()).toBeNull();
    expect(api.submitCalls).toBe(1);
  });

  it('reloads authoritative checklist state on a 409 without polling or retrying submission', fakeAsync(() => {
    api.lastDetails = assessmentDetails('AWAITING_CHECKLIST_REVIEW', 2, null, null, checklistSummary());
    api.submitChecklistError = new HttpErrorResponse({ status: 409, statusText: 'Conflict' });

    component.submitChecklistReview();
    tick(4000);

    expect(api.submitCalls).toBe(1);
    expect(api.getDetailsCalls).toBe(1);
    expect(api.checklistCalls).toBe(1);
    expect(component.checklistError()).toBe('This assessment changed before the checklist could be submitted. The latest checklist has been reloaded. Review it and submit again.');
  }));

  it('reloads intake and clears drafts and pending text saves on a 409', fakeAsync(() => {
    const question = intakeQuestion();
    api.updateQuestionError = new HttpErrorResponse({ status: 409, statusText: 'Conflict' });
    component.details.set(assessmentDetails('INTAKE_SAVED', 1));
    component.queueTextSave(question, 'stale local draft');

    component.saveAnswer(question);
    tick(700);

    expect(api.updateQuestionCalls).toBe(1);
    expect(api.getDetailsCalls).toBe(1);
    expect(api.intakeCalls).toBe(1);
    expect(Object.keys(component.questionDrafts()).length).toBe(0);
    expect(component.questionUpdateError()).toEqual({
      questionId: question.questionId,
      message: 'This assessment changed while you were editing it. The latest responses have been reloaded. Review the current value and try again.'
    });
  }));

  it('keeps the existing intake save error for non-409 responses', () => {
    const question = intakeQuestion();
    api.updateQuestionError = new HttpErrorResponse({ status: 500, statusText: 'Server Error' });
    component.details.set(assessmentDetails('INTAKE_SAVED', 1));

    component.saveAnswer(question);

    expect(api.updateQuestionCalls).toBe(1);
    expect(api.getDetailsCalls).toBe(0);
    expect(api.intakeCalls).toBe(0);
    expect(component.questionUpdateError()).toEqual({
      questionId: question.questionId,
      message: 'The answer could not be saved. Refresh the page and try again.'
    });
  });

  it('stops on a newer awaiting-review workflow and reloads checklist state', fakeAsync(() => {
    api.detailsQueue = [assessmentDetails('AWAITING_CHECKLIST_REVIEW', 2)];

    component.submitChecklistReview();
    tick();

    expect(api.checklistCalls).toBe(1);
    expect(api.documentCalls).toBe(2);
    expect(component.checklistError()).toBe('Checklist validation completed and further checklist action is required.');
    expect(api.submitCalls).toBe(1);
  }));

  it('stops on FAILED and shows the backend error', fakeAsync(() => {
    api.detailsQueue = [assessmentDetails('FAILED', 2, null, 'Checklist validation failed in the backend.')];

    component.submitChecklistReview();
    tick();

    expect(component.checklistError()).toBe('Checklist validation failed in the backend.');
    expect(api.getDetailsCalls).toBe(1);
    expect(api.submitCalls).toBe(1);
  }));

  it('stops on CANCELLED without polling again', fakeAsync(() => {
    api.detailsQueue = [assessmentDetails('CANCELLED', 2)];

    component.submitChecklistReview();
    tick();
    tick(4000);

    expect(api.getDetailsCalls).toBe(1);
    expect(component.checklistError()).toBe('Checklist review processing was cancelled.');
    expect(api.submitCalls).toBe(1);
  }));

  it('cancels active polling when the component is destroyed', fakeAsync(() => {
    api.detailsQueue = [assessmentDetails('CHECKLIST_VALIDATION_QUEUED', 2)];

    component.submitChecklistReview();
    tick();
    expect(api.getDetailsCalls).toBe(1);

    fixture.destroy();
    tick(6000);

    expect(api.getDetailsCalls).toBe(1);
    expect(api.submitCalls).toBe(1);
  }));

  it('keeps processing underway on timeout without resubmitting', fakeAsync(() => {
    api.detailsQueue = [assessmentDetails('REPORT_GENERATION_IN_PROGRESS', 2)];

    component.submitChecklistReview();
    tick(60000);

    expect(component.checklistSuccess()).toBe('Checklist review was accepted and is still processing.');
    expect(api.submitCalls).toBe(1);
    expect(api.getDetailsCalls).toBeGreaterThan(1);
  }));

  it('does not load a checklist while the assessment is INTAKE_SAVED', () => {
    api.lastDetails = assessmentDetails('INTAKE_SAVED', 1);

    component.ngOnInit();

    expect(api.checklistCalls).toBe(0);
  });

  ['PARALLEL_ENRICHMENT_IN_PROGRESS', 'CHECKLIST_GENERATION_IN_PROGRESS'].forEach(state => {
    it(`does not load a checklist while ${state} has no checklist summary`, () => {
      api.lastDetails = assessmentDetails(state, 1);

      component.ngOnInit();

      expect(api.checklistCalls).toBe(0);
    });
  });

  it('loads the checklist when assessment details include a checklist summary', () => {
    api.lastDetails = assessmentDetails('AWAITING_CHECKLIST_REVIEW', 1, null, null, checklistSummary());

    fixture.detectChanges();

    expect(api.checklistCalls).toBe(1);
    expect(component.checklist()?.items.length).toBe(1);
    expect(component.canEditChecklist()).toBeTrue();
  });

  it('does not call the checklist API when the Checklist tab is selected before generation', () => {
    component.details.set(assessmentDetails('CHECKLIST_GENERATION_IN_PROGRESS', 1));

    component.selectTab('Checklist');

    expect(api.checklistCalls).toBe(0);
    expect(component.activeTab()).toBe('Checklist');
    expect(component.checklistError()).toBe('');
    expect(component.checklistNotice()).toBe('The document checklist is not available yet.');
  });

  it('resolves SaaS applicability from the selected hosting option code', () => {
    component.intake.set(intakeOverview('hosting-option', 'saas'));

    expect(component.vendorReputationApplicable()).toBeTrue();
  });

  it('resolves SaaS applicability when hosting_solution is in triage', () => {
    component.intake.set(intakeOverview('hosting-option', 'saas', 'triage'));

    expect(component.vendorReputationApplicable()).toBeTrue();
  });

  it('resolves non-SaaS hosting as not applicable', () => {
    component.intake.set(intakeOverview('hosting-option', 'private_cloud'));

    expect(component.vendorReputationApplicable()).toBeFalse();
  });

  it('returns null when the hosting selection cannot be resolved', () => {
    component.intake.set(intakeOverview('missing-option', 'saas'));

    expect(component.vendorReputationApplicable()).toBeNull();
  });

  it('does not request Vendor Reputation for non-SaaS intake', () => {
    api.intakeResponse = intakeOverview('hosting-option', 'private_cloud');

    component.ngOnInit();

    expect(api.vendorCurrentCalls).toBe(0);
  });

  it('does not render the Vendor Reputation banner for non-SaaS intake', () => {
    api.intakeResponse = intakeOverview('hosting-option', 'private_cloud');
    api.inherentRiskResponse = inherentRisk();
    component.activeTab.set('Inherent Risk');

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('VENDOR REPUTATION');
    expect(api.vendorCurrentCalls).toBe(0);
  });

  it('requests the current Vendor Reputation status for SaaS intake', () => {
    component.intake.set(intakeOverview('hosting-option', 'saas'));

    component.loadVendorReputationSummary();

    expect(api.vendorCurrentCalls).toBe(1);
    expect(component.vendorReputationCurrent()).toBe(api.vendorCurrentResponse);
  });

  it('loads and renders the completed Vendor Reputation view response', () => {
    api.intakeResponse = intakeOverview('hosting-option', 'saas');
    api.inherentRiskResponse = inherentRisk();
    api.vendorCurrentResponse = vendorCurrent('completed', 'vr-job-1');
    api.vendorViewResponse = vendorView('high', 'The vendor has elevated reputation risk.');
    component.activeTab.set('Inherent Risk');

    fixture.detectChanges();

    expect(api.vendorCurrentCalls).toBe(1);
    expect(api.vendorViewCalls).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('High Risk Vendor');
    expect(fixture.nativeElement.textContent).toContain('The vendor has elevated reputation risk.');
    expect(fixture.nativeElement.textContent).not.toContain('Medium Risk Vendor');
  });

  it('shows a neutral in-progress state without inventing a risk band', () => {
    api.intakeResponse = intakeOverview('hosting-option', 'saas');
    api.inherentRiskResponse = inherentRisk();
    api.vendorCurrentResponse = vendorCurrent('running', 'vr-job-1');
    component.activeTab.set('Inherent Risk');

    fixture.detectChanges();

    expect(api.vendorViewCalls).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('Vendor Reputation In Progress');
    expect(fixture.nativeElement.textContent).not.toContain('Risk Vendor');
  });

  it('shows the current error for a failed Vendor Reputation run without a risk band', () => {
    api.intakeResponse = intakeOverview('hosting-option', 'saas');
    api.inherentRiskResponse = inherentRisk();
    api.vendorCurrentResponse = vendorCurrent('failed', null, 'Vendor research failed.');
    component.activeTab.set('Inherent Risk');

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Vendor Reputation Unavailable');
    expect(fixture.nativeElement.textContent).toContain('Vendor research failed.');
    expect(fixture.nativeElement.textContent).not.toContain('Risk Vendor');
  });

  it('does not load a view when the current status has no job id', () => {
    api.intakeResponse = intakeOverview('hosting-option', 'saas');
    api.vendorCurrentResponse = vendorCurrent('completed');

    component.intake.set(api.intakeResponse);
    component.loadVendorReputationSummary();

    expect(api.vendorCurrentCalls).toBe(1);
    expect(api.vendorViewCalls).toBe(0);
  });

  it('shows a pending state when a completed run has no overall assessment', () => {
    api.intakeResponse = intakeOverview('hosting-option', 'saas');
    api.inherentRiskResponse = inherentRisk();
    api.vendorCurrentResponse = vendorCurrent('completed', 'vr-job-1');
    api.vendorViewResponse = vendorView();
    component.activeTab.set('Inherent Risk');

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Vendor Reputation Assessment Pending');
    expect(fixture.nativeElement.textContent).not.toContain('Risk Vendor');
  });

  it('updates the SaaS banner from pending to the backend risk band without a reload', fakeAsync(() => {
    api.intakeResponse = intakeOverview('hosting-option', 'saas');
    api.inherentRiskResponse = inherentRisk();
    api.vendorCurrentQueue = [vendorCurrent('running'), vendorCurrent('completed', 'vr-job-1')];
    api.vendorViewResponse = vendorView('high', 'Updated from the completed backend view.');
    component.activeTab.set('Inherent Risk');

    fixture.detectChanges();
    expect(api.vendorCurrentCalls).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Vendor Reputation In Progress');

    tick(2000);
    fixture.detectChanges();

    expect(api.vendorViewCalls).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('High Risk Vendor');
    expect(fixture.nativeElement.textContent).toContain('Updated from the completed backend view.');
  }));

  it('cancels SAR detail Vendor Reputation polling on destruction', fakeAsync(() => {
    api.intakeResponse = intakeOverview('hosting-option', 'saas');
    api.vendorCurrentQueue = [vendorCurrent('running')];
    fixture.detectChanges();
    expect(api.vendorCurrentCalls).toBe(1);

    fixture.destroy();
    tick(6000);

    expect(api.vendorCurrentCalls).toBe(1);
  }));

  function prepareChecklistSubmission(): void {
    component.details.set(assessmentDetails('AWAITING_CHECKLIST_REVIEW', 1));
    component.checklist.set(documentChecklist());
    component.documents.set([assessmentDocument()]);
  }
});

function assessmentDetails(
  state: string,
  workflowVersion: number,
  report: AssessmentDetails['report'] = null,
  errorSummary: string | null = null,
  documentChecklist: AssessmentDetails['documentChecklist'] = null
): AssessmentDetails {
  return {
    assessmentId: 'assessment-1',
    sarReference: 'SAR-001',
    technologyName: 'Test technology',
    productName: 'Test product',
    vendorName: 'Test vendor',
    requestedBy: 'requester@example.com',
    rawStatus: state,
    status: state,
    assessment: null,
    access: null,
    owner: null,
    workflow: { currentState: state, workflowVersion, createdAt: null, updatedAt: null, completedAt: null, errorSummary },
    progressPercent: 50,
    risk: null,
    intake: null,
    documents: null,
    documentChecklist,
    vendorReputation: null,
    report,
    createdAt: null,
    updatedAt: null,
    completedAt: null,
    links: {
      self: '',
      intake: '',
      inherentRisk: '',
      aiAnalysis: '',
      documents: '',
      documentChecklist: '',
      vendorReputation: '',
      vendorReputationView: null,
      reportPreview: '',
      report: null,
      reportDownload: null
    }
  };
}

function ownedDetails(state: string, ownerUserId: string, report: AssessmentDetails['report'] = null): AssessmentDetails {
  return {
    ...assessmentDetails(state, 1, report),
    owner: { userId: ownerUserId, username: `${ownerUserId}@example.com`, role: 'owner' }
  };
}

function intakeOverview(selectedOptionId: string | null, optionCode: string, location: 'section' | 'triage' = 'section'): IntakeOverview {
  const hostingQuestion = {
    questionId: 'hosting-question',
    questionCode: 'hosting_solution',
    label: 'Hosting solution',
    answer: null,
    responseType: 'single_select',
    required: true,
    riskDomain: 'hosting',
    selectedOptionId,
    answerValue: null,
    options: [{ optionId: 'hosting-option', optionCode, optionLabel: optionCode, displayOrder: 1 }]
  };
  return {
    assessmentId: 'assessment-1',
    header: { technologyName: 'Test technology', sourceSystem: 'test', questionnaireVersion: '1' },
    sections: location === 'section' ? [{ code: 'hosting', title: 'Hosting', questions: [hostingQuestion] }] : [],
    triage: location === 'triage' ? [hostingQuestion] : []
  };
}

function intakeQuestion(): IntakeOverviewQuestion {
  return {
    questionId: 'question-1',
    questionCode: 'test_question',
    label: 'Test question',
    answer: null,
    responseType: 'text',
    required: true,
    riskDomain: 'general',
    selectedOptionId: null,
    answerValue: null,
    options: []
  };
}

function completeIntakeOverview(): IntakeOverview {
  return {
    assessmentId: 'assessment-1',
    header: { technologyName: 'Test technology', sourceSystem: 'test', questionnaireVersion: '1' },
    sections: [{
      code: 'general',
      title: 'General',
      questions: [
        {
          questionId: 'required-option',
          questionCode: 'required_option',
          label: 'Required option',
          answer: null,
          responseType: 'single_select',
          required: true,
          riskDomain: 'general',
          selectedOptionId: 'option-1',
          answerValue: null,
          options: [{ optionId: 'option-1', optionCode: 'yes', optionLabel: 'Yes', displayOrder: 1 }]
        },
        {
          questionId: 'required-text',
          questionCode: 'required_text',
          label: 'Required text',
          answer: null,
          responseType: 'text',
          required: true,
          riskDomain: 'general',
          selectedOptionId: null,
          answerValue: 'Persisted answer',
          options: []
        },
        {
          questionId: 'optional-text',
          questionCode: 'optional_text',
          label: 'Optional text',
          answer: null,
          responseType: 'text',
          required: false,
          riskDomain: 'general',
          selectedOptionId: null,
          answerValue: null,
          options: []
        }
      ]
    }],
    triage: []
  };
}

function incompleteIntakeOverview(): IntakeOverview {
  const overview = completeIntakeOverview();
  overview.sections[0].questions[1].answerValue = null;
  return overview;
}

function intakeWithTriage(selectedOptionId: string | null, includeOptionalQuestion = false): IntakeOverview {
  const overview = completeIntakeOverview();
  const triage: IntakeOverviewQuestion[] = [{
    questionId: 'triage-estimated-user-base',
    questionCode: 'what_is_the_estimated_user_base',
    label: 'What is the estimated user base?',
    answer: null,
    responseType: 'single_select',
    required: true,
    riskDomain: 'Architecture',
    selectedOptionId,
    answerValue: null,
    options: [{ optionId: 'architecture-option', optionCode: 'large', optionLabel: 'Large', displayOrder: 1 }]
  }];
  if (includeOptionalQuestion) {
    triage.push({
      questionId: 'triage-optional-question',
      questionCode: 'optional_triage_question',
      label: 'Optional triage question',
      answer: null,
      responseType: 'text',
      required: false,
      riskDomain: 'Compliance',
      selectedOptionId: null,
      answerValue: null,
      options: []
    });
  }
  return { ...overview, triage };
}

function inherentRisk(): InherentRiskResponse {
  return {
    assessmentId: 'assessment-1',
    analysisRunId: 'risk-run-1',
    status: 'completed',
    inherentRisk: { level: 'low', label: 'Low', highRiskQuestionCount: 0, sourceText: 'Test risk.' },
    topRiskDrivers: [],
    executiveSummary: { text: 'Test summary.', status: 'completed', generatedAt: null },
    links: {}
  };
}

function vendorCurrent(status = 'not_started', jobId: string | null = null, errorSummary: string | null = null): VendorReputationCurrentStatus {
  return { assessment_id: 'assessment-1', status, job_id: jobId, error_summary: errorSummary };
}

function vendorView(riskBand: 'low' | 'medium' | 'high' | 'not_assessed' | null = null, riskRationale = ''): VendorReputationView {
  return {
    id: 'vr-view-1',
    status: 'completed',
    vendor_name: 'Test vendor',
    product_name: 'Test product',
    pipeline_profile: 'default',
    requires_analyst_review: false,
    created_at: '2026-08-08T00:00:00Z',
    overallAssessment: riskBand ? {
      riskBand,
      riskRationale,
      aiSummary: 'Test AI summary.',
      signalCounts: { positive: 1, neutral: 0, negative: 1 },
      generatedAt: '2026-08-08T00:00:00Z'
    } : null
  };
}

function checklistSummary(): NonNullable<AssessmentDetails['documentChecklist']> {
  return { status: 'ready', summaryText: null, itemCount: 1, limitations: [] };
}

function availableReport(reportId = 'report-1', status = 'available'): NonNullable<AssessmentDetails['report']> {
  return {
    reportId,
    status,
    reportVersion: 1,
    originalFilename: 'assessment-report.docx',
    fileSizeBytes: 100,
    createdAt: '2026-08-08T00:00:00Z',
    limitations: []
  };
}

function reportPreview(vendorReputation: ReportPreview['vendorReputation'] = null): ReportPreview {
  return {
    assessmentId: 'assessment-1',
    generatedAt: '2026-08-08T00:00:00Z',
    assessment: { technologyName: 'Test technology', sourceSystem: 'test', questionnaireVersion: '1' },
    riskAssessment: { inherentRiskLevel: 'low', executiveSummary: 'Test risk summary.', status: 'completed', topRiskDrivers: [] },
    businessContactDetails: { businessUnit: 'Technology', sponsorBusinessOwner: 'Test owner' },
    solutionOverview: { launchDate: null, businessFunctionSolutionOverview: 'Test solution' },
    architecture: { architectureDetails: null, documentId: null, filename: null, contentType: null },
    hosting: { hostingModel: null, hostedBy: null, accessedBy: null },
    dataHosted: { dataResidency: null, confidentiality: null, integrity: null },
    dataFlow: { dataFlow: null },
    businessContinuity: { businessContinuityRating: null, rpoRto: null, backupAndRestore: null },
    thirdPartyMeasures: { thirdPartyAssessment: null, sla: null },
    documentChecklist: { summary: null, status: 'complete', items: [], missingRequiredCount: 0 },
    vendorReputation,
    limitations: []
  };
}

function documentChecklist(items: DocumentChecklistItem[] = [documentChecklistItem()]): DocumentChecklist {
  return {
    runId: 'run-1',
    assessmentId: 'assessment-1',
    workflowId: 'workflow-1',
    workflowState: 'AWAITING_CHECKLIST_REVIEW',
    workflowVersion: 1,
    status: 'ready_for_review',
    summaryText: null,
    summaryStatus: 'complete',
    limitations: [],
    createdAt: '2026-08-08T00:00:00Z',
    items
  };
}

function documentChecklistItem(): DocumentChecklistItem {
  return {
    itemId: 'item-1',
    documentType: 'ISO 27001',
    itemOrder: 1,
    baseVerdict: 'Required',
    effectiveVerdict: 'Required',
    detectedFileStatus: 'uploaded',
    detectedDocumentId: 'document-1',
    reviewerVerdict: null,
    reviewerReason: null,
    vendorCertificationAutomaticStatus: null,
    vendorCertificationAnalystStatus: null,
    vendorCertificationEffectiveStatus: null
  };
}

function assessmentDocument(): AssessmentDocument {
  return {
    document_id: 'document-1',
    assessment_id: 'assessment-1',
    original_filename: 'iso-27001.pdf',
    content_type: 'application/pdf',
    file_size_bytes: 100,
    system_document_type: 'ISO 27001',
    upload_source: 'user',
    created_at: '2026-08-08T00:00:00Z'
  };
}
