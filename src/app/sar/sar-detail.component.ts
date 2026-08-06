import { CommonModule, DatePipe, DecimalPipe, TitleCasePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import { AssessmentDetails, AssessmentDocument, DocumentChecklist, InherentRiskResponse, IntakeOverview, IntakeOverviewQuestion, IntakeOverviewQuestionOption, IntakeOverviewSection, IntakeQuestionUpdateResponse, ReportPreview } from '../api/api.models';

interface IntakeQuestionDraft {
  selectedOptionId: string | null;
  answerValue: string;
}

@Component({
  selector: 'sar-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, DatePipe, DecimalPipe, TitleCasePipe],
  template: `
    <main class="sar-detail-page">
      @if (loadingDetails()) {
        <section class="detail-loading-card" aria-live="polite"><span class="detail-loader"></span><div><strong>Loading assessment details</strong><span>Retrieving the SAR request summary.</span></div></section>
      }

      @if (error()) {
        <section class="detail-error-card" role="alert"><strong>Unable to load this SAR request</strong><span>{{ error() }}</span><button type="button" class="button secondary" (click)="loadDetails()">Try again</button></section>
      }

      @if (details(); as assessment) {
        <section class="sar-detail-top-layout">
          <section class="sar-detail-hero">
            <div class="sar-identity">
              <a routerLink="/workspace" class="back detail-back">← Back to Workspace</a>
              <p class="eyebrow">SECURITY ASSESSMENT REQUEST</p>
              <div class="sar-id-row">
                <span class="sar-id-chip">{{ assessment.sarReference || 'SAR request' }}</span>
                <button type="button" class="sar-copy-button" (click)="copySarId()" [attr.aria-label]="'Copy ' + (assessment.sarReference || 'SAR ID')">{{ sarIdCopied() ? 'Copied' : '⧉' }}</button>
              </div>
              <h1>{{ assessment.technologyName || 'Security assessment' }}</h1>
              <p class="sar-detail-subtitle">{{ assessment.vendorName || 'Vendor not specified' }} <span>·</span> {{ assessment.productName || 'Product not specified' }}</p>
            </div>
          </section>
          <section class="sar-overview-card">
          <div class="sar-overview-main">
            <div class="sar-progress-header"><div><p>ASSESSMENT PROGRESS</p><strong>{{ assessment.progressPercent || 0 }}% complete</strong></div><span class="detail-status" [class]="'detail-status ' + statusClass(assessment.status)">{{ readableStatus(assessment.status) }}</span></div>
            <div class="sar-progress-track"><span [style.width.%]="assessment.progressPercent || 0"></span></div>
            <div class="sar-owner-line"><span>Requested by <strong>{{ assessment.requestedBy || '—' }}</strong></span><span>Owner <strong>{{ assessment.owner?.username || 'Unassigned' }}</strong></span><span>Last updated <strong>{{ assessment.updatedAt | date:'d MMM y, h:mm a' }}</strong></span></div>
          </div>
          <div
            class="sar-overview-risk"
            [class]="'sar-overview-risk risk-' + (assessment.risk?.level || 'unknown')"
          >
            <span>INHERENT RISK</span>
            <strong>{{ assessment.risk?.level ? (assessment.risk!.level | titlecase) : 'Pending' }}</strong>
            <p>
              @if (assessment.risk?.score !== null && assessment.risk?.score !== undefined) {
                Score {{ assessment.risk!.score | number:'1.0-0' }} / 100
              } @else {
                Not yet calculated
              }
            </p>
          </div>
          </section>
        </section>

        <section class="sar-stat-grid" aria-label="Assessment summary">
          <article><span>Intake responses</span><strong>{{ assessment.intake?.answeredResponses || 0 }}<small>/ {{ assessment.intake?.totalResponses || 0 }}</small></strong><p>{{ readableStatus(assessment.intake?.status) }}</p></article>
          <article><span>Evidence documents</span><strong>{{ assessment.documents?.totalDocuments || 0 }}</strong><p>{{ assessment.documentChecklist?.itemCount || 0 }} checklist items</p></article>
          <article><span>Vendor reputation</span><strong>{{ readableStatus(assessment.vendorReputation?.status) }}</strong><p>Research status</p></article>
          <article><span>Assessment report</span><strong>{{ readableStatus(assessment.report?.status) }}</strong><p>{{ assessment.report?.reportVersion ? 'Version ' + assessment.report!.reportVersion : 'Not generated' }}</p></article>
        </section>

        <section class="card detail-card sar-detail-card">
          <nav class="tabs detail-tabs" aria-label="Assessment detail tabs">
            @for (tab of tabs; track tab) {
              <button
                type="button"
                [class.active]="activeTab() === tab"
                [disabled]="tab === 'Assessment Report' && !canOpenReport()"
                [attr.title]="tab === 'Assessment Report' && !canOpenReport() ? 'Complete the document checklist to unlock the report' : null"
                (click)="selectTab(tab)"
              >
                {{ tab }}
              </button>
            }
          </nav>

          @if (activeTab() === 'Intake Overview') {
            <div class="tab-content intake-overview-content">
              <div class="intake-overview-intro">
                <div>
                  <p class="section-kicker">SUBMITTED RESPONSES</p>
                  <h2>Intake overview</h2>
                  <p class="muted">Review the submitted business, hosting, and security context for this request.</p>
                </div>
                <div class="intake-mode-actions">
                  <span class="read-only-chip"><span></span>Read-only responses</span>
                  <button type="button" class="calculate-risk-button" (click)="calculateInherentRisk()" [disabled]="calculatingRisk()"><span aria-hidden="true">✦</span>{{ calculatingRisk() ? 'Calculating…' : 'Calculate inherent risk' }}</button>
                </div>
              </div>

              @if (loadingIntake()) {
                <div class="detail-inline-loading">
                  <span class="detail-loader"></span>
                  Loading submitted responses…
                </div>
              }

              @if (intakeError()) {
                <div class="detail-inline-error">
                  {{ intakeError() }}
                  <button type="button" (click)="loadIntakeOverview()">Try again</button>
                </div>
              }
              @if (intake()) {
                <div class="intake-review-sections">
                  @for (section of displaySections(); track section.code; let index = $index) {
                    <section class="intake-review-section" [id]="section.code">
                      <header class="intake-review-section-header">
                        <div class="intake-review-section-title">
                          <span>{{ index + 1 | number:'2.0-0' }}</span>
                          <div>
                            <p>QUESTIONNAIRE SECTION</p>
                            <h3>{{ section.title }}</h3>
                          </div>
                        </div>
                        <span class="response-count">
                          {{ section.questions.length }}
                          {{ section.questions.length === 1 ? 'response' : 'responses' }}
                        </span>
                      </header>

                      <div class="intake-answer-grid">
                        @for (question of section.questions; track question.questionId) {
                          <article class="intake-answer-card" [class.is-editing]="editMode()">
                            <div class="intake-answer-question">
                              <p>{{ question.label }}</p>
                              <div>
                                <span class="detail-domain-badge">
                                  {{ question.riskDomain || 'General' }}
                                </span>
                                @if (question.required) {
                                  <span class="detail-required-badge">Required</span>
                                }
                              </div>
                            </div>
                            @if (editMode()) {
                              <div class="intake-answer-editor">
                                @if (question.options?.length) {
                                  <label [for]="'answer-' + question.questionId">Select an answer</label>
                                  <select [id]="'answer-' + question.questionId" [value]="draftFor(question).selectedOptionId || ''" (change)="saveOption(question, $any($event.target).value || null)">
                                    <option value="">Select an answer</option>
                                    @for (option of question.options; track option.optionId) {
                                      <option [value]="option.optionId">{{ option.optionLabel }}</option>
                                    }
                                  </select>
                                } @else {
                                  <label [for]="'answer-' + question.questionId">Your answer</label>
                                  <textarea [id]="'answer-' + question.questionId" rows="4" [value]="draftFor(question).answerValue" (input)="queueTextSave(question, $any($event.target).value)"></textarea>
                                }
                                @if (questionUpdateError()) {
                                  <p class="intake-save-error" role="alert">{{ questionUpdateError() }}</p>
                                }
                                <span class="intake-auto-save">{{ savingQuestionId() === question.questionId ? 'Saving…' : questionUpdateSuccess() === question.questionId ? 'Saved' : 'Changes save automatically' }}</span>
                              </div>
                            } @else {
                              <div class="intake-answer-value" [class.is-empty]="!answerFor(question)">
                                {{ answerFor(question) || 'Not provided' }}
                              </div>
                            }
                          </article>
                        }
                      </div>
                    </section>
                  }
                </div>
              }
            </div>
          }

          @if (activeTab() === 'Inherent Risk') {
            <div class="tab-content inherent-risk-content">
              @if (loadingInherentRisk()) {
                <div class="detail-inline-loading">
                  <span class="detail-loader"></span>
                  Calculating the inherent risk view…
                </div>
              }

              @if (inherentRiskError()) {
                <div class="detail-inline-error">
                  {{ inherentRiskError() }}
                  <button type="button" (click)="loadInherentRisk()">Try again</button>
                </div>
              }

              @if (inherentRisk(); as riskAnalysis) {
                <section class="inherent-summary-card">
                  <div class="inherent-summary-section">
                    <div class="inherent-summary-title">
                      <p>QUALITATIVE INHERENT RISK</p>
                      <a [routerLink]="['/sar', assessmentId(), 'ai-analysis']">AI Analysis Breakdown — Review &amp; Adjust Risk →</a>
                    </div>
                    <div class="inherent-risk-result">
                      <span class="risk-level-pill" [class]="'risk-level-pill ' + riskClass(riskAnalysis.inherentRisk.level)">
                        {{ readableStatus(riskAnalysis.inherentRisk.level) }}
                      </span>
                      <strong>{{ riskAnalysis.inherentRisk.label || readableStatus(riskAnalysis.inherentRisk.level) }}</strong>
                      @if (riskAnalysis.inherentRisk.highRiskQuestionCount > 0) {
                        <span class="risk-alert-pill">◉ {{ riskAnalysis.inherentRisk.highRiskQuestionCount }} questions carry a high risk rating</span>
                      }
                    </div>
                    <p class="inherent-supporting-text">{{ riskAnalysis.inherentRisk.sourceText || 'Derived from SAR triage questions.' }}</p>
                  </div>

                  <div class="inherent-summary-section vendor-reputation-summary">
                    <div class="inherent-summary-title">
                      <p>VENDOR REPUTATION BAND</p>
                      <a [routerLink]="['/sar', assessmentId(), 'vendor-reputation']">Vendor Reputation Breakdown — Review &amp; Add Sources →</a>
                    </div>
                    <div class="inherent-risk-result">
                      <span class="risk-level-pill" [class]="'risk-level-pill ' + riskClass(vendorRiskLevel(assessment.vendorReputation?.status))">
                        {{ readableStatus(vendorRiskLevel(assessment.vendorReputation?.status)) }}
                      </span>
                      <strong>{{ vendorRiskLabel(assessment.vendorReputation?.status) }}</strong>
                    </div>
                    <p class="inherent-supporting-text" id="vendor-reputation">{{ vendorReputationText(assessment.vendorReputation?.status) }}</p>
                    @if (assessment.vendorReputation?.errorSummary) {
                      <span class="vendor-limitation-pill">{{ assessment.vendorReputation!.errorSummary }}</span>
                    }
                  </div>
                </section>

                <div class="inherent-insights-grid" id="risk-drivers">
                  <section class="risk-drivers-card">
                    <header>
                      <h2>Top Risk Drivers</h2>
                      <span>By risk category</span>
                    </header>
                    <div class="risk-driver-list">
                      @for (driver of riskAnalysis.topRiskDrivers; track driver.domain) {
                        <article>
                          <strong>{{ driver.domain }}</strong>
                          <span class="risk-level-pill" [class]="'risk-level-pill ' + riskClass(driver.level)">{{ readableStatus(driver.level) }}</span>
                        </article>
                      } @empty {
                        <p class="empty-risk-drivers">Risk drivers will appear when analysis is complete.</p>
                      }
                    </div>
                  </section>

                  <section class="ai-executive-card">
                    <header><span>✧</span><h2>AI Executive Summary</h2></header>
                    <div>
                      <p>{{ riskAnalysis.executiveSummary.text || 'Executive summary will appear once AI analysis completes.' }}</p>
                    </div>
                  </section>
                </div>
              }
            </div>
          }

          @if (activeTab() === 'Assessment Report') {
            <div class="tab-content report-preview-content">
              @if (loadingReportPreview()) { <div class="detail-inline-loading"><span class="detail-loader"></span> Preparing report preview…</div> }
              @if (reportPreviewError()) { <div class="detail-inline-error">{{ reportPreviewError() }}<button type="button" (click)="loadReportPreview()">Try again</button></div> }
              @if (reportPreview(); as report) {
                <header class="report-preview-header">
                  <div><p class="section-kicker">INITIAL SAR REPORT</p><h2>Board-ready Initial SAR Report</h2><p>Inherent Risk stage · Residual Risk is intentionally excluded.</p></div>
                  <div class="report-preview-actions">
                    <button type="button" class="report-checklist-button" (click)="showChecklistNotice.set(true)">☑ Checklist <b>{{ report.documentChecklist.missingRequiredCount }} missing</b></button>
                    <button type="button" class="report-pdf-button" [disabled]="downloadingPdf() || downloadingDocx() || !assessment.report?.reportId" (click)="downloadPdf(assessment.report?.reportId)">{{ downloadingPdf() ? 'Preparing PDF…' : '⇩ Download PDF' }}</button>
                    <button type="button" class="report-download-button" [disabled]="downloadingPdf() || downloadingDocx() || !assessment.report?.reportId" (click)="downloadDocx(assessment.report?.reportId)">{{ downloadingDocx() ? 'Preparing DOCX…' : '⇩ Download DOCX' }}</button>
                  </div>
                </header>
                @if (showChecklistNotice()) { <div class="report-checklist-notice">Checklist creation will be connected when its workflow API is available. The preview currently identifies {{ report.documentChecklist.missingRequiredCount }} required missing document{{ report.documentChecklist.missingRequiredCount === 1 ? '' : 's' }}.</div> }
                <article class="report-document">
                  <header class="report-document-title"><p>KPMG CANADA</p><h1>Pre-Final Security Assessment Report</h1><span>Inherent Risk — Stage 1</span><div class="report-document-meta"><span>Assessment ID <b>{{ report.assessmentId }}</b></span><span>Generated <b>{{ report.generatedAt | date:'d MMM y, h:mm a' }}</b></span><span>Questionnaire <b>v{{ report.assessment.questionnaireVersion || '—' }}</b></span></div></header>
                  <section class="report-section report-risk-section"><h2>Inherent Risk Assessment</h2><div class="report-risk-overview"><p>OVERALL INHERENT RISK</p><strong [class]="'report-risk-level ' + riskClass(report.riskAssessment.inherentRiskLevel)">{{ readableStatus(report.riskAssessment.inherentRiskLevel) }}</strong><span>{{ report.riskAssessment.topRiskDrivers.length }} primary risk drivers identified</span><div class="report-risk-drivers">@for (driver of report.riskAssessment.topRiskDrivers; track driver.domain) { <span [class]="'risk-' + driver.level">{{ driver.domain }}</span> }</div></div><p>{{ report.riskAssessment.executiveSummary || 'Executive summary is not available.' }}</p></section>
                  <section class="report-section"><h2>Business Contact Details</h2><div class="report-field-grid"><div><span>Project name</span><strong>{{ report.assessment.technologyName || 'Not provided' }}</strong></div><div><span>Business unit</span><strong>{{ report.businessContactDetails.businessUnit || 'Not provided' }}</strong></div><div><span>Business owner</span><strong>{{ report.businessContactDetails.sponsorBusinessOwner || 'Not provided' }}</strong></div><div><span>Questionnaire version</span><strong>{{ report.assessment.questionnaireVersion || 'Not provided' }}</strong></div></div></section>
                  <section class="report-section"><h2>Solution & Architecture</h2><div class="report-field-grid"><div><span>Solution overview</span><strong>{{ report.solutionOverview.businessFunctionSolutionOverview || 'Not provided' }}</strong></div><div><span>Architecture document</span><strong>{{ report.architecture.filename || 'Not provided' }}</strong></div><div><span>Hosting model</span><strong>{{ report.hosting.hostingModel || 'Not provided' }}</strong></div><div><span>Hosted by / accessed by</span><strong>{{ report.hosting.hostedBy || 'Not provided' }} · {{ report.hosting.accessedBy || 'Not provided' }}</strong></div></div></section>
                  <section class="report-section"><h2>Data, Continuity & Third-Party Measures</h2><div class="report-field-grid"><div><span>Data residency</span><strong>{{ report.dataHosted.dataResidency || 'Not provided' }}</strong></div><div><span>Confidentiality / integrity</span><strong>{{ report.dataHosted.confidentiality || 'Not provided' }} · {{ report.dataHosted.integrity || 'Not provided' }}</strong></div><div><span>Business continuity</span><strong>{{ report.businessContinuity.businessContinuityRating || 'Not provided' }} · {{ report.businessContinuity.rpoRto || 'Not provided' }}</strong></div><div><span>Third-party assurance</span><strong>{{ report.thirdPartyMeasures.thirdPartyAssessment || 'Not provided' }} · SLA: {{ report.thirdPartyMeasures.sla || 'Not provided' }}</strong></div></div><div class="report-narrative"><span>Data flow</span><p>{{ report.dataFlow.dataFlow || 'Not provided' }}</p></div></section>
                  <section class="report-section"><h2>Document Checklist</h2><p>{{ report.documentChecklist.summary || 'No checklist summary is available.' }}</p><div class="report-checklist-items">@for (item of report.documentChecklist.items; track item.itemId) { <div [class]="'report-checklist-item ' + item.detectedFileStatus"><strong>{{ item.documentType }}</strong><span>{{ item.effectiveVerdict }}</span><small>{{ readableStatus(item.detectedFileStatus) }}</small></div> }</div></section>
                  @if (report.limitations.length) { <section class="report-limitations"><strong>Report limitations</strong>@for (limitation of report.limitations; track limitation) { <span>{{ limitation }}</span> }</section> }
                </article>
              }
            </div>
          }

          @if (activeTab() === 'Checklist') {
            <div class="tab-content checklist-content">
              <div class="checklist-intro"><div><p class="section-kicker">DOCUMENT READINESS</p><h2>Assessment checklist</h2><p class="muted">Upload missing supporting documents before the assessment report can be opened.</p></div><label class="checklist-upload-button" [class.is-uploading]="uploadingDocument()"><input type="file" (change)="uploadChecklistDocument($event)" [disabled]="uploadingDocument()" /><span>⇧</span>{{ uploadingDocument() ? 'Uploading…' : 'Upload document' }}</label></div>
              @if (checklistError()) { <div class="detail-inline-error">{{ checklistError() }} <button type="button" (click)="loadChecklist()">Try again</button></div> }
              @if (checklistSuccess()) { <div class="checklist-success">{{ checklistSuccess() }}</div> }
              @if (loadingChecklist()) { <div class="detail-inline-loading"><span class="detail-loader"></span> Loading document checklist…</div> }
              @if (checklist(); as currentChecklist) { <section class="checklist-summary"><strong>{{ currentChecklist.summaryText || 'Document checklist is ready for review.' }}</strong><span>{{ missingChecklistItems().length }} document{{ missingChecklistItems().length === 1 ? '' : 's' }} still required</span></section><section class="checklist-items">@for (item of currentChecklist.items; track item.itemId) { <article [class.is-missing]="isChecklistItemMissing(item)"><div><strong>{{ item.documentType }}</strong><span>{{ readableStatus(item.effectiveVerdict) }}</span></div><small>{{ item.detectedDocumentId ? 'Document attached' : 'No document attached' }}</small></article> }</section> }
              <section class="checklist-documents"><h3>Uploaded documents</h3>@if (documents().length) { @for (document of documents(); track document.document_id) { <article><strong>{{ document.original_filename }}</strong><span>{{ document.system_document_type }} · {{ document.file_size_bytes / 1024 | number:'1.0-0' }} KB</span></article> } } @else { <p>No supporting documents have been uploaded yet.</p> }</section>
            </div>
          }
        </section>
      }
    </main>
  `
})
export class SarDetailComponent implements OnInit {
  private readonly api = inject(SarApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly textSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  readonly tabs = ['Intake Overview', 'Inherent Risk', 'Checklist', 'Assessment Report'];
  readonly activeTab = signal('Intake Overview');
  readonly details = signal<AssessmentDetails | null>(null);
  readonly intake = signal<IntakeOverview | null>(null);
  readonly inherentRisk = signal<InherentRiskResponse | null>(null);
  readonly editingQuestionId = signal<string | null>(null);
  readonly savingQuestionId = signal<string | null>(null);
  readonly questionUpdateError = signal('');
  readonly questionUpdateSuccess = signal<string | null>(null);
  readonly questionDrafts = signal<Record<string, IntakeQuestionDraft>>({});
  readonly editMode = signal(false);
  readonly calculatingRisk = signal(false);
  readonly sarIdCopied = signal(false);
  readonly reportPreview = signal<ReportPreview | null>(null);
  readonly loadingReportPreview = signal(false);
  readonly reportPreviewError = signal('');
  readonly downloadingPdf = signal(false);
  readonly downloadingDocx = signal(false);
  readonly showChecklistNotice = signal(false);
  readonly checklist = signal<DocumentChecklist | null>(null);
  readonly documents = signal<AssessmentDocument[]>([]);
  readonly loadingChecklist = signal(false);
  readonly uploadingDocument = signal(false);
  readonly checklistError = signal('');
  readonly checklistSuccess = signal('');
  readonly missingChecklistItems = computed(() => (this.checklist()?.items || []).filter(item => this.isChecklistItemMissing(item)));
  readonly canOpenReport = computed(() => this.documents().length > 0 && this.missingChecklistItems().length === 0);
  readonly assessmentId = signal(''); readonly loadingDetails = signal(false); readonly loadingIntake = signal(false); readonly loadingInherentRisk = signal(false); readonly error = signal(''); readonly intakeError = signal(''); readonly inherentRiskError = signal('');
  readonly displaySections = computed<IntakeOverviewSection[]>(() => { const overview = this.intake(); if (!overview) return []; const order = ['general', 'solution', 'hosting_data', 'operations', 'security_access', 'findings']; const sections = overview.sections.filter((section: IntakeOverviewSection) => section.questions.length > 0).slice().sort((first: IntakeOverviewSection, second: IntakeOverviewSection) => (order.indexOf(first.code) === -1 ? order.length : order.indexOf(first.code)) - (order.indexOf(second.code) === -1 ? order.length : order.indexOf(second.code))); if (overview.triage?.length) sections.push({ code: 'triage', title: 'SAR Triage', questions: overview.triage }); return sections; });
  ngOnInit(): void { this.assessmentId.set(this.route.snapshot.paramMap.get('id') || ''); this.loadDetails(); this.loadIntakeOverview(); this.loadInherentRisk(); this.loadChecklist(); }
  selectTab(tab: string): void { if (tab === 'Assessment Report' && !this.canOpenReport()) { this.activeTab.set('Checklist'); this.checklistError.set('Upload and resolve all required checklist documents before opening the assessment report.'); return; } this.activeTab.set(tab); if (tab === 'Assessment Report' && !this.reportPreview()) this.loadReportPreview(); if (tab === 'Checklist') this.loadChecklist(); }
  toggleEditMode(): void { this.editMode.update(value => !value); }
  copySarId(): void {
    const sarId = this.details()?.sarReference;
    if (!sarId || !navigator.clipboard) return;
    navigator.clipboard.writeText(sarId).then(() => {
      this.sarIdCopied.set(true);
      window.setTimeout(() => this.sarIdCopied.set(false), 1600);
    });
  }
  loadDetails(): void { const id = this.assessmentId(); if (!id) { this.error.set('No assessment identifier was supplied in the page address.'); return; } this.loadingDetails.set(true); this.error.set(''); this.api.getAssessmentDetails(id).pipe(finalize(() => this.loadingDetails.set(false))).subscribe({ next: (details: AssessmentDetails) => this.details.set(details), error: () => this.error.set('Check that the assessment exists and that the backend is running on http://127.0.0.1:8000.') }); }
  loadIntakeOverview(): void { const id = this.assessmentId(); if (!id) return; this.loadingIntake.set(true); this.intakeError.set(''); this.api.getIntakeOverview(id).pipe(finalize(() => this.loadingIntake.set(false))).subscribe({ next: (overview: IntakeOverview) => this.intake.set(overview), error: () => this.intakeError.set('Submitted intake responses could not be loaded.') }); }
  loadInherentRisk(): void { const id = this.assessmentId(); if (!id) return; this.loadingInherentRisk.set(true); this.inherentRiskError.set(''); this.api.getInherentRisk(id).pipe(finalize(() => this.loadingInherentRisk.set(false))).subscribe({ next: (risk: InherentRiskResponse) => this.inherentRisk.set(risk), error: () => this.inherentRiskError.set('Inherent risk analysis could not be loaded.') }); }
  loadReportPreview(): void { const id = this.assessmentId(); if (!id) return; this.loadingReportPreview.set(true); this.reportPreviewError.set(''); this.api.getReportPreview(id).pipe(finalize(() => this.loadingReportPreview.set(false))).subscribe({ next: report => this.reportPreview.set(report), error: () => this.reportPreviewError.set('The report preview could not be loaded.') }); }
  loadChecklist(): void { const id = this.assessmentId(); if (!id) return; this.loadingChecklist.set(true); this.checklistError.set(''); this.api.getDocumentChecklist(id).pipe(finalize(() => this.loadingChecklist.set(false))).subscribe({ next: checklist => this.checklist.set(checklist), error: () => this.checklistError.set('The document checklist could not be loaded.') }); this.api.getAssessmentDocuments(id).subscribe({ next: response => this.documents.set(response.documents || []), error: () => this.checklistError.set('Uploaded documents could not be loaded.') }); }
  uploadChecklistDocument(event: Event): void { const file = (event.target as HTMLInputElement).files?.[0]; if (!file) return; const id = this.assessmentId(); if (!id) return; this.uploadingDocument.set(true); this.checklistError.set(''); this.checklistSuccess.set(''); this.api.uploadAssessmentDocument(id, file).pipe(finalize(() => this.uploadingDocument.set(false))).subscribe({ next: () => { this.checklistSuccess.set(`${file.name} was uploaded.`); this.loadChecklist(); }, error: () => this.checklistError.set('The document could not be uploaded. Please review the API response and try again.') }); }
  isChecklistItemMissing(item: { effectiveVerdict: string; detectedFileStatus: string; detectedDocumentId: string | null }): boolean { return !item.detectedDocumentId || /missing|required|not.?available/i.test(`${item.effectiveVerdict} ${item.detectedFileStatus}`); }
  downloadDocx(reportId: string | undefined): void {
    if (!reportId) return;
    this.downloadingDocx.set(true);
    this.reportPreviewError.set('');
    this.api.downloadDocxReport(reportId).pipe(finalize(() => this.downloadingDocx.set(false))).subscribe({
      next: file => this.saveReportFile(file, 'initial-sar-report.docx'),
      error: error => this.showReportDownloadError(error, 'docx')
    });
  }
  downloadPdf(reportId: string | undefined): void {
    if (!reportId) return;
    this.downloadingPdf.set(true);
    this.reportPreviewError.set('');
    this.api.downloadPdfReport(reportId).pipe(finalize(() => this.downloadingPdf.set(false))).subscribe({
      next: file => this.saveReportFile(file, 'initial-sar-report.pdf'),
      error: error => this.showReportDownloadError(error, 'pdf')
    });
  }
  private saveReportFile(file: Blob, filename: string): void { const url = URL.createObjectURL(file); const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 0); }
  private showReportDownloadError(error: unknown, format: 'pdf' | 'docx'): void { this.downloadingPdf.set(false); this.downloadingDocx.set(false); this.readApiError(error, format).then(message => this.reportPreviewError.set(message)); }
  private async readApiError(error: unknown, format: 'pdf' | 'docx'): Promise<string> {
    const fallback = `The ${format.toUpperCase()} report could not be downloaded.`;
    if (!(error instanceof HttpErrorResponse)) return fallback;
    const payload = error.error;
    try {
      const body = payload instanceof Blob ? JSON.parse(await payload.text()) : payload;
      if (typeof body === 'string') return body;
      if (body?.detail) return typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
      if (body?.message) return String(body.message);
      if (body?.error) return String(body.error);
    } catch { /* Use the HTTP status fallback below. */ }
    return error.statusText || `The report download failed (HTTP ${error.status || 'unknown'}).`;
  }
  answerFor(question: IntakeOverviewQuestion): string { const option = question.options?.find((item: IntakeOverviewQuestionOption) => item.optionId === question.selectedOptionId)?.optionLabel; return question.answerValue || question.answer || option || ''; }
  draftFor(question: IntakeOverviewQuestion): IntakeQuestionDraft { return this.questionDrafts()[question.questionId] || { selectedOptionId: question.selectedOptionId, answerValue: question.answerValue || question.answer || '' }; }
  startEdit(question: IntakeOverviewQuestion): void { this.questionUpdateError.set(''); this.questionUpdateSuccess.set(null); this.questionDrafts.update(drafts => ({ ...drafts, [question.questionId]: { selectedOptionId: question.selectedOptionId, answerValue: question.answerValue || question.answer || '' } })); this.editingQuestionId.set(question.questionId); }
  cancelEdit(): void { this.editingQuestionId.set(null); this.questionUpdateError.set(''); }
  setDraftOption(questionId: string, selectedOptionId: string | null): void { this.questionDrafts.update(drafts => ({ ...drafts, [questionId]: { ...drafts[questionId], selectedOptionId } })); }
  setDraftAnswer(questionId: string, answerValue: string): void { this.questionDrafts.update(drafts => ({ ...drafts, [questionId]: { ...drafts[questionId], answerValue } })); }
  saveOption(question: IntakeOverviewQuestion, selectedOptionId: string | null): void {
    this.setDraftOption(question.questionId, selectedOptionId);
    this.saveAnswer(question);
  }
  queueTextSave(question: IntakeOverviewQuestion, answerValue: string): void {
    this.setDraftAnswer(question.questionId, answerValue);
    const existing = this.textSaveTimers.get(question.questionId);
    if (existing) window.clearTimeout(existing);
    this.textSaveTimers.set(question.questionId, window.setTimeout(() => {
      this.textSaveTimers.delete(question.questionId);
      this.saveAnswer(question);
    }, 700));
  }
  calculateInherentRisk(): void {
    const assessmentId = this.assessmentId();
    if (!assessmentId) return;
    this.calculatingRisk.set(true);
    this.api.calculateInherentRisk(assessmentId).pipe(finalize(() => this.calculatingRisk.set(false))).subscribe({
      next: () => {
        this.activeTab.set('Inherent Risk');
        this.loadInherentRisk();
        this.loadDetails();
      },
      error: () => this.inherentRiskError.set('Inherent risk calculation could not be requested. Please try again.')
    });
  }
  saveAnswer(question: IntakeOverviewQuestion): void {
    const assessmentId = this.assessmentId(); const workflowVersion = this.details()?.workflow?.workflowVersion; const draft = this.draftFor(question);
    if (!assessmentId || workflowVersion === null || workflowVersion === undefined) { this.questionUpdateError.set('The assessment workflow version is unavailable. Refresh the page and try again.'); return; }
    this.savingQuestionId.set(question.questionId); this.questionUpdateError.set('');
    this.api.updateQuestionResponse(assessmentId, question.questionId, { selectedOptionId: question.options?.length ? draft.selectedOptionId : null, answerValue: question.options?.length ? null : (draft.answerValue.trim() || null), reason: 'Updated from Intake Overview', expectedWorkflowVersion: workflowVersion }).pipe(finalize(() => this.savingQuestionId.set(null))).subscribe({
      next: (response: IntakeQuestionUpdateResponse) => { this.applyUpdatedAnswer(response); this.editingQuestionId.set(null); this.questionUpdateSuccess.set(question.questionId); this.loadDetails(); },
      error: () => this.questionUpdateError.set('The answer could not be saved. Refresh the page and try again.')
    });
  }
  private applyUpdatedAnswer(response: IntakeQuestionUpdateResponse): void {
    this.intake.update(overview => {
      if (!overview) return overview;
      const updateQuestion = (question: IntakeOverviewQuestion): IntakeOverviewQuestion => {
        if (question.questionId !== response.questionId) return question;
        const selectedOption = question.options?.find(option => option.optionId === response.selectedOptionId);
        return { ...question, selectedOptionId: response.selectedOptionId, answerValue: response.answerValue, answer: response.answerValue || selectedOption?.optionLabel || null };
      };
      return { ...overview, sections: overview.sections.map(section => ({ ...section, questions: section.questions.map(updateQuestion) })), triage: overview.triage.map(updateQuestion) };
    });
  }
  readableStatus(value: string | null | undefined): string { return value ? value.replaceAll('_', ' ').replace(/\b\w/g, item => item.toUpperCase()) : 'Pending'; }
  statusClass(value: string | null | undefined): string { return (value || 'pending').toLowerCase().replaceAll('_', '-'); }
  riskClass(value: string | null | undefined): string { return 'risk-' + (value || 'unknown').toLowerCase().replaceAll('_', '-'); }
  vendorRiskLevel(status: string | null | undefined): string { return status === 'completed' ? 'medium' : status === 'completed_with_limitations' ? 'medium' : 'unknown'; }
  vendorRiskLabel(status: string | null | undefined): string { return status === 'completed' ? 'Medium Risk Vendor' : status === 'completed_with_limitations' ? 'Vendor Review Required' : 'Vendor Analysis Pending'; }
  vendorReputationText(status: string | null | undefined): string { return status === 'completed' ? 'Aggregated across live web search signals.' : status === 'completed_with_limitations' ? 'Analysis completed with limitations that require review.' : 'Vendor reputation analysis is not yet available.'; }
}
