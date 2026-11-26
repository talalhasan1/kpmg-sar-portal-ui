import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ActiveIntakeQuestionnaire,
  AiAnalysisResponsesUpdateRequest,
  AiAnalysisResponsesUpdateResponse,
  AssessmentCreateRequest,
  AssessmentCreateResponse,
  CurrentUserProfile,
  AssessmentDetails,
  AiAnalysisResponse,
  DashboardFilterOptions,
  DashboardSarRequestFilters,
  DashboardSarRequestPage,
  DashboardSummary,
  AssessmentDocument,
  AssessmentDocumentList,
  DocumentChecklist,
  DocumentChecklistItem,
  DocumentChecklistItemReviewRequest,
  DocumentChecklistReviewSubmissionRequest,
  DocumentChecklistReviewSubmissionResponse,
  IntakeOverview,
  InherentRiskCalculationAcceptedResponse,
  InherentRiskResponse,
  IntakeQuestionUpdateRequest,
  IntakeQuestionUpdateResponse,
  ReportMetadata,
  ReportPreview,
  VendorReputationCurrentStatus,
  VendorReputationLiveEvidence,
  VendorReputationSummaryResponse,
  VerifyTrustCenterResponse,
  SubmitVendorHitlReviewRequest,
  SubmitVendorHitlReviewResponse,
  VendorReputationView,
  QuestionnaireDraftValidation,
  QuestionnaireQuestionInput,
  QuestionnaireType,
  QuestionnaireVersion,
  QuestionnaireVersionSummary
} from './api.models';

@Injectable({ providedIn: 'root' })
export class SarApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl.replace(/\/$/, '');

  getQuestionnaireVersions(type: QuestionnaireType): Observable<QuestionnaireVersionSummary[]> {
    return this.http.get<QuestionnaireVersionSummary[]>(`${this.baseUrl}/api/v1/admin/questionnaires/${type}/versions`);
  }

  getActiveQuestionnaire(type: QuestionnaireType): Observable<QuestionnaireVersion> {
    return this.http.get<QuestionnaireVersion>(`${this.baseUrl}/api/v1/admin/questionnaires/${type}/active`);
  }

  getQuestionnaireDraft(type: QuestionnaireType): Observable<QuestionnaireVersion> {
    return this.http.get<QuestionnaireVersion>(`${this.baseUrl}/api/v1/admin/questionnaires/${type}/draft`);
  }

  createQuestionnaireDraft(type: QuestionnaireType): Observable<QuestionnaireVersion> {
    return this.http.post<QuestionnaireVersion>(`${this.baseUrl}/api/v1/admin/questionnaires/${type}/draft`, {});
  }

  discardQuestionnaireDraft(type: QuestionnaireType, expectedLockVersion: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/api/v1/admin/questionnaires/${type}/draft`, { params: new HttpParams().set('expectedLockVersion', expectedLockVersion) });
  }

  createDraftQuestion(type: QuestionnaireType, payload: QuestionnaireQuestionInput): Observable<QuestionnaireVersion> {
    return this.http.post<QuestionnaireVersion>(`${this.baseUrl}/api/v1/admin/questionnaires/${type}/draft/questions`, payload);
  }

  updateDraftQuestion(type: QuestionnaireType, questionId: string, payload: QuestionnaireQuestionInput): Observable<QuestionnaireVersion> {
    return this.http.put<QuestionnaireVersion>(`${this.baseUrl}/api/v1/admin/questionnaires/${type}/draft/questions/${questionId}`, payload);
  }

  deleteDraftQuestion(type: QuestionnaireType, questionId: string, expectedLockVersion: number, confirmCascade = false): Observable<QuestionnaireVersion> {
    let params = new HttpParams().set('expectedLockVersion', expectedLockVersion);
    if (confirmCascade) params = params.set('confirmCascade', 'true');
    return this.http.delete<QuestionnaireVersion>(`${this.baseUrl}/api/v1/admin/questionnaires/${type}/draft/questions/${questionId}`, { params });
  }

  updateTriageDraftScoring(payload: { expectedLockVersion: number; lowRiskThresholdPct: number; mediumRiskThresholdPct: number }): Observable<QuestionnaireVersion> {
    return this.http.put<QuestionnaireVersion>(`${this.baseUrl}/api/v1/admin/questionnaires/triage/draft/scoring`, payload);
  }

  validateQuestionnaireDraft(type: QuestionnaireType, expectedLockVersion: number): Observable<QuestionnaireDraftValidation> {
    return this.http.post<QuestionnaireDraftValidation>(`${this.baseUrl}/api/v1/admin/questionnaires/${type}/draft/validate`, { expectedLockVersion });
  }

  publishQuestionnaireDraft(type: QuestionnaireType, expectedLockVersion: number): Observable<QuestionnaireVersion> {
    return this.http.post<QuestionnaireVersion>(`${this.baseUrl}/api/v1/admin/questionnaires/${type}/draft/publish`, { expectedLockVersion });
  }

  getTriageRiskDomains(): Observable<string[]> {
    return this.http.get<string[]>(`${this.baseUrl}/api/v1/admin/questionnaires/triage/risk-domains`);
  }
  getActiveIntakeQuestionnaire(): Observable<ActiveIntakeQuestionnaire> {
    return this.http.get<ActiveIntakeQuestionnaire>(`${this.baseUrl}/api/v1/questionnaires/intake/active`);
  }

  getCurrentUser(): Observable<CurrentUserProfile> {
    return this.http.get<CurrentUserProfile>(`${this.baseUrl}/api/v1/me`);
  }

  createAssessment(payload: AssessmentCreateRequest, idempotencyKey = crypto.randomUUID()): Observable<AssessmentCreateResponse> {
    const headers = new HttpHeaders({ 'Idempotency-Key': idempotencyKey });
    return this.http.post<AssessmentCreateResponse>(`${this.baseUrl}/api/v1/assessments`, payload, { headers });
  }

  updateQuestionResponse(assessmentId: string, questionId: string, payload: IntakeQuestionUpdateRequest): Observable<IntakeQuestionUpdateResponse> {
    return this.http.patch<IntakeQuestionUpdateResponse>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/questions/${questionId}`, payload);
  }

  getIntakeOverview(assessmentId: string): Observable<IntakeOverview> {
    return this.http.get<IntakeOverview>(
      `${this.baseUrl}/api/v1/assessments/${assessmentId}/intake`
    );
  }

  getAssessmentDetails(assessmentId: string): Observable<AssessmentDetails> {
    return this.http.get<AssessmentDetails>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/details`);
  }

  getAiAnalysis(assessmentId: string): Observable<AiAnalysisResponse> {
    return this.http.get<AiAnalysisResponse>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/ai-analysis`);
  }

  updateAiAnalysisResponses(assessmentId: string, payload: AiAnalysisResponsesUpdateRequest): Observable<AiAnalysisResponsesUpdateResponse> {
    return this.http.patch<AiAnalysisResponsesUpdateResponse>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/ai-analysis/responses`, payload);
  }

  getInherentRisk(assessmentId: string): Observable<InherentRiskResponse> {
    return this.http.get<InherentRiskResponse>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/inherent-risk`);
  }

  calculateInherentRisk(assessmentId: string, idempotencyKey = crypto.randomUUID()): Observable<InherentRiskCalculationAcceptedResponse> {
    return this.http.post<InherentRiskCalculationAcceptedResponse>(
      `${this.baseUrl}/api/v1/assessments/${assessmentId}/inherent-risk/calculate`,
      {},
      { headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) }
    );
  }

  getVendorReputationCurrent(assessmentId: string, requestId?: string): Observable<VendorReputationCurrentStatus> {
    return this.http.get<VendorReputationCurrentStatus>(
      `${this.baseUrl}/api/v1/assessments/${assessmentId}/vendor-reputation/current`,
      requestId ? { params: new HttpParams().set('requestId', requestId) } : undefined
    );
  }

  getReportPreview(assessmentId: string): Observable<ReportPreview> {
    return this.http.get<ReportPreview>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/report-preview`);
  }

  getDocumentChecklist(assessmentId: string): Observable<DocumentChecklist> {
    return this.http.get<DocumentChecklist>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/document-checklist`);
  }

  createDocumentChecklistItemReview(assessmentId: string, itemId: string, payload: DocumentChecklistItemReviewRequest): Observable<DocumentChecklistItem> {
    return this.http.post<DocumentChecklistItem>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/document-checklist/items/${itemId}/reviews`, payload);
  }

  submitDocumentChecklistReview(assessmentId: string, payload: DocumentChecklistReviewSubmissionRequest): Observable<DocumentChecklistReviewSubmissionResponse> {
    return this.http.post<DocumentChecklistReviewSubmissionResponse>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/document-checklist/review-submissions`, payload);
  }

  getAssessmentDocuments(assessmentId: string): Observable<AssessmentDocumentList> {
    return this.http.get<AssessmentDocumentList>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/documents`);
  }

  uploadAssessmentDocument(assessmentId: string, file: File, documentType = 'Unclassified'): Observable<AssessmentDocument> {
    const body = new FormData();
    body.append('file', file);
    return this.http.post<AssessmentDocument>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/documents`, body, { params: new HttpParams().set('system_document_type', documentType) });
  }

  deleteAssessmentDocument(assessmentId: string, documentId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/api/v1/assessments/${assessmentId}/documents/${documentId}`);
  }

  getReportMetadata(reportId: string): Observable<ReportMetadata> {
    return this.http.get<ReportMetadata>(`${this.baseUrl}/api/v1/reports/${reportId}`);
  }

  downloadReport(reportId: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/api/v1/reports/${reportId}/download`, { responseType: 'blob' });
  }

  getVendorReputationView(jobId: string): Observable<VendorReputationView> {
    return this.http.get<VendorReputationView>(`${this.baseUrl}/api/v1/vendor-reputation/jobs/${jobId}/view`);
  }

  getVendorReputationSummary(jobId: string): Observable<VendorReputationSummaryResponse> {
    return this.http.get<VendorReputationSummaryResponse>(`${this.baseUrl}/api/v1/vendor-reputation/jobs/${jobId}/summary`);
  }

  getVendorReputationLiveEvidence(jobId: string): Observable<VendorReputationLiveEvidence> {
    return this.http.get<VendorReputationLiveEvidence>(`${this.baseUrl}/api/v1/vendor-reputation/jobs/${jobId}/evidence`);
  }

  runVendorReputation(assessmentId: string, idempotencyKey = crypto.randomUUID()): Observable<unknown> {
    return this.http.post(
      `${this.baseUrl}/api/v1/assessments/${assessmentId}/vendor-reputation/run`,
      {},
      { headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) }
    );
  }

  verifyVendorTrustCenter(jobId: string, trustCenterUrls: string[], idempotencyKey = crypto.randomUUID()): Observable<VerifyTrustCenterResponse> {
    return this.http.post<VerifyTrustCenterResponse>(
      `${this.baseUrl}/api/v1/vendor-reputation/jobs/${jobId}/trust-center/verify`,
      { trustCenterUrls },
      { headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) }
    );
  }

  submitVendorHitlReview(jobId: string, payload: SubmitVendorHitlReviewRequest): Observable<SubmitVendorHitlReviewResponse> {
    return this.http.post<SubmitVendorHitlReviewResponse>(`${this.baseUrl}/api/v1/vendor-reputation/jobs/${jobId}/hitl-review`, payload);
  }

  getDashboardSummary(): Observable<DashboardSummary> {
    return this.http.get<DashboardSummary>(`${this.baseUrl}/api/v1/dashboard/summary`);
  }

  getDashboardFilterOptions(): Observable<DashboardFilterOptions> {
    return this.http.get<DashboardFilterOptions>(`${this.baseUrl}/api/v1/dashboard/filter-options`);
  }

  getDashboardSarRequests(filters: DashboardSarRequestFilters): Observable<DashboardSarRequestPage> {
    let params = new HttpParams()
      .set('page', filters.page)
      .set('pageSize', filters.pageSize);

    const optionalFilters: Record<string, string | undefined> = {
      search: filters.search,
      vendor: filters.vendor,
      product: filters.product,
      status: filters.status,
      assigneeUserId: filters.assigneeUserId,
      risk: filters.risk,
      fromDate: filters.fromDate,
      toDate: filters.toDate,
      summaryBucket: filters.summaryBucket
    };

    for (const [name, value] of Object.entries(optionalFilters)) {
      if (value) {
        params = params.set(name, value);
      }
    }

    return this.http.get<DashboardSarRequestPage>(
      `${this.baseUrl}/api/v1/dashboard/sar-requests`,
      { params }
    );
  }
}
