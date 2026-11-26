export interface BlankQuestionOption {
  optionId: string;
  optionCode: string;
  optionLabel: string;
  displayOrder: number;
  optionWeight?: number;
  weight?: number;
}
export interface BlankQuestion { questionId: string; questionCode: string; label: string; responseType: 'text' | 'single_select' | 'multi_select'; required: boolean; sectionCode: string | null; questionOrder: number | null; riskDomain: string; parentQuestionId: string | null; triggerOptionId: string | null; options: BlankQuestionOption[]; }
export interface BlankQuestionSection { sectionCode: string | null; questions: BlankQuestion[]; }
export interface ActiveIntakeQuestionnaire { intakeQuestionnaireVersionId: string; intakeVersion: string; triageQuestionnaireVersionId: string; triageVersion: string; sections: BlankQuestionSection[]; triage: BlankQuestion[]; }
export interface AssessmentResponseInput { questionId: string; selectedOptionId?: string; selectedOptionIds?: string[]; answerValue?: string; }
export interface AssessmentCreateRequest { intakeQuestionnaireVersionId: string; triageQuestionnaireVersionId: string; technologyName: string; vendorName: string; productName: string; responses: AssessmentResponseInput[]; }
export interface AssessmentCreateResponse { assessmentId: string; workflowId: string; status: 'INTAKE_SAVED'; }
export type QuestionnaireType = 'intake' | 'triage';
export type QuestionnaireVersionStatus = 'draft' | 'active' | 'retired';

export interface QuestionnaireOption {
  optionId: string;
  optionCode: string;
  optionLabel: string;
  displayOrder: number;
  riskWeight: number | null;
  riskBand?: string | null;
  riskSignal?: string | null;
}

export interface ManagedQuestionnaireQuestion {
  questionId: string;
  questionCode: string;
  questionText: string;
  responseType: 'text' | 'single_select' | 'multi_select';
  isRequired: boolean;
  sectionCode: string | null;
  questionOrder: number;
  riskDomain: string | null;
  questionWeight: number | null;
  whyItMatters: string | null;
  isVisible: boolean;
  parentQuestionId: string | null;
  triggerOptionId: string | null;
  options: QuestionnaireOption[];
}

export interface QuestionnaireVersion {
  questionnaireVersionId: string;
  questionnaireType: QuestionnaireType;
  version: string;
  status: QuestionnaireVersionStatus;
  basedOnVersionId: string | null;
  lockVersion: number;
  createdAt: string | null;
  updatedAt: string | null;
  publishedAt: string | null;
  lowRiskThresholdPct: number | null;
  mediumRiskThresholdPct: number | null;
  maximumPossibleScore?: number | null;
  questions: ManagedQuestionnaireQuestion[];
}

export interface QuestionnaireVersionSummary {
  questionnaireVersionId: string;
  questionnaireType: QuestionnaireType;
  version: string;
  status: QuestionnaireVersionStatus;
  basedOnVersionId: string | null;
  lockVersion: number;
  createdAt: string | null;
  updatedAt: string | null;
  publishedAt: string | null;
}

export interface QuestionnaireDraftValidation {
  valid: boolean;
  questionnaireVersionId: string;
  lockVersion: number;
  questionCount: number;
  maximumPossibleScore: number | null;
  lowRiskThresholdPct: number | null;
  mediumRiskThresholdPct: number | null;
  errors: string[];
  warnings: string[];
}

export interface QuestionnaireQuestionInput {
  expectedLockVersion: number;
  questionText: string;
  responseType?: 'text' | 'single_select' | 'multi_select';
  isRequired?: boolean;
  sectionCode?: string | null;
  questionOrder: number;
  riskDomain?: string | null;
  questionWeight?: number | null;
  whyItMatters?: string | null;
  triggerOptionId?: string | null;
  confirmCascade?: boolean;
  options: Array<{ optionId?: string; optionLabel: string; displayOrder: number; riskWeight?: number }>;
}
export interface CurrentUserProfile {
  userId: string;
  username: string;
  role: string;
  permissions: {
    canCreateSar: boolean;
    canViewAllSars: boolean;
    canEditOwnedSar: boolean;
    canActOnOwnedSar: boolean;
  };
}
export interface IntakeQuestionUpdateRequest { selectedOptionId?: string | null; selectedOptionIds?: string[]; answerValue?: string | null; reason?: string | null; expectedWorkflowVersion: number; }
export interface IntakeQuestionUpdateResponse { questionId: string; selectedOptionId: string | null; selectedOptionIds: string[]; answerValue: string | null; responseVersion: number; workflowVersion: number; deletedInactiveResponseQuestionIds: string[]; updatedAt: string; status: 'saved'; }
export interface AiAnalysisResponseUpdateInput { questionId: string; selectedOptionId?: string; answerValue?: string; reason: string; }
export interface AiAnalysisResponsesUpdateRequest { expectedWorkflowVersion: number; responses: AiAnalysisResponseUpdateInput[]; }
export interface AiAnalysisResponsesUpdateResponse { assessmentId: string; updatedCount: number; responseVersion: number; workflowVersion: number; status: 'recalculation_queued'; }

export interface IntakeOverviewQuestionOption {
  optionId: string;
  optionCode: string;
  optionLabel: string;
  displayOrder: number;
}

export interface IntakeOverviewQuestion {
  questionId: string;
  questionCode: string;
  label: string;
  answer: string | null;
  responseType: string;
  required: boolean;
  riskDomain: string;
  selectedOptionId: string | null;
  selectedOptionIds: string[];
  answerValue: string | null;
  parentQuestionId: string | null;
  triggerOptionId: string | null;
  isApplicable: boolean;
  options: IntakeOverviewQuestionOption[];
}

export interface IntakeOverviewSection {
  code: string;
  title: string;
  questions: IntakeOverviewQuestion[];
}

export interface IntakeOverviewHeader {
  technologyName: string | null;
  sourceSystem: string | null;
  questionnaireVersion: string | null;
}

export interface IntakeOverview {
  assessmentId: string;
  header: IntakeOverviewHeader;
  sections: IntakeOverviewSection[];
  triage: IntakeOverviewQuestion[];
}

export interface AssessmentDetailsLinkSet {
  self: string;
  intake: string;
  inherentRisk: string;
  aiAnalysis: string;
  documents: string;
  documentChecklist: string;
  vendorReputation: string;
  vendorReputationView: string | null;
  reportPreview: string;
  report: string | null;
  reportDownload: string | null;
}

export interface AssessmentDetailsRisk {
  latestRunId: string | null;
  latestRunStatus: string | null;
  riskRunId: string | null;
  level: string | null;
  score: number | null;
  highRiskQuestionCount: number;
  executiveSummary: string | null;
  errorSummary: string | null;
  startedAt: string | null;
  completedAt: string | null;
  calculatedAt: string | null;
}

export interface AssessmentDetails {
  assessmentId: string;
  sarReference: string | null;
  technologyName: string | null;
  productName: string | null;
  vendorName: string | null;
  requestedBy: string | null;
  rawStatus: string | null;
  status: string | null;
  assessment: string | null;
  access: string | null;
  owner: { userId: string; username: string; role: string } | null;
  workflow: { currentState: string | null; workflowVersion: number | null; createdAt: string | null; updatedAt: string | null; completedAt: string | null; errorSummary: string | null } | null;
  progressPercent: number | null;
  risk: AssessmentDetailsRisk | null;
  intake: { status: string | null; totalResponses: number; answeredResponses: number; lastUpdatedAt: string | null } | null;
  documents: { totalDocuments: number; latestUploadedAt: string | null } | null;
  documentChecklist: { status: string | null; summaryText: string | null; itemCount: number; limitations: string[] } | null;
  vendorReputation: { status: string | null; updatedAt: string | null; errorSummary: string | null } | null;
  report: { reportId: string; status: string | null; reportVersion: number | null; originalFilename: string | null; fileSizeBytes: number | null; createdAt: string | null; limitations: string[] } | null;
  createdAt: string | null;
  updatedAt: string | null;
  completedAt: string | null;
  links: AssessmentDetailsLinkSet;
}

export type DashboardStatus =
  | 'received'
  | 'processing'
  | 'awaiting_review'
  | 'completed'
  | 'completed_with_limitations'
  | 'failed'
  | 'cancelled';

export type DashboardRisk = 'low' | 'medium' | 'high' | 'critical' | 'not_assessed';

export type DashboardSummaryBucket =
  | 'pending'
  | 'assigned_to_me'
  | 'high_risk'
  | 'completed_this_month';

export interface DashboardSummary {
  sarRequestsReceived: number;
  receivedToday: number;
  processed: number;
  pending: number;
  assignedToMe: number;
  highRisk: number;
  completedThisMonth: number;
}

export interface FilterValueOption { value: string; label: string; }
export interface AssigneeOption { userId: string; username: string; }

export interface DashboardFilterOptions {
  vendors: string[];
  products: string[];
  statuses: FilterValueOption[];
  assignees: AssigneeOption[];
  risks: FilterValueOption[];
}

export interface DashboardSarRequest {
  sarId: string;
  sarReference?: string | null;
  referenceId?: string | null;
  product: string;
  vendor: string | null;
  category: string | null;
  assessment: string;
  workflowState: string | null;
  status: DashboardStatus;
  assigneeUserId: string;
  assignedTo: string;
  access: string | null;
  risk: DashboardRisk;
  riskScore: number | null;
  createdAt: string;
  dueAt: string | null;
  progressPercent: number | null;
}

export interface DashboardSarRequestPage {
  totalRecords: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: DashboardSarRequest[];
}

export interface DashboardSarRequestFilters {
  search?: string;
  vendor?: string;
  product?: string;
  status?: DashboardStatus;
  assigneeUserId?: string;
  risk?: DashboardRisk;
  fromDate?: string;
  toDate?: string;
  summaryBucket?: DashboardSummaryBucket;
  page: number;
  pageSize: number;
}

export interface AssessmentDocument {
  document_id: string;
  assessment_id: string;
  original_filename: string;
  content_type: string;
  file_size_bytes: number;
  system_document_type: string;
  upload_source: string;
  created_at: string;
}

export interface AssessmentDocumentList { documents: AssessmentDocument[]; }
export type ChecklistVerdict = 'Required' | 'Recommended' | 'N/A';
export type ChecklistOverride = ChecklistVerdict | 'Not selected';
export interface DocumentChecklistItem {
  itemId: string;
  documentType: string;
  itemOrder: number;
  baseVerdict: string;
  effectiveVerdict: string;
  detectedFileStatus: string;
  detectedDocumentId: string | null;
  reviewerVerdict: string | null;
  reviewerReason: string | null;
  vendorCertificationAutomaticStatus: string | null;
  vendorCertificationAnalystStatus: string | null;
  vendorCertificationEffectiveStatus: string | null;
}
export interface DocumentChecklist {
  runId: string;
  assessmentId: string;
  workflowId: string;
  workflowState: string;
  workflowVersion: number;
  status: string;
  summaryText: string | null;
  summaryStatus: string;
  limitations: unknown[];
  createdAt: string;
  items: DocumentChecklistItem[];
}
export interface DocumentChecklistItemReviewRequest {
  reviewer_verdict: ChecklistVerdict | null;
  reason: string | null;
}
export interface DocumentChecklistReviewSubmissionRequest {
  checklistRunId: string;
  expectedWorkflowVersion: number;
}
export interface DocumentChecklistReviewSubmissionResponse {
  checklistRunId: string;
  reviewId: string;
  status: 'accepted';
}

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export interface AiAnalysisRunSummary {
  analysisRunId: string | null;
  status: string | null;
  createdAt: string | null;
}

export interface AiAnalysisQuestionOption {
  optionId: string;
  optionCode: string;
  optionLabel: string;
  riskWeight: number | null;
  riskBand: RiskLevel | null;
  riskSignal: string | null;
}

export interface AiAnalysisQuestion {
  questionId: string;
  questionNumber: string;
  questionText: string;
  domain: string;
  selectedOptionId: string | null;
  answerValue: string | null;
  options: AiAnalysisQuestionOption[];
  riskBand: RiskLevel | null;
  questionWeight: number | null;
  optionWeight: number | null;
  riskScore: number | null;
  riskSignal: string | null;
  whyItMatters: string | null;
  reviewerRemarks: string | null;
}

export interface AiAnalysisResponse {
  assessmentId: string;
  latestAnalysisRun: AiAnalysisRunSummary;
  questions: AiAnalysisQuestion[];
}

export interface InherentRiskValue {
  level: RiskLevel;
  label: string;
  highRiskQuestionCount: number;
  sourceText: string;
}

export interface TopRiskDriver {
  domain: string;
  level: RiskLevel;
}

export interface InherentRiskCalculationAcceptedResponse {
  assessmentId: string;
  workflowId: string;
  requestId: string;
  status: 'accepted';
}

export interface InherentRiskResponse {
  assessmentId: string;
  analysisRunId: string | null;
  status: string;
  inherentRisk: InherentRiskValue;
  topRiskDrivers: TopRiskDriver[];
  executiveSummary: { text: string | null; status: string; generatedAt: string | null };
  links: Record<string, string | null>;
}

export interface VendorReputationCurrentStatus {
  assessment_id: string;
  request_id?: string | null;
  task_id?: string | null;
  job_id?: string | null;
  status: string;
  updated_at?: string | null;
  error_summary?: string | null;
}

export type VendorCertificationStatus = 'Available' | 'Under NDA' | 'Not Available' | 'Unknown';
export type VendorCertificationResolvedFrom = 'reviewer_override' | 'reviewer_supplied' | 'agent_discovered';

export interface VendorReputationCertificationResolution {
  autoStatus: VendorCertificationStatus;
  autoEvidenceText: string | null;
  autoConfidence: string | null;
  reviewerSuppliedStatus: VendorCertificationStatus | null;
  reviewerSuppliedEvidenceText: string | null;
  reviewerSuppliedConfidence: string | null;
  reviewerSuppliedLimitations: unknown[];
  reviewerStatus: VendorCertificationStatus | null;
  effectiveStatus: VendorCertificationStatus;
  effectiveResolvedFrom: VendorCertificationResolvedFrom;
  effectiveLimitations: unknown[];
}

export interface VendorReputationCertifications {
  soc2TypeIi?: VendorReputationCertificationResolution;
  iso27001?: VendorReputationCertificationResolution;
}

export interface VendorReputationSignalCounts {
  positive: number;
  neutral: number;
  negative: number;
}

export interface VendorReputationOverallAssessment {
  riskBand: 'low' | 'medium' | 'high' | 'not_assessed';
  riskRationale: string;
  aiSummary: string;
  signalCounts: VendorReputationSignalCounts;
  generatedAt: string;
  otherSourcesRiskBand: 'low' | 'medium' | 'high' | 'not_assessed' | null;
  overallRiskPolicyVersion: string | null;
}

export interface VendorReputationSummaryResponse {
  overallAssessment: VendorReputationOverallAssessment | null;
  certifications: VendorReputationCertifications | null;
}

export interface VendorReputationRow {
  id: string;
  row_order: number;
  source: string;
  category: string;
  sentiment: string;
  ai_interpretation: string;
  risk_impact: string;
  confidence: string;
  sources?: Record<string, unknown>[];
  limitations?: unknown[];
  requires_analyst_review: boolean;
  created_at: string;
}

export interface VendorReputationEvidenceItem {
  id: string;
  stream_type: string;
  source_system: string;
  processing_method: string;
  evidence_type: string;
  evidence_label?: string | null;
  source_url?: string | null;
  source_title?: string | null;
  claim?: string | null;
  evidence_text?: string | null;
  confidence?: string | null;
  requires_analyst_review: boolean;
}

export interface VendorReputationHitlReview {
  trust_center_url?: string | null;
  soc2_auto_status: VendorCertificationStatus;
  soc2_auto_evidence_text?: string | null;
  soc2_reviewer_status?: VendorCertificationStatus | null;
  iso27001_auto_status: VendorCertificationStatus;
  iso27001_auto_evidence_text?: string | null;
  iso27001_reviewer_status?: VendorCertificationStatus | null;
  reviewer_remarks?: string | null;
  review_status: string;
  soc2TypeIi: VendorReputationCertificationResolution;
  iso27001: VendorReputationCertificationResolution;
}

export interface VendorReputationView {
  id: string;
  status: string;
  vendor_name: string;
  product_name?: string | null;
  pipeline_profile: string;
  requires_analyst_review: boolean;
  limitations?: unknown[];
  error_summary?: string | null;
  created_at: string;
  completed_at?: string | null;
  rows?: VendorReputationRow[];
  evidence_items?: VendorReputationEvidenceItem[];
  hitl_review?: VendorReputationHitlReview | null;
  overallAssessment?: VendorReputationOverallAssessment | null;
  certifications?: VendorReputationCertifications | null;
}

export interface VerifyTrustCenterResponse {
  assessment_id: string;
  job_id: string;
  request_id: string;
  status: string;
  review_status: string;
}

export interface SubmitVendorHitlReviewRequest {
  soc2_reviewer_status: VendorCertificationStatus | null;
  iso27001_reviewer_status: VendorCertificationStatus | null;
  reviewer_remarks: string | null;
}

export interface SubmitVendorHitlReviewResponse extends VerifyTrustCenterResponse {}

export interface VendorReputationLiveEvidenceItem {
  id: string;
  stream_type: string;
  source_system: string;
  evidence_type: string;
  evidence_label?: string | null;
  source_url?: string | null;
  title?: string | null;
  evidence_text?: string | null;
  confidence?: string | null;
  requires_analyst_review: boolean;
}

export interface VendorReputationLiveEvidence {
  web?: VendorReputationLiveEvidenceItem[];
  news?: VendorReputationLiveEvidenceItem[];
  structured?: VendorReputationLiveEvidenceItem[];
}

export interface ReportMetadata {
  reportId: string;
  assessmentId: string;
  sourceWorkflowVersion: number;
  reportVersion: number;
  originalFilename: string;
  contentType: string;
  fileSizeBytes: number;
  sha256: string;
  limitations: unknown[];
  createdAt: string;
  staleAt: string | null;
}

export interface ReportPreviewChecklistItem {
  itemId: string;
  documentType: string;
  baseVerdict: string;
  effectiveVerdict: string;
  detectedFileStatus: string;
  detectedDocumentId: string | null;
  reviewerVerdict: string | null;
  reviewerReason: string | null;
}

export interface ReportPreviewVendorReputation {
  summary: string | null;
}

export interface ReportPreview {
  assessmentId: string;
  generatedAt: string;
  assessment: { technologyName: string | null; sourceSystem: string | null; questionnaireVersion: string | null };
  riskAssessment: { inherentRiskLevel: string; executiveSummary: string | null; status: string; topRiskDrivers: { domain: string; level: string }[] };
  businessContactDetails: { businessUnit: string | null; sponsorBusinessOwner: string | null };
  solutionOverview: { launchDate: string | null; businessFunctionSolutionOverview: string | null };
  architecture: { architectureDetails: string | null; documentId: string | null; filename: string | null; contentType: string | null };
  hosting: { hostingModel: string | null; hostedBy: string | null; accessedBy: string | null };
  dataHosted: { dataResidency: string | null; confidentiality: string | null; integrity: string | null };
  dataFlow: { dataFlow: string | null };
  businessContinuity: { businessContinuityRating: string | null; rpoRto: string | null; backupAndRestore: string | null };
  thirdPartyMeasures: { thirdPartyAssessment: string | null; sla: string | null };
  documentChecklist: { summary: string | null; status: string; items: ReportPreviewChecklistItem[]; missingRequiredCount: number };
  vendorReputation: ReportPreviewVendorReputation | null;
  limitations: string[];
}
