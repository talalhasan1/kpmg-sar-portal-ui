import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, OnInit, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, Subscription, defaultIfEmpty, filter, finalize, switchMap, take, takeUntil, tap, timer } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import { AssessmentDetails, AssessmentDocument, ChecklistOverride, ChecklistVerdict, DocumentChecklist, DocumentChecklistItem, InherentRiskResponse, IntakeOverview, IntakeOverviewQuestion, IntakeOverviewQuestionOption, IntakeOverviewSection, IntakeQuestionUpdateResponse, ReportPreview, VendorReputationCurrentStatus, VendorReputationSummaryResponse } from '../api/api.models';
import { EntraAuthService } from '../auth/entra-auth.service';

interface IntakeQuestionDraft {
  selectedOptionId: string | null;
  selectedOptionIds: string[];
  answerValue: string;
}
interface ChecklistItemDraft {
  selectedVerdict: ChecklistOverride;
  reason: string;
}

type InherentRiskPollingResult = AssessmentDetails | null;

type DetailStageState = 'done' | 'active' | 'ready' | 'blocked' | 'failed';
interface DetailStage {
  key: 'intake' | 'risk' | 'reputation' | 'evidence' | 'report';
  label: string;
  tab: string;
  state: DetailStageState;
  value: string;
  hint: string;
}

@Component({
  selector: 'sar-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, DatePipe, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.Eager,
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
              <a routerLink="/workspace" class="back-button">← Back to Workspace</a>
              <p class="eyebrow">SECURITY ASSESSMENT REQUEST</p>
              <div class="sar-id-row">
                <span class="sar-id-chip">{{ assessment.sarReference || 'SAR request' }}</span>
                <button type="button" class="sar-copy-button" (click)="copySarId()" [attr.aria-label]="'Copy ' + (assessment.sarReference || 'SAR ID')">{{ sarIdCopied() ? 'Copied' : '⧉' }}</button>
              </div>
              <h1>{{ displayProductName(assessment) }}</h1>
              <div class="sar-header-actions">
                @if (isTestAssessment(assessment)) { <span class="test-data-tag">Test data</span> }
                <span class="detail-status" [class]="'detail-status ' + statusClass(derivedStatus().key)">{{ derivedStatus().label }}</span>
                <button type="button" class="sar-primary-action" (click)="runPrimaryAction()">{{ primaryAction().label }}</button>
              </div>
              <p class="sar-detail-subtitle">{{ displayTechnologyName(assessment) }} <span>·</span> {{ assessment.vendorName || 'Vendor not specified' }}</p>
            </div>
          </section>
          <aside class="sar-details-sidebar" aria-label="SAR request details">
            <dl>
              <div><dt>Owner</dt><dd [attr.title]="assessment.owner?.username || 'Not assigned'">{{ assessment.owner?.username || 'Not assigned' }}</dd></div>
              <div><dt>Requester</dt><dd [attr.title]="assessment.requestedBy || 'Not recorded'">{{ assessment.requestedBy || 'Not recorded' }}</dd></div>
              <div><dt>Created</dt><dd>{{ assessment.createdAt ? (assessment.createdAt | date:'d MMM y, h:mm a') : 'Not recorded' }}</dd></div>
              <div><dt>Access</dt><dd>{{ showReadOnlyAccess() ? 'Read-only' : 'Can update' }}</dd></div>
            </dl>
          </aside>
          <section class="sar-overview-card">
          <div class="sar-overview-main">
            <div class="sar-progress-header"><div><p>ASSESSMENT PROGRESS</p><strong>{{ assessment.progressPercent || 0 }}% complete</strong></div><span class="detail-status" [class]="'detail-status ' + statusClass(assessment.status)">{{ readableMainStatus(assessment.status) }}</span></div>
            <div class="sar-progress-track"><span [style.width.%]="assessment.progressPercent || 0"></span></div>
            <div class="sar-owner-line"><span>Requested by <strong>{{ assessment.requestedBy || '—' }}</strong></span><span>Owner <strong>{{ assessment.owner?.username || 'Unassigned' }}</strong></span>@if (showReadOnlyAccess()) { <span class="read-only-chip"><span></span>Read-only access</span> }<span>Last updated <strong>{{ assessment.updatedAt | date:'d MMM y, h:mm a' }}</strong></span></div>
          </div>
          <div
            class="sar-overview-risk"
            [class]="'sar-overview-risk risk-' + (assessment.risk?.level || 'unknown')"
          >
            <span>INHERENT RISK</span>
            <strong>{{ displayInherentRiskLevel($safeNavigationMigration(assessment.risk?.level)) }}</strong>
          </div>
          </section>
        </section>

        <section class="sar-stat-grid" aria-label="Assessment summary">
          <article><span>Intake responses</span><strong>{{ assessment.intake?.answeredResponses || 0 }}<small>/ {{ assessment.intake?.totalResponses || 0 }}</small></strong><p>{{ readableStatus($safeNavigationMigration(assessment.intake?.status)) }}</p></article>
          <article><span>Evidence documents</span><strong>{{ assessment.documents?.totalDocuments || 0 }}</strong><p>{{ assessment.documentChecklist?.itemCount || 0 }} checklist items</p></article>
          <article><span>Vendor reputation</span><strong>{{ readableVendorReputationStatus($safeNavigationMigration(assessment.vendorReputation?.status)) }}</strong><p>Research status</p></article>
          <article><span>Assessment report</span><strong>{{ readableStatus($safeNavigationMigration(assessment.report?.status)) }}</strong><p>{{ assessment.report?.reportVersion ? 'Version ' + assessment.report!.reportVersion : 'Not generated' }}</p></article>
        </section>

        <section class="assessment-pipeline" aria-label="Assessment pipeline">
          <header><div><h2>Assessment pipeline</h2><p>{{ pipelineSummary() }}</p></div><span>{{ workflowProgress() }}% complete</span></header>
          <div class="assessment-pipeline-track" role="list">
            @for (stage of stages(); track stage.key; let last = $last) {
              <button type="button" class="pipeline-stage" [class]="'pipeline-stage is-' + stage.state" (click)="selectTab(stage.tab)" role="listitem">
                <span class="pipeline-marker" aria-hidden="true">{{ stageMarker(stage.state) }}</span>
                <span class="pipeline-copy"><strong>{{ stage.label }}</strong><b>{{ stage.value }}</b><small>{{ stage.hint }}</small></span>
              </button>
              @if (!last) { <span class="pipeline-connector" aria-hidden="true"></span> }
            }
          </div>
        </section>

        <section class="card detail-card sar-detail-card">
          <nav class="tabs detail-tabs" aria-label="Assessment detail tabs">
            @for (tab of tabs; track tab) {
              <button
                type="button"
                [class.active]="activeTab() === tab"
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
                  <p class="section-kicker">{{ isIntakeDraft() ? 'DRAFT INTAKE' : 'SUBMITTED RESPONSES' }}</p>
                  <div class="intake-heading-row"><h2>Intake overview</h2><span class="read-only-chip"><span></span>{{ isIntakeDraft() ? (canEditIntakeDraft() ? 'Editable draft' : 'Draft · read-only') : 'Read-only responses' }}</span></div>
                  <p class="muted">{{ isIntakeDraft() ? 'Complete the saved draft before calculating inherent risk.' : 'Review the submitted business, hosting, and security context for this request.' }}</p>
                </div>
                <div class="intake-mode-actions">
                  <button type="button" class="calculate-risk-button" [class.is-calculating]="calculatingRisk()" (click)="calculateInherentRisk()" [disabled]="!canCalculateInherentRisk()">{{ calculatingRisk() ? 'Calculating…' : 'Calculate inherent risk' }}</button>
                </div>
              </div>

              @if (loadingIntake()) {
                <div class="detail-inline-loading">
                  <span class="detail-loader"></span>
                  {{ isIntakeDraft() ? 'Loading draft responses…' : 'Loading submitted responses…' }}
                </div>
              }

              @if (intakeError()) {
                <div class="detail-inline-error">
                  {{ intakeError() }}
                  <button type="button" (click)="loadIntakeOverview()">Try again</button>
                </div>
              }
              @if (intake()) {
                <nav class="intake-section-index" aria-label="Intake sections">
                  @for (section of displaySections(); track section.code) {
                    <a [href]="'#' + section.code"><span>{{ section.title }}</span><small>{{ answeredQuestions(section.questions) }}/{{ visibleQuestions(section.questions).length }}</small></a>
                  }
                </nav>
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
                          {{ answeredQuestions(section.questions) }} of {{ visibleQuestions(section.questions).length }} answered
                          @if (requiredMissingQuestions(section.questions)) { <b>{{ requiredMissingQuestions(section.questions) }} required missing</b> }
                        </span>
                      </header>

                      <div class="intake-answer-grid">
                        @for (question of visibleQuestions(section.questions); track question.questionId) {
                          <article class="intake-answer-card" [class.is-editing]="canEditIntakeDraft()" [class.is-narrative]="isNarrativeQuestion(question)" [class.is-conditional]="!!question.triggerOptionId">
                            <div class="intake-answer-question">
                              <p>{{ question.label }}</p>
                              @if (conditionalHint(question)) { <small class="intake-conditional-hint">{{ conditionalHint(question) }}</small> }
                              <div>
                                @if (hasSpecificDomain(question)) { <span class="detail-domain-badge">
                                  {{ question.riskDomain || 'General' }}
                                </span> }
                                @if (question.required) {
                                  <span class="detail-required-badge">Required</span>
                                }
                              </div>
                            </div>
                            @if (canEditIntakeDraft()) {
                              <div class="intake-answer-editor">
                                @if (question.responseType === 'multi_select') {
                                  <label>Choose all that apply</label>
                                  <div class="intake-multi-select">
                                    @for (option of question.options; track option.optionId) {
                                      <label><input type="checkbox" [checked]="selectedOptionIdsFor(question).includes(option.optionId)" (change)="saveMultiSelectOption(question, option.optionId, $any($event.target).checked)"> <span>{{ option.optionLabel }}</span></label>
                                    }
                                  </div>
                                } @else if (question.options?.length) {
                                  <label [for]="'answer-' + question.questionId">Select an answer</label>
                                  <select [id]="'answer-' + question.questionId" (change)="saveOption(question, $any($event.target).value || null)">
                                    <option value="" [selected]="!selectedOptionIdFor(question)">Select an answer</option>
                                    @for (option of question.options; track option.optionId) {
                                      <option [value]="option.optionId" [selected]="option.optionId === selectedOptionIdFor(question)">{{ option.optionLabel }}</option>
                                    }
                                  </select>
                                } @else {
                                  <label [for]="'answer-' + question.questionId">Your answer</label>
                                  <textarea [id]="'answer-' + question.questionId" rows="4" [value]="draftFor(question).answerValue" (input)="queueTextSave(question, $any($event.target).value)"></textarea>
                                }
                                @if (questionUpdateError()?.questionId === question.questionId) {
                                  <p class="intake-save-error" role="alert">{{ questionUpdateError()?.message }}</p>
                                }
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
              @if (loadingInherentRisk() || (calculatingRisk() && !inherentRisk())) {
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
                      <a [routerLink]="['/sar', assessmentId(), 'ai-analysis']" [state]="{ returnUrl: currentUrl() }">AI Analysis Breakdown — Review &amp; Adjust Risk →</a>
                    </div>
                    <div class="inherent-risk-result">
                      <span class="risk-level-pill" [class]="'risk-level-pill ' + riskClass(riskAnalysis.inherentRisk.level)">
                        {{ displayInherentRiskLevel(riskAnalysis.inherentRisk.level) }}
                      </span>
                      <strong>{{ displayInherentRiskLevel(riskAnalysis.inherentRisk.level, riskAnalysis.inherentRisk.label) }}</strong>
                      @if (riskAnalysis.inherentRisk.highRiskQuestionCount > 0) {
                        <span class="risk-alert-pill">◉ {{ riskAnalysis.inherentRisk.highRiskQuestionCount }} questions carry a high risk rating</span>
                      }
                    </div>
                    <p class="inherent-supporting-text">{{ riskAnalysis.inherentRisk.sourceText || 'Derived from SAR triage questions.' }}</p>
                  </div>

                  @if (vendorReputationApplicable() === true) {
                  <div class="inherent-summary-section vendor-reputation-summary">
                    <div class="inherent-summary-title">
                      <p>VENDOR REPUTATION</p>
                      <a [routerLink]="['/sar', assessmentId(), 'vendor-reputation']" [state]="{ returnUrl: currentUrl() }">Vendor Reputation Breakdown — Review &amp; Add Sources →</a>
                    </div>
                      @if (loadingVendorReputationSummary() && !vendorReputationSummary()) {
                        <div class="inherent-risk-result"><strong>Vendor Reputation Assessment Pending</strong></div>
                        <p class="inherent-supporting-text" id="vendor-reputation">Vendor reputation analysis is being prepared.</p>
                      } @else if (vendorReputationSummary()?.overallAssessment; as overallAssessment) {
                      <div class="inherent-risk-result">
                        <span class="risk-level-pill" [class]="'risk-level-pill ' + riskClass(overallAssessment.riskBand)">
                          {{ readableStatus(overallAssessment.riskBand) }}
                        </span>
                        <strong>{{ readableStatus(overallAssessment.riskBand) }} Risk Vendor</strong>
                      </div>
                      @if (vendorReputationSummary()?.certifications; as certifications) {
                        <div class="vendor-summary-certifications">
                          @if (certifications.soc2TypeIi; as soc2) {
                            <strong [class]="'certification-status certification-status-wide ' + certificationStatusClass(soc2.effectiveStatus)">SOC 2 Type II &middot; {{ soc2.effectiveStatus }}</strong>
                          }
                          @if (certifications.iso27001; as iso27001) {
                            <strong [class]="'certification-status certification-status-wide ' + certificationStatusClass(iso27001.effectiveStatus)">ISO 27001 &middot; {{ iso27001.effectiveStatus }}</strong>
                          }
                        </div>
                      }
                    } @else if (vendorReputationCurrent()?.status === 'failed') {
                      <div class="inherent-risk-result"><strong>Vendor Reputation Unavailable</strong></div>
                      <p class="inherent-supporting-text" id="vendor-reputation">{{ vendorReputationCurrent()?.error_summary || 'Vendor reputation analysis is unavailable.' }}</p>
                    } @else if (vendorReputationCurrent()?.status === 'running' || vendorReputationCurrent()?.status === 'queued') {
                      <div class="inherent-risk-result"><strong>Vendor Reputation In Progress</strong></div>
                      <p class="inherent-supporting-text" id="vendor-reputation">Vendor reputation analysis is still in progress.</p>
                    } @else {
                      <div class="inherent-risk-result"><strong>Vendor Reputation Assessment Pending</strong></div>
                      <p class="inherent-supporting-text" id="vendor-reputation">A vendor reputation assessment is not available yet.</p>
                    }
                    @if (vendorReputationSummaryError()) {
                      <span class="vendor-limitation-pill">{{ vendorReputationSummaryError() }}</span>
                    }
                  </div>
                  } @else if (vendorReputationApplicable() === null && !loadingIntake()) {
                    <div class="inherent-summary-section vendor-reputation-summary">
                      <div class="inherent-summary-title"><p>VENDOR REPUTATION</p></div>
                      <div class="inherent-risk-result"><strong>Vendor reputation applicability could not be determined.</strong></div>
                    </div>
                  }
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
              @if (!loadingReportPreview() && !reportPreviewError() && !reportPreview()) {
                <section class="detail-empty-state"><h2>Report not ready</h2><p>{{ reportAvailabilityMessage() }}</p><button type="button" class="button secondary" (click)="selectTab('Checklist')">Review evidence</button></section>
              }
              @if (reportPreview(); as report) {
                <header class="report-preview-header">
                  <div><h2>Inherent Risk Report</h2></div>
                  <div class="report-preview-actions">
                    <button type="button" class="report-checklist-button" (click)="showChecklistNotice.set(true)">☑ Checklist <b>{{ report.documentChecklist.missingRequiredCount }} missing</b></button>
                    <button type="button" class="report-download-button" [disabled]="downloadingReport() || !canDownloadReport()" (click)="downloadReport($safeNavigationMigration(assessment.report?.reportId))">{{ downloadingReport() ? 'Preparing Report…' : '⇩ Download Report' }}</button>
                  </div>
                </header>
                @if (showChecklistNotice()) { <div class="report-checklist-notice">The preview currently identifies {{ report.documentChecklist.missingRequiredCount }} required missing document{{ report.documentChecklist.missingRequiredCount === 1 ? '' : 's' }}.</div> }
                <article class="report-document">
                  <header class="report-document-title"><p>KPMG CANADA</p><h1>Inherent Risk Report</h1><div class="report-document-meta"><span>Assessment ID <b>{{ report.assessmentId }}</b></span><span>Generated <b>{{ report.generatedAt | date:'d MMM y, h:mm a' }}</b></span><span>Questionnaire <b>v{{ report.assessment.questionnaireVersion || '—' }}</b></span></div></header>
                  <section class="report-section report-risk-section"><h2>Inherent Risk Assessment</h2><div class="report-risk-overview"><p>OVERALL INHERENT RISK</p><strong [class]="'report-risk-level ' + riskClass(report.riskAssessment.inherentRiskLevel)">{{ readableStatus(report.riskAssessment.inherentRiskLevel) }}</strong><span>{{ report.riskAssessment.topRiskDrivers.length }} primary risk drivers identified</span><div class="report-risk-drivers">@for (driver of report.riskAssessment.topRiskDrivers; track driver.domain) { <span [class]="'risk-' + driver.level">{{ driver.domain }}</span> }</div></div><p>{{ report.riskAssessment.executiveSummary || 'Executive summary is not available.' }}</p></section>
                  @if (report.vendorReputation?.summary) { <section class="report-section"><h2>Vendor Reputation</h2><p class="report-vendor-reputation-summary">{{ report.vendorReputation!.summary }}</p></section> }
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
              <div class="checklist-intro"><div><p class="section-kicker">DOCUMENT READINESS</p><h2>Assessment checklist</h2><p class="muted">Upload missing supporting documents before the assessment report can be opened.</p></div></div>
              @if (checklistError()) { <div class="detail-inline-error">{{ checklistError() }} <button type="button" (click)="loadChecklist()">Try again</button></div> }
              @if (checklistNotice()) { <div class="detail-inline-loading">{{ checklistNotice() }}</div> }
              @if (checklistSuccess()) { <div class="checklist-success">{{ checklistSuccess() }}</div> }
              @if (loadingChecklist()) { <div class="detail-inline-loading"><span class="detail-loader"></span> Loading document checklist…</div> }
              @if (checklist(); as currentChecklist) {
                <section class="checklist-table-wrap" aria-label="Document checklist review">
                  <table class="checklist-table">
                    <colgroup><col class="checklist-col-document" /><col class="checklist-col-verdict" /><col class="checklist-col-file" /><col class="checklist-col-override" /><col class="checklist-col-upload" /></colgroup>
                    <thead><tr><th>Document</th><th>Verdict</th><th>Detected file</th><th>HITL override</th><th>Upload</th></tr></thead>
                    <tbody>
                      @for (item of currentChecklist.items; track item.itemId) {
                        <tr [class.is-missing]="isChecklistItemMissing(item)">
                          <td class="checklist-document"><strong>{{ item.documentType }}</strong></td>
                          <td><span class="checklist-verdict" [class]="'checklist-verdict verdict-' + checklistVerdictClass(item.baseVerdict)">{{ readableStatus(item.baseVerdict) }}</span></td>
                          <td class="checklist-detected-file">
                            @if (matchingDocument(item); as document) {
                              <span class="detected-file-line"><span class="detected-file-icon" aria-hidden="true">✓</span><span class="detected-file-name" [title]="document.original_filename">{{ document.original_filename }}</span></span>
                              @if (canEditChecklist()) { <button type="button" class="checklist-delete-button" [disabled]="deletingDocumentId() === document.document_id" (click)="deleteChecklistDocument(document)">{{ deletingDocumentId() === document.document_id ? 'Deleting…' : 'Delete' }}</button> }
                            } @else { <em>Missing</em> }
                          </td>
                          <td class="checklist-override-cell">
                            <select [attr.aria-label]="'Override verdict for ' + item.documentType" [value]="checklistDraftFor(item).selectedVerdict" [disabled]="!canEditChecklist() || savingChecklistItemId() === item.itemId || submittingChecklistReview()" (change)="setChecklistVerdict(item.itemId, $any($event.target).value)">
                              @for (verdict of checklistVerdicts; track verdict) { <option [value]="verdict">{{ verdict }}</option> }
                            </select>
                            @if (shouldShowChecklistReason(item)) {
                              <input [attr.aria-label]="'Reason for overriding ' + item.documentType" type="text" [disabled]="!canEditChecklist() || savingChecklistItemId() === item.itemId || submittingChecklistReview()" [value]="checklistDraftFor(item).reason" placeholder="Reason (required)" (input)="setChecklistReason(item.itemId, $any($event.target).value)" />
                            }
                            @if (canSaveChecklistItem(item)) { <button type="button" class="checklist-save-button" (click)="saveChecklistItemReview(item)">{{ savingChecklistItemId() === item.itemId ? 'Saving…' : 'Save' }}</button> }
                            @if (checklistItemError() === item.itemId && checklistError()) { <p class="intake-save-error" role="alert">{{ checklistError() }}</p> }
                          </td>
                          <td class="checklist-upload-cell">
                            @if (supportsChecklistUpload(item)) {
                              <label class="checklist-upload-button" [class.is-uploading]="uploadingChecklistItemId() === item.itemId" [class.is-disabled]="!canEditChecklist() || uploadingDocument()">
                                <input type="file" (change)="uploadChecklistDocument(item, $event)" [disabled]="!canEditChecklist() || uploadingDocument()" />
                                <span class="checklist-upload-icon" aria-hidden="true">⇧</span><span class="checklist-upload-label">{{ uploadingChecklistItemId() === item.itemId ? 'Uploading…' : matchingDocument(item) ? 'Replace' : 'Upload' }}</span>
                              </label>
                            } @else { <span class="checklist-upload-na">—</span> }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </section>
                <div class="assessment-final-actions">
                  <span>Submit the checklist review after all required documents are present and verdict changes are saved.</span>
                  <button type="button" class="button primary" [disabled]="!canSubmitChecklistReview()" (click)="submitChecklistReview()">{{ submittingChecklistReview() ? 'Submitting…' : 'Submit Checklist Review' }}</button>
                </div>
              }
              <section class="checklist-documents"><h3>Uploaded documents</h3>@if (documents().length) { @for (document of documents(); track document.document_id) { <article><strong>{{ document.original_filename }}</strong><span>{{ document.system_document_type }} · {{ document.file_size_bytes / 1024 | number:'1.0-0' }} KB</span></article> } } @else { <p>No supporting documents have been uploaded yet.</p> }</section>
            </div>
          }
        </section>
      }
    </main>
  `
})
export class SarDetailComponent implements OnDestroy, OnInit {
  private readonly api = inject(SarApiService);
  private readonly auth = inject(EntraAuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy$ = new Subject<void>();
  private readonly textSaveTimers = new Map<string, number>();
  private readonly pendingAnswerSaves = new Map<string, IntakeOverviewQuestion>();
  private savingAnswer = false;
  private vendorReputationPollingSubscription: Subscription | null = null;
  readonly tabs = ['Intake Overview', 'Inherent Risk', 'Checklist', 'Assessment Report'];
  readonly activeTab = signal('Intake Overview');
  readonly details = signal<AssessmentDetails | null>(null);
  readonly intake = signal<IntakeOverview | null>(null);
  readonly inherentRisk = signal<InherentRiskResponse | null>(null);
  readonly vendorReputationSummary = signal<VendorReputationSummaryResponse | null>(null);
  readonly vendorReputationCurrent = signal<VendorReputationCurrentStatus | null>(null);
  readonly loadingVendorReputationSummary = signal(false);
  readonly vendorReputationSummaryError = signal('');
  readonly questionUpdateError = signal<{ questionId: string; message: string } | null>(null);
  readonly questionDrafts = signal<Record<string, IntakeQuestionDraft>>({});
  readonly calculatingRisk = signal(false);
  readonly sarIdCopied = signal(false);
  readonly reportPreview = signal<ReportPreview | null>(null);
  readonly loadingReportPreview = signal(false);
  readonly reportPreviewError = signal('');
  readonly downloadingReport = signal(false);
  readonly showChecklistNotice = signal(false);
  readonly checklist = signal<DocumentChecklist | null>(null);
  readonly documents = signal<AssessmentDocument[]>([]);
  readonly loadingChecklist = signal(false);
  readonly uploadingDocument = signal(false);
  readonly uploadingChecklistItemId = signal<string | null>(null);
  readonly deletingDocumentId = signal<string | null>(null);
  readonly savingChecklistItemId = signal<string | null>(null);
  readonly submittingChecklistReview = signal(false);
  readonly checklistItemError = signal<string | null>(null);
  readonly checklistDrafts = signal<Record<string, ChecklistItemDraft>>({});
  readonly checklistVerdicts: ChecklistOverride[] = ['Not selected', 'Required', 'Recommended', 'N/A'];
  readonly checklistError = signal('');
  readonly checklistNotice = signal('');
  readonly checklistSuccess = signal('');
  readonly missingChecklistItems = computed(() => (this.checklist()?.items || []).filter(item => this.isChecklistItemMissing(item)));
  readonly hasUnsavedChecklistChanges = computed(() => (this.checklist()?.items || []).some(item => this.isChecklistItemDirty(item)));
  readonly canWriteAssessment = computed(() => {
    const details = this.details();
    return !!this.auth.userId()
      && this.auth.userId() === details?.owner?.userId
      && this.auth.canEditOwnedSar();
  });
  readonly canActOnAssessment = computed(() => {
    const details = this.details();
    return !!this.auth.userId()
      && this.auth.userId() === details?.owner?.userId
      && this.auth.canActOnOwnedSar();
  });
  readonly isIntakeDraft = computed(() => this.currentWorkflowState() === 'INTAKE_SAVED');
  readonly canEditIntakeDraft = computed(() => this.canWriteAssessment() && this.isIntakeDraft());
  readonly requiredIntakeResponsesComplete = computed(() => {
    const overview = this.intake();
    if (!overview) return false;
    return [...overview.sections.flatMap(section => section.questions), ...overview.triage]
      .filter(question => question.required && this.isQuestionApplicable(question))
      .every(question => question.responseType === 'multi_select'
        ? question.selectedOptionIds.length > 0
        : question.options?.length
        ? !!question.selectedOptionId
        : !!(question.answerValue?.trim() || question.answer?.trim()));
  });
  readonly hasUnsavedIntakeDraftChanges = computed(() => {
    const overview = this.intake();
    const persistedQuestions = new Map(
      overview
        ? [...overview.sections.flatMap(section => section.questions), ...overview.triage].map(question => [question.questionId, question])
        : []
    );
    return Object.entries(this.questionDrafts()).some(([questionId, draft]) => {
      const question = persistedQuestions.get(questionId);
      if (!question) return true;
      return question.responseType === 'multi_select'
        ? !this.sameOptionIds(draft.selectedOptionIds, question.selectedOptionIds)
        : question.options?.length
        ? draft.selectedOptionId !== question.selectedOptionId
        : draft.answerValue.trim() !== (question.answerValue || question.answer || '').trim();
    });
  });
  readonly showReadOnlyAccess = computed(() => !this.canWriteAssessment());
  readonly canCalculateInherentRisk = computed(() => this.canActOnAssessment()
    && this.isIntakeDraft()
    && this.requiredIntakeResponsesComplete()
    && !this.hasUnsavedIntakeDraftChanges()
    && !this.calculatingRisk());
  readonly canEditChecklist = computed(() => this.canActOnAssessment() && this.currentWorkflowState() === 'AWAITING_CHECKLIST_REVIEW');
  readonly isChecklistValidationQueued = computed(() => this.currentWorkflowState() === 'CHECKLIST_VALIDATION_QUEUED');
  readonly isReportGenerationInProgress = computed(() => this.currentWorkflowState() === 'REPORT_GENERATION_IN_PROGRESS');
  readonly isChecklistReadOnly = computed(() => this.currentWorkflowState() === 'COMPLETED' || this.currentWorkflowState() === 'COMPLETED_WITH_LIMITATIONS');
  readonly canOpenReportPreview = computed(() => [
    'AWAITING_CHECKLIST_REVIEW',
    'CHECKLIST_VALIDATION_QUEUED',
    'REPORT_GENERATION_IN_PROGRESS',
    'COMPLETED',
    'COMPLETED_WITH_LIMITATIONS'
  ].includes(this.currentWorkflowState() || ''));
  readonly canDownloadReport = computed(() => !!this.details()?.report?.reportId && this.details()?.report?.status === 'available');
  readonly vendorReputationApplicable = computed<boolean | null>(() => {
    const overview = this.intake();
    if (!overview) return null;
    const questions = [...overview.sections.flatMap(section => section.questions), ...overview.triage];
    const hostingQuestion = questions.find(question => question.questionCode === 'hosting_solution');
    if (!hostingQuestion?.selectedOptionId) return null;
    const selectedOption = hostingQuestion.options.find(option => option.optionId === hostingQuestion.selectedOptionId);
    if (!selectedOption) return null;
    return selectedOption.optionCode === 'saas';
  });
  readonly assessmentId = signal(''); readonly loadingDetails = signal(false); readonly loadingIntake = signal(false); readonly loadingInherentRisk = signal(false); readonly error = signal(''); readonly intakeError = signal(''); readonly inherentRiskError = signal('');
  readonly displaySections = computed<IntakeOverviewSection[]>(() => { const overview = this.intake(); if (!overview) return []; const order = ['general', 'solution', 'hosting_data', 'operations', 'security_access', 'findings']; const sections = overview.sections.filter((section: IntakeOverviewSection) => section.questions.length > 0).slice().sort((first: IntakeOverviewSection, second: IntakeOverviewSection) => (order.indexOf(first.code) === -1 ? order.length : order.indexOf(first.code)) - (order.indexOf(second.code) === -1 ? order.length : order.indexOf(second.code))); if (overview.triage?.length) sections.push({ code: 'triage', title: 'SAR Triage', questions: overview.triage }); return sections; });
  stages(): DetailStage[] {
    const details = this.details();
    const intake = details?.intake;
    const intakeDone = intake?.status?.toLowerCase() === 'completed' || (intake?.totalResponses ?? 0) > 0 && intake?.answeredResponses === intake?.totalResponses;
    const riskStatus = details?.risk?.latestRunStatus?.toLowerCase();
    const riskDone = ['completed', 'completed_with_limitations'].includes(riskStatus || '') && !!details?.risk?.latestRunId;
    const riskFailed = riskStatus === 'failed';
    const checklistState = details?.documentChecklist?.status?.toLowerCase();
    const evidenceDone = ['completed', 'complete', 'approved'].includes(checklistState || '') || !!details?.report?.reportId;
    const reportDone = !!details?.report?.reportId && ['available', 'completed', 'complete'].includes(details.report.status?.toLowerCase() || '');
    const reputationStatus = details?.vendorReputation?.status?.toLowerCase();
    const reputationDone = ['completed', 'completed_with_limitations'].includes(reputationStatus || '');
    const reputationActive = ['queued', 'running', 'in_progress'].includes(reputationStatus || '');
    return [
      { key: 'intake', label: 'Intake', tab: 'Intake Overview', state: intakeDone ? 'done' : 'active', value: `${intake?.answeredResponses ?? 0} of ${intake?.totalResponses ?? 0} answered`, hint: intakeDone ? 'Complete' : 'Complete required responses' },
      { key: 'risk', label: 'Risk triage', tab: 'Inherent Risk', state: riskFailed ? 'failed' : riskDone ? 'done' : intakeDone ? 'ready' : 'blocked', value: details?.risk?.score != null ? `${Math.round(details.risk.score)} · ${this.readableStatus(details.risk.level)}` : 'Not assessed', hint: riskFailed ? 'Run needs attention' : riskDone ? 'Assessment complete' : intakeDone ? 'Ready to run' : 'After intake' },
      { key: 'reputation', label: 'Vendor reputation', tab: 'Inherent Risk', state: reputationStatus === 'failed' ? 'failed' : reputationDone ? 'done' : reputationActive ? 'active' : 'ready', value: reputationDone ? 'Complete' : reputationActive ? 'In progress' : 'Not started', hint: reputationDone ? 'Research available' : reputationActive ? 'Research is running' : 'Can run independently' },
      { key: 'evidence', label: 'Evidence', tab: 'Checklist', state: evidenceDone ? 'done' : riskDone ? 'ready' : 'blocked', value: `${details?.documents?.totalDocuments ?? 0} files`, hint: evidenceDone ? 'Checklist complete' : riskDone ? 'Review required evidence' : 'After risk triage' },
      { key: 'report', label: 'Report', tab: 'Assessment Report', state: reportDone ? 'done' : evidenceDone ? 'ready' : 'blocked', value: reportDone ? `Version ${details?.report?.reportVersion ?? ''}`.trim() : 'Not generated', hint: reportDone ? 'Ready to view' : evidenceDone ? 'Ready to generate' : 'After evidence review' }
    ];
  }
  workflowProgress(): number { const stages = this.stages(); return Math.round(stages.filter(stage => stage.state === 'done').length / stages.length * 100); }
  pipelineSummary(): string { const active = this.stages().find(stage => stage.state === 'active' || stage.state === 'ready'); return active ? `${active.label}: ${active.hint}` : 'All workflow stages are complete.'; }
  derivedStatus(): { key: string; label: string } {
    const stage = this.stages().find(item => item.state === 'failed') || this.stages().find(item => item.state === 'active') || this.stages().find(item => item.state === 'ready');
    if (!stage) return { key: 'completed', label: 'Completed' };
    return { key: stage.state === 'failed' ? 'failed' : stage.state === 'active' ? 'processing' : 'pending', label: stage.state === 'failed' ? 'Needs attention' : stage.state === 'active' ? `${stage.label} in progress` : `Ready for ${stage.label.toLowerCase()}` };
  }
  primaryAction(): { label: string; tab: string } {
    const next = this.stages().find(stage => stage.state === 'active' || stage.state === 'ready');
    if (!next) return { label: 'View report', tab: 'Assessment Report' };
    const labels: Record<DetailStage['key'], string> = { intake: 'Continue intake', risk: 'Run risk triage', reputation: 'Review vendor reputation', evidence: 'Review evidence', report: 'View report' };
    return { label: labels[next.key], tab: next.tab };
  }
  runPrimaryAction(): void { const action = this.primaryAction(); this.selectTab(action.tab); if (action.tab === 'Inherent Risk' && action.label === 'Run risk triage' && this.canCalculateInherentRisk()) this.calculateInherentRisk(); }
  stageMarker(state: DetailStageState): string { return state === 'done' ? '✓' : state === 'active' ? '•' : state === 'ready' ? '→' : state === 'failed' ? '!' : '–'; }
  displayProductName(assessment: AssessmentDetails): string { return (assessment.productName || assessment.technologyName || 'Security assessment').replace(/\s*\(fictitious\)/ig, '').trim(); }
  displayTechnologyName(assessment: AssessmentDetails): string { return assessment.technologyName || 'Technology not specified'; }
  isTestAssessment(assessment: AssessmentDetails): boolean { return /^SYNTH-/i.test(assessment.sarReference || '') || /\(fictitious\)/i.test(assessment.productName || ''); }
  reportAvailabilityMessage(): string { const reportStage = this.stages().find(stage => stage.key === 'report'); return reportStage?.hint === 'After evidence review' ? 'The report is generated after the evidence checklist is complete.' : 'The report is not available yet. Check the pipeline for the next step.'; }
  ngOnInit(): void {
    this.assessmentId.set(this.route.snapshot.paramMap.get('id') || '');
    if (this.route.snapshot.queryParamMap.get('tab') === 'inherent-risk') this.activeTab.set('Inherent Risk');
    this.loadDetails(); this.loadIntakeOverview(); this.loadInherentRisk();
  }
  ngOnDestroy(): void {
    this.vendorReputationPollingSubscription?.unsubscribe();
    this.vendorReputationPollingSubscription = null;
    this.destroy$.next();
    this.destroy$.complete();
    this.textSaveTimers.forEach(timerId => window.clearTimeout(timerId));
    this.textSaveTimers.clear();
  }
  selectTab(tab: string): void {
    this.activeTab.set(tab);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'Inherent Risk' ? 'inherent-risk' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (tab === 'Assessment Report' && this.canOpenReportPreview() && !this.reportPreview()) this.loadReportPreview();
    if (tab === 'Checklist') {
      if (this.details()?.documentChecklist) {
        this.checklistNotice.set('');
        this.loadChecklist();
      } else {
        this.checklist.set(null);
        this.checklistError.set('');
        this.checklistNotice.set('The document checklist is not available yet.');
      }
    }
  }
  copySarId(): void {
    const sarId = this.details()?.sarReference;
    if (!sarId || !navigator.clipboard) return;
    navigator.clipboard.writeText(sarId).then(() => {
      this.sarIdCopied.set(true);
      window.setTimeout(() => this.sarIdCopied.set(false), 1600);
    });
  }
  loadDetails(): void {
    const id = this.assessmentId();
    if (!id) { this.error.set('No assessment identifier was supplied in the page address.'); return; }
    this.loadingDetails.set(true);
    this.error.set('');
    this.api.getAssessmentDetails(id).pipe(finalize(() => this.loadingDetails.set(false))).subscribe({
      next: (details: AssessmentDetails) => {
        this.details.set(details);
        if (details.documentChecklist) {
          this.checklistNotice.set('');
          this.loadChecklist();
        } else {
          this.checklist.set(null);
          this.checklistError.set('');
          this.checklistNotice.set('The document checklist is not available yet.');
        }
      },
      error: () => this.error.set('Unable to load the assessment. Refresh the page or contact support if the problem continues.')
    });
  }
  loadIntakeOverview(): void { const id = this.assessmentId(); if (!id) return; this.loadingIntake.set(true); this.intakeError.set(''); this.api.getIntakeOverview(id).pipe(finalize(() => this.loadingIntake.set(false))).subscribe({ next: (overview: IntakeOverview) => { this.intake.set(overview); this.initializeQuestionDrafts(overview); this.loadVendorReputationSummary(); }, error: () => this.intakeError.set('Submitted intake responses could not be loaded.') }); }
  loadVendorReputationSummary(): void {
    this.vendorReputationPollingSubscription?.unsubscribe();
    this.vendorReputationPollingSubscription = null;
    if (this.vendorReputationApplicable() !== true) {
      this.loadingVendorReputationSummary.set(false);
      return;
    }
    const assessmentId = this.assessmentId();
    if (!assessmentId) return;
    this.loadingVendorReputationSummary.set(true);
    this.vendorReputationSummaryError.set('');
    this.vendorReputationCurrent.set(null);
    this.vendorReputationSummary.set(null);
    this.api.getVendorReputationCurrent(assessmentId).pipe(takeUntil(this.destroy$)).subscribe({
      next: current => {
        this.vendorReputationCurrent.set(current);
        if (this.isVendorReputationPollingStatus(current.status)) {
          this.pollVendorReputationSummary(assessmentId);
          return;
        }
        if (this.isVendorReputationReadableStatus(current.status) && current.job_id) {
          this.loadVendorReputationSummaryByJob(current.job_id);
          return;
        }
        this.loadingVendorReputationSummary.set(false);
        if ((current.status === 'failed' || current.status === 'cancelled') && current.error_summary) {
          this.vendorReputationSummaryError.set(current.error_summary);
        }
      },
      error: () => {
        this.loadingVendorReputationSummary.set(false);
        this.vendorReputationSummaryError.set('Vendor reputation summary could not be loaded.');
      }
    });
  }
  private pollVendorReputationSummary(assessmentId: string): void {
    this.vendorReputationPollingSubscription = timer(2000, 2000).pipe(
      switchMap(() => this.api.getVendorReputationCurrent(assessmentId)),
      tap(current => this.vendorReputationCurrent.set(current)),
      filter(current => !this.isVendorReputationPollingStatus(current.status)),
      take(1),
      takeUntil(timer(60000)),
      takeUntil(this.destroy$),
      defaultIfEmpty(null)
    ).subscribe({
      next: current => {
        if (!current) {
          this.loadingVendorReputationSummary.set(false);
          return;
        }
        if (this.isVendorReputationReadableStatus(current.status) && current.job_id) {
          this.loadVendorReputationSummaryByJob(current.job_id);
          return;
        }
        this.loadingVendorReputationSummary.set(false);
        if ((current.status === 'failed' || current.status === 'cancelled') && current.error_summary) {
          this.vendorReputationSummaryError.set(current.error_summary);
        }
      },
      error: () => {
        this.loadingVendorReputationSummary.set(false);
        this.vendorReputationSummaryError.set('Vendor reputation summary could not be loaded.');
      },
      complete: () => this.vendorReputationPollingSubscription = null
    });
  }
  private loadVendorReputationSummaryByJob(jobId: string): void {
    this.api.getVendorReputationSummary(jobId).pipe(
      takeUntil(this.destroy$),
      finalize(() => this.loadingVendorReputationSummary.set(false))
    ).subscribe({
      next: summary => this.vendorReputationSummary.set(summary),
      error: () => this.vendorReputationSummaryError.set('Vendor reputation summary could not be loaded.')
    });
  }
  private isVendorReputationPollingStatus(status: string): boolean {
    return ['requested', 'queued', 'running', 'retry', 'review_submitted'].includes(status);
  }
  private isVendorReputationReadableStatus(status: string): boolean {
    return ['completed', 'completed_with_limitations', 'awaiting_hitl_review'].includes(status);
  }
  loadInherentRisk(): void { const id = this.assessmentId(); if (!id) return; this.loadingInherentRisk.set(true); this.inherentRiskError.set(''); this.api.getInherentRisk(id).pipe(finalize(() => this.loadingInherentRisk.set(false))).subscribe({ next: (risk: InherentRiskResponse) => { this.inherentRisk.set(risk); this.syncDetailsRisk(risk); }, error: () => this.inherentRiskError.set('Inherent risk analysis could not be loaded.') }); }
  loadReportPreview(): void { const id = this.assessmentId(); if (!id) return; this.loadingReportPreview.set(true); this.reportPreviewError.set(''); this.api.getReportPreview(id).pipe(finalize(() => this.loadingReportPreview.set(false))).subscribe({ next: report => this.reportPreview.set(report), error: () => this.reportPreviewError.set('The report preview could not be loaded.') }); }
  loadChecklist(): void {
    const id = this.assessmentId();
    if (!id) return;
    this.loadingChecklist.set(true);
    this.checklistError.set('');
    this.api.getDocumentChecklist(id).pipe(finalize(() => this.loadingChecklist.set(false))).subscribe({
      next: checklist => this.checklist.set(checklist),
      error: () => this.checklistError.set('The document checklist could not be loaded.')
    });
    this.loadDocuments();
  }
  private loadDocuments(): void {
    const id = this.assessmentId();
    if (!id) return;
    this.api.getAssessmentDocuments(id).subscribe({
      next: response => this.documents.set(response.documents || []),
      error: () => this.checklistError.set('Uploaded documents could not be loaded.')
    });
  }
  uploadChecklistDocument(item: DocumentChecklistItem, event: Event): void {
    if (!this.canActOnAssessment()) return;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const id = this.assessmentId();
    if (!id || !this.canEditChecklist()) return;
    this.uploadingDocument.set(true);
    this.uploadingChecklistItemId.set(item.itemId);
    this.checklistError.set('');
    this.checklistSuccess.set('');
    this.api.uploadAssessmentDocument(id, file, item.documentType).pipe(finalize(() => {
      this.uploadingDocument.set(false);
      this.uploadingChecklistItemId.set(null);
      input.value = '';
    })).subscribe({
      next: () => {
        this.checklistSuccess.set(`${file.name} was uploaded.`);
        this.loadDocuments();
        this.loadChecklist();
      },
      error: () => this.checklistError.set('The document could not be uploaded. Please review the API response and try again.')
    });
  }
  deleteChecklistDocument(document: AssessmentDocument): void {
    if (!this.canActOnAssessment()) return;
    const assessmentId = this.assessmentId();
    if (!assessmentId || !this.canEditChecklist() || !window.confirm(`Delete ${document.original_filename}?`)) return;
    this.deletingDocumentId.set(document.document_id);
    this.checklistError.set('');
    this.checklistSuccess.set('');
    this.api.deleteAssessmentDocument(assessmentId, document.document_id).pipe(
      finalize(() => this.deletingDocumentId.set(null))
    ).subscribe({
      next: () => {
        this.checklistSuccess.set(`${document.original_filename} was deleted. You can upload a replacement document now.`);
        this.loadDocuments();
        this.loadChecklist();
      },
      error: () => this.checklistError.set('The document could not be deleted. Please try again.')
    });
  }
  isChecklistItemMissing(item: DocumentChecklistItem): boolean { return item.effectiveVerdict === 'Required' && !this.matchingDocument(item); }
  matchingDocument(item: DocumentChecklistItem): AssessmentDocument | undefined { return this.documents().find(document => document.system_document_type === item.documentType); }
  supportsChecklistUpload(_item: DocumentChecklistItem): boolean { return true; }
  checklistVerdictClass(verdict: string): string { return verdict.toLowerCase().replace(/[^a-z0-9]+/g, '-'); }
  shouldShowChecklistReason(item: DocumentChecklistItem): boolean { const draft = this.checklistDraftFor(item); return (draft.selectedVerdict !== 'Not selected' && draft.selectedVerdict !== item.baseVerdict) || !!draft.reason; }
  downloadReport(reportId: string | undefined): void {
    if (!reportId || !this.canDownloadReport()) return;
    this.downloadingReport.set(true);
    this.reportPreviewError.set('');
    this.api.getReportMetadata(reportId).pipe(
      switchMap(metadata => this.api.downloadReport(reportId).pipe(
        tap(file => this.saveReportFile(file, metadata.originalFilename))
      )),
      finalize(() => this.downloadingReport.set(false))
    ).subscribe({
      next: () => {},
      error: error => this.showReportDownloadError(error)
    });
  }
  private saveReportFile(file: Blob, filename: string): void { const url = URL.createObjectURL(file); const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 0); }
  private showReportDownloadError(error: unknown): void { this.downloadingReport.set(false); this.readApiError(error).then(message => this.reportPreviewError.set(message)); }
  private async readApiError(error: unknown): Promise<string> {
    const fallback = 'The report could not be downloaded.';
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
  answerFor(question: IntakeOverviewQuestion): string {
    if (question.responseType === 'multi_select') return question.options.filter(option => question.selectedOptionIds.includes(option.optionId)).map(option => option.optionLabel).join(', ');
    const option = question.options?.find((item: IntakeOverviewQuestionOption) => item.optionId === question.selectedOptionId)?.optionLabel;
    return question.answerValue || question.answer || option || '';
  }
  answeredQuestions(questions: IntakeOverviewQuestion[]): number { return this.visibleQuestions(questions).filter(question => this.questionHasAnswer(question)).length; }
  requiredMissingQuestions(questions: IntakeOverviewQuestion[]): number { return this.visibleQuestions(questions).filter(question => question.required && !this.questionHasAnswer(question)).length; }
  isNarrativeQuestion(question: IntakeOverviewQuestion): boolean { return !question.options?.length && question.responseType !== 'multi_select'; }
  hasSpecificDomain(question: IntakeOverviewQuestion): boolean { return !!question.riskDomain && question.riskDomain.toLowerCase() !== 'general'; }
  conditionalHint(question: IntakeOverviewQuestion): string | null {
    if (!question.triggerOptionId) return null;
    const allQuestions = this.intake() ? [...this.intake()!.sections.flatMap(section => section.questions), ...this.intake()!.triage] : [];
    const parent = allQuestions.find(item => item.questionId === question.parentQuestionId) || allQuestions.find(item => item.options.some(option => option.optionId === question.triggerOptionId));
    const option = parent?.options.find(item => item.optionId === question.triggerOptionId);
    return parent && option ? `Shown because: ${parent.label} — ${option.optionLabel}` : 'Shown because of a previous response';
  }
  private questionHasAnswer(question: IntakeOverviewQuestion): boolean {
    const draft = this.draftFor(question);
    if (question.responseType === 'multi_select') return draft.selectedOptionIds.length > 0;
    if (question.options?.length) return !!draft.selectedOptionId;
    return !!draft.answerValue.trim();
  }
  draftFor(question: IntakeOverviewQuestion): IntakeQuestionDraft {
    const draft = this.questionDrafts()[question.questionId];
    const selectedOptionId = draft?.selectedOptionId && question.options.some(option => option.optionId === draft.selectedOptionId)
      ? draft.selectedOptionId
      : question.selectedOptionId;
    const selectedOptionIds = (draft?.selectedOptionIds ?? question.selectedOptionIds ?? []).filter(optionId => question.options.some(option => option.optionId === optionId));
    return { selectedOptionId, selectedOptionIds, answerValue: draft?.answerValue ?? question.answerValue ?? question.answer ?? '' };
  }
  currentUrl(): string { return this.router.url; }
  selectedOptionIdFor(question: IntakeOverviewQuestion): string | null {
    return this.draftFor(question).selectedOptionId;
  }
  selectedOptionIdsFor(question: IntakeOverviewQuestion): string[] { return this.draftFor(question).selectedOptionIds; }
  setDraftOption(questionId: string, selectedOptionId: string | null): void { this.questionDrafts.update(drafts => ({ ...drafts, [questionId]: { selectedOptionId, selectedOptionIds: drafts[questionId]?.selectedOptionIds || [], answerValue: drafts[questionId]?.answerValue || '' } })); }
  setDraftMultiOptions(questionId: string, selectedOptionIds: string[]): void { this.questionDrafts.update(drafts => ({ ...drafts, [questionId]: { selectedOptionId: drafts[questionId]?.selectedOptionId ?? null, selectedOptionIds, answerValue: drafts[questionId]?.answerValue || '' } })); }
  setDraftAnswer(questionId: string, answerValue: string): void { this.questionDrafts.update(drafts => ({ ...drafts, [questionId]: { selectedOptionId: drafts[questionId]?.selectedOptionId ?? null, selectedOptionIds: drafts[questionId]?.selectedOptionIds || [], answerValue } })); }
  private initializeQuestionDrafts(overview: IntakeOverview): void {
    const drafts: Record<string, IntakeQuestionDraft> = {};
    for (const question of [...overview.sections.flatMap(section => section.questions), ...overview.triage]) {
      drafts[question.questionId] = {
        selectedOptionId: question.selectedOptionId,
        selectedOptionIds: question.selectedOptionIds || [],
        answerValue: question.answerValue || question.answer || ''
      };
    }
    this.questionDrafts.set(drafts);
  }
  saveOption(question: IntakeOverviewQuestion, selectedOptionId: string | null): void {
    if (!this.canEditIntakeDraft()) return;
    this.setDraftOption(question.questionId, selectedOptionId);
    this.saveAnswer(question);
  }
  saveMultiSelectOption(question: IntakeOverviewQuestion, optionId: string, selected: boolean): void {
    if (!this.canEditIntakeDraft()) return;
    const current = this.selectedOptionIdsFor(question);
    this.setDraftMultiOptions(question.questionId, selected ? [...current, optionId] : current.filter(id => id !== optionId));
    this.saveAnswer(question);
  }
  queueTextSave(question: IntakeOverviewQuestion, answerValue: string): void {
    if (!this.canEditIntakeDraft()) return;
    this.setDraftAnswer(question.questionId, answerValue);
    const existing = this.textSaveTimers.get(question.questionId);
    if (existing) window.clearTimeout(existing);
    this.textSaveTimers.set(question.questionId, window.setTimeout(() => {
      this.textSaveTimers.delete(question.questionId);
      this.saveAnswer(question);
    }, 700));
  }
  calculateInherentRisk(): void {
    if (!this.canActOnAssessment()) return;
    const assessmentId = this.assessmentId();
    if (!assessmentId || !this.canCalculateInherentRisk()) return;
    const previousRiskRunId = this.details()?.risk?.latestRunId ?? null;
    this.activeTab.set('Inherent Risk');
    this.calculatingRisk.set(true);
    this.inherentRiskError.set('');
    this.api.calculateInherentRisk(assessmentId).pipe(
      switchMap(() => this.pollForInherentRiskCompletion(assessmentId, previousRiskRunId))
    ).subscribe({
      next: result => this.handleInherentRiskPollingResult(assessmentId, previousRiskRunId, result),
      error: () => { this.calculatingRisk.set(false); this.inherentRiskError.set('Inherent risk calculation could not be requested. Please try again.'); }
    });
  }
  checklistDraftFor(item: DocumentChecklistItem): ChecklistItemDraft {
    return this.checklistDrafts()[item.itemId] || {
      selectedVerdict: (item.reviewerVerdict || 'Not selected') as ChecklistOverride,
      reason: item.reviewerReason || ''
    };
  }
  setChecklistVerdict(itemId: string, selectedVerdict: string): void {
    this.checklistDrafts.update(drafts => ({
      ...drafts,
      [itemId]: { ...(drafts[itemId] || { selectedVerdict: 'Not selected' as ChecklistOverride, reason: '' }), selectedVerdict: selectedVerdict as ChecklistOverride }
    }));
  }
  setChecklistReason(itemId: string, reason: string): void {
    this.checklistDrafts.update(drafts => ({
      ...drafts,
      [itemId]: { ...(drafts[itemId] || { selectedVerdict: 'Not selected' as ChecklistOverride, reason: '' }), reason }
    }));
  }
  isChecklistItemDirty(item: DocumentChecklistItem): boolean {
    const draft = this.checklistDraftFor(item);
    const desiredReviewerVerdict = draft.selectedVerdict === 'Not selected' || draft.selectedVerdict === item.baseVerdict
      ? null
      : draft.selectedVerdict;
    const desiredReason = desiredReviewerVerdict ? draft.reason.trim() : null;
    return desiredReviewerVerdict !== item.reviewerVerdict || desiredReason !== (item.reviewerReason || null);
  }
  canSaveChecklistItem(item: DocumentChecklistItem): boolean {
    if (!this.canEditChecklist() || this.savingChecklistItemId() === item.itemId || this.submittingChecklistReview()) return false;
    if (!this.isChecklistItemDirty(item)) return false;
    const draft = this.checklistDraftFor(item);
    return draft.selectedVerdict === 'Not selected' || draft.selectedVerdict === item.baseVerdict || !!draft.reason.trim();
  }
  saveChecklistItemReview(item: DocumentChecklistItem): void {
    if (!this.canActOnAssessment()) return;
    if (!this.canSaveChecklistItem(item)) return;
    const assessmentId = this.assessmentId();
    if (!assessmentId) return;
    const draft = this.checklistDraftFor(item);
    const selectedVerdict = draft.selectedVerdict;
    const isBaseVerdict = selectedVerdict === 'Not selected' || selectedVerdict === item.baseVerdict;
    const reviewerVerdict: ChecklistVerdict | null = isBaseVerdict ? null : selectedVerdict;
    this.savingChecklistItemId.set(item.itemId);
    this.checklistItemError.set(null);
    this.checklistError.set('');
    this.checklistSuccess.set('');
    this.api.createDocumentChecklistItemReview(assessmentId, item.itemId, isBaseVerdict
      ? { reviewer_verdict: null, reason: null }
      : { reviewer_verdict: reviewerVerdict, reason: draft.reason.trim() }
    ).pipe(finalize(() => this.savingChecklistItemId.set(null))).subscribe({
      next: updatedItem => {
        this.replaceChecklistItem(updatedItem);
        this.checklistDrafts.update(drafts => {
          const next = { ...drafts };
          delete next[item.itemId];
          return next;
        });
        this.checklistSuccess.set(`Checklist verdict for ${item.documentType} was saved.`);
      },
      error: () => {
        this.checklistItemError.set(item.itemId);
        this.checklistError.set('The checklist verdict could not be saved. Review the selection and try again.');
      }
    });
  }
  canSubmitChecklistReview(): boolean {
    const checklist = this.checklist();
    return !!checklist
      && this.canEditChecklist()
      && !this.submittingChecklistReview()
      && !this.hasUnsavedChecklistChanges()
      && this.missingChecklistItems().length === 0;
  }
  submitChecklistReview(): void {
    if (!this.canActOnAssessment()) return;
    const assessmentId = this.assessmentId();
    const checklist = this.checklist();
    if (!assessmentId || !checklist) return;
    if (!this.canEditChecklist()) { this.checklistError.set('Checklist review can only be submitted while awaiting checklist review.'); return; }
    if (this.hasUnsavedChecklistChanges()) { this.checklistError.set('Save checklist verdict changes before submitting the checklist review.'); return; }
    if (this.missingChecklistItems().length) { this.checklistError.set('Upload every required checklist document before submitting the checklist review.'); return; }

    const submittedWorkflowVersion = checklist.workflowVersion;
    this.submittingChecklistReview.set(true);
    this.checklistItemError.set(null);
    this.checklistError.set('');
    this.checklistSuccess.set('');
    this.reportPreview.set(null);
    this.reportPreviewError.set('');

    this.api.submitDocumentChecklistReview(assessmentId, {
      checklistRunId: checklist.runId,
      expectedWorkflowVersion: checklist.workflowVersion
    }).pipe(
      switchMap(() => this.pollChecklistSubmission(submittedWorkflowVersion)),
      finalize(() => this.submittingChecklistReview.set(false))
    ).subscribe({
      next: outcome => this.handleChecklistSubmissionOutcome(outcome, submittedWorkflowVersion),
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.loadDetails();
          this.checklistError.set('This assessment changed before the checklist could be submitted. The latest checklist has been reloaded. Review it and submit again.');
          return;
        }
        this.checklistError.set('The checklist review could not be submitted. Refresh the page and try again.');
      }
    });
  }
  saveAnswer(question: IntakeOverviewQuestion): void {
    if (!this.canEditIntakeDraft()) return;
    this.questionUpdateError.set(null);
    this.pendingAnswerSaves.set(question.questionId, question);
    this.drainAnswerSaveQueue();
  }
  private drainAnswerSaveQueue(): void {
    if (this.savingAnswer || !this.pendingAnswerSaves.size) return;
    const [questionId, question] = this.pendingAnswerSaves.entries().next().value as [string, IntakeOverviewQuestion];
    const assessmentId = this.assessmentId(); const workflowVersion = this.details()?.workflow?.workflowVersion; const draft = this.draftFor(question);
    if (!assessmentId || workflowVersion === null || workflowVersion === undefined) {
      this.questionUpdateError.set({
        questionId: question.questionId,
        message: 'The assessment workflow version is unavailable. Refresh the page and try again.'
      });
      this.pendingAnswerSaves.delete(questionId);
      return;
    }
    const payload = question.responseType === 'multi_select'
      ? { selectedOptionIds: draft.selectedOptionIds, expectedWorkflowVersion: workflowVersion }
      : question.options?.length
      ? { selectedOptionId: draft.selectedOptionId, expectedWorkflowVersion: workflowVersion }
      : { answerValue: draft.answerValue.trim() || null, expectedWorkflowVersion: workflowVersion };
    this.savingAnswer = true;
    this.api.updateQuestionResponse(assessmentId, question.questionId, payload).subscribe({
      next: (response: IntakeQuestionUpdateResponse) => {
        this.pendingAnswerSaves.delete(questionId);
        this.applyUpdatedAnswer(response);
        this.clearInactiveQuestionDrafts();
        for (const deletedQuestionId of response.deletedInactiveResponseQuestionIds) this.pendingAnswerSaves.delete(deletedQuestionId);
        for (const pendingQuestion of this.pendingAnswerSaves.values()) {
          if (!this.isQuestionApplicable(pendingQuestion)) this.pendingAnswerSaves.delete(pendingQuestion.questionId);
        }
        this.details.update(details => details?.workflow ? { ...details, workflow: { ...details.workflow, workflowVersion: response.workflowVersion } } : details);
        this.loadDetails();
        if (response.deletedInactiveResponseQuestionIds.length) this.loadIntakeOverview();
        this.savingAnswer = false;
        this.drainAnswerSaveQueue();
      },
      error: (error: unknown) => {
        this.savingAnswer = false;
        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.textSaveTimers.forEach(timerId => window.clearTimeout(timerId));
          this.textSaveTimers.clear();
          this.pendingAnswerSaves.clear();
          this.questionDrafts.set({});
          this.loadDetails();
          this.loadIntakeOverview();
          this.questionUpdateError.set({
            questionId: question.questionId,
            message: 'This assessment changed while you were editing it. The latest responses have been reloaded. Review the current value and try again.'
          });
          return;
        }
        this.pendingAnswerSaves.delete(questionId);
        this.questionUpdateError.set({
          questionId: question.questionId,
          message: 'The answer could not be saved. Refresh the page and try again.'
        });
        this.drainAnswerSaveQueue();
      }
    });
  }
  private applyUpdatedAnswer(response: IntakeQuestionUpdateResponse): void {
    this.intake.update(overview => {
      if (!overview) return overview;
      const updateQuestion = (question: IntakeOverviewQuestion): IntakeOverviewQuestion => {
        if (question.questionId !== response.questionId) return question;
        const selectedOption = question.options?.find(option => option.optionId === response.selectedOptionId);
        const selectedOptions = question.options.filter(option => response.selectedOptionIds.includes(option.optionId)).map(option => option.optionLabel);
        return { ...question, selectedOptionId: response.selectedOptionId, selectedOptionIds: response.selectedOptionIds, answerValue: response.answerValue, answer: response.answerValue || selectedOptions.join(', ') || selectedOption?.optionLabel || null };
      };
      return { ...overview, sections: overview.sections.map(section => ({ ...section, questions: section.questions.map(updateQuestion) })), triage: overview.triage.map(updateQuestion) };
    });
    this.questionDrafts.update(drafts => {
      const draft = drafts[response.questionId];
      const matchesPersisted = !draft || (draft.selectedOptionId === response.selectedOptionId
        && this.sameOptionIds(draft.selectedOptionIds, response.selectedOptionIds)
        && (draft.answerValue || '').trim() === (response.answerValue || '').trim());
      if (!matchesPersisted) return drafts;
      const next = { ...drafts };
      delete next[response.questionId];
      for (const deletedQuestionId of response.deletedInactiveResponseQuestionIds) delete next[deletedQuestionId];
      return next;
    });
  }
  visibleQuestions(questions: IntakeOverviewQuestion[]): IntakeOverviewQuestion[] { return this.orderQuestions(questions).filter(question => this.isQuestionApplicable(question)); }
  private isQuestionApplicable(question: IntakeOverviewQuestion): boolean {
    if (!question.triggerOptionId) return true;
    const overview = this.intake();
    const allQuestions = overview ? [...overview.sections.flatMap(section => section.questions), ...overview.triage] : [];
    const parent = allQuestions.find(item => item.questionId === question.parentQuestionId)
      || allQuestions.find(item => item.options.some(option => option.optionId === question.triggerOptionId));
    if (!parent || !this.isQuestionApplicable(parent)) return false;
    const draft = this.draftFor(parent);
    return parent.responseType === 'multi_select'
      ? draft.selectedOptionIds.includes(question.triggerOptionId)
      : draft.selectedOptionId === question.triggerOptionId;
  }
  private orderQuestions(questions: IntakeOverviewQuestion[]): IntakeOverviewQuestion[] {
    const sorted = questions.slice().sort((a, b) => a.questionCode.localeCompare(b.questionCode));
    const questionIdsInSection = new Set(sorted.map(question => question.questionId));
    // Keep cross-section children in their configured section rather than dropping them while
    // ordering a section whose parent question is elsewhere.
    const childIds = new Set(sorted.filter(question => question.parentQuestionId && questionIdsInSection.has(question.parentQuestionId)).map(question => question.questionId));
    const ordered: IntakeOverviewQuestion[] = [];
    const append = (question: IntakeOverviewQuestion) => { ordered.push(question); sorted.filter(child => child.parentQuestionId === question.questionId).forEach(append); };
    sorted.filter(question => !childIds.has(question.questionId)).forEach(append);
    return ordered;
  }
  private clearInactiveQuestionDrafts(): void {
    const overview = this.intake();
    if (!overview) return;
    this.questionDrafts.update(drafts => {
      const next = { ...drafts };
      for (const question of [...overview.sections.flatMap(section => section.questions), ...overview.triage]) {
        if (!this.isQuestionApplicable(question)) delete next[question.questionId];
      }
      return next;
    });
  }
  private sameOptionIds(first: string[], second: string[]): boolean { return first.length === second.length && first.every(id => second.includes(id)); }
  private replaceChecklistItem(updatedItem: DocumentChecklistItem): void {
    this.checklist.update(current => current ? {
      ...current,
      items: current.items.map(item => item.itemId === updatedItem.itemId ? updatedItem : item)
    } : current);
  }
  private syncDetailsRisk(risk: InherentRiskResponse): void {
    this.details.update(details => details ? {
      ...details,
      risk: {
        latestRunId: risk.analysisRunId || details.risk?.latestRunId || null,
        latestRunStatus: risk.status || details.risk?.latestRunStatus || null,
        riskRunId: details.risk?.riskRunId || risk.analysisRunId || null,
        level: risk.inherentRisk.level,
        score: details.risk?.score ?? null,
        highRiskQuestionCount: risk.inherentRisk.highRiskQuestionCount,
        executiveSummary: risk.executiveSummary.text,
        errorSummary: details.risk?.errorSummary || null,
        startedAt: details.risk?.startedAt || null,
        completedAt: details.risk?.completedAt || null,
        calculatedAt: details.risk?.calculatedAt || null
      }
    } : details);
  }
  private currentWorkflowState(): string | null {
    return this.details()?.workflow?.currentState || this.checklist()?.workflowState || null;
  }
  private pollForInherentRiskCompletion(assessmentId: string, previousRiskRunId: string | null) {
    return timer(2000, 2000).pipe(
      switchMap(() => this.api.getAssessmentDetails(assessmentId)),
      filter(details => this.isCompletedInherentRiskRun(details, previousRiskRunId)
        || details.risk?.latestRunStatus === 'failed'
        || details.workflow?.currentState === 'FAILED'),
      take(1),
      takeUntil(timer(60000)),
      defaultIfEmpty(null as InherentRiskPollingResult)
    );
  }
  private isCompletedInherentRiskRun(details: AssessmentDetails, previousRiskRunId: string | null): boolean {
    const latestRunId = details.risk?.latestRunId;
    const latestRunStatus = details.risk?.latestRunStatus;
    return !!latestRunId
      && latestRunId !== previousRiskRunId
      && (latestRunStatus === 'completed' || latestRunStatus === 'completed_with_limitations');
  }
  private handleInherentRiskPollingResult(assessmentId: string, previousRiskRunId: string | null, result: InherentRiskPollingResult): void {
    if (!result) {
      this.calculatingRisk.set(false);
      this.api.getAssessmentDetails(assessmentId).subscribe({ next: details => this.details.set(details) });
      this.inherentRiskError.set('Inherent risk calculation was accepted and is still processing.');
      return;
    }

    this.details.set(result);

    if (result.workflow?.currentState === 'FAILED') {
      this.calculatingRisk.set(false);
      this.inherentRiskError.set(result.workflow.errorSummary || 'The assessment workflow failed while calculating inherent risk.');
      return;
    }

    if (result.risk?.latestRunStatus === 'failed') {
      this.calculatingRisk.set(false);
      this.inherentRiskError.set('Inherent risk calculation failed.');
      return;
    }

    if (this.isCompletedInherentRiskRun(result, previousRiskRunId)) {
      this.loadInherentRisk();
      this.calculatingRisk.set(false);
      return;
    }

    this.calculatingRisk.set(false);
    this.inherentRiskError.set('Inherent risk calculation was accepted and is still processing.');
  }
  private pollChecklistSubmission(submittedWorkflowVersion: number) {
    const assessmentId = this.assessmentId();
    return timer(0, 2000).pipe(
      switchMap(() => this.api.getAssessmentDetails(assessmentId)),
      tap(details => {
        this.details.set(details);
        if (details.workflow?.currentState === 'CHECKLIST_VALIDATION_QUEUED') {
          this.checklistSuccess.set('Checklist validation is in progress.');
        } else if (details.workflow?.currentState === 'REPORT_GENERATION_IN_PROGRESS') {
          this.checklistSuccess.set('Checklist accepted. Report generation is in progress.');
        }
      }),
      takeUntil(timer(60000)),
      takeUntil(this.destroy$),
      filter(details => {
        const state = details.workflow?.currentState;
        const version = details.workflow?.workflowVersion;
        const reportAvailable = !!details.report?.reportId && details.report.status === 'available';
        return ((state === 'COMPLETED' || state === 'COMPLETED_WITH_LIMITATIONS') && reportAvailable)
          || state === 'FAILED'
          || state === 'CANCELLED'
          || (state === 'AWAITING_CHECKLIST_REVIEW' && version !== null && version !== undefined && version > submittedWorkflowVersion);
      }),
      take(1),
      defaultIfEmpty(null)
    );
  }
  private handleChecklistSubmissionOutcome(details: AssessmentDetails | null, submittedWorkflowVersion: number): void {
    if (!details) {
      this.checklistSuccess.set('Checklist review was accepted and is still processing.');
      return;
    }
    const state = details.workflow?.currentState;
    if (state === 'COMPLETED' || state === 'COMPLETED_WITH_LIMITATIONS') {
      this.loadChecklist();
      this.checklistSuccess.set('Checklist review completed successfully.');
      this.selectTab('Assessment Report');
      return;
    }
    if (state === 'AWAITING_CHECKLIST_REVIEW' && (details.workflow?.workflowVersion ?? submittedWorkflowVersion) > submittedWorkflowVersion) {
      this.loadChecklist();
      this.loadDocuments();
      this.checklistError.set('Checklist validation completed and further checklist action is required.');
      return;
    }
    if (state === 'FAILED') {
      this.checklistError.set(details.workflow?.errorSummary || 'Checklist validation failed.');
      return;
    }
    if (state === 'CANCELLED') {
      this.checklistError.set(details.workflow?.errorSummary || 'Checklist review processing was cancelled.');
      return;
    }
    this.checklistSuccess.set('Checklist review was accepted and is still processing.');
  }
  readableStatus(value: string | null | undefined): string { return value ? value.replaceAll('_', ' ').replace(/\b\w/g, item => item.toUpperCase()) : 'Pending'; }
  readableMainStatus(value: string | null | undefined): string {
    return value === 'COMPLETED' || value === 'COMPLETED_WITH_LIMITATIONS'
      || value === 'completed' || value === 'completed_with_limitations'
      ? 'Completed'
      : this.readableStatus(value);
  }
  certificationStatusClass(value: string | null | undefined): string {
    return `status-${(value || 'unknown').toLowerCase().replaceAll(' ', '-')}`;
  }
  readableVendorReputationStatus(value: string | null | undefined): string {
    const normalized = value?.toLowerCase();
    return normalized === 'completed' || normalized === 'completed_with_limitations'
      ? 'Completed'
      : this.readableStatus(value);
  }
  displayInherentRiskLevel(value: string | null | undefined, label?: string | null): string {
    return value === 'not_assessed' ? 'N/A' : (label || this.readableStatus(value));
  }
  statusClass(value: string | null | undefined): string { return (value || 'pending').toLowerCase().replaceAll('_', '-'); }
  riskClass(value: string | null | undefined): string { return 'risk-' + (value || 'unknown').toLowerCase().replaceAll('_', '-'); }
}


