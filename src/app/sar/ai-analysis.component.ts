import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import {
  ActiveIntakeQuestionnaire,
  AiAnalysisQuestion,
  AiAnalysisResponse,
  AssessmentDetails,
  BlankQuestion,
  BlankQuestionOption
} from '../api/api.models';
import { EntraAuthService } from '../auth/entra-auth.service';

interface AnalysisQuestion extends AiAnalysisQuestion {
  localRiskBand: 'low' | 'medium' | 'high' | 'critical' | null;
  localRiskScore: number | null;
  localOptionWeight: number | null;
  localRemarks: string;
}

@Component({
  selector: 'sar-ai-analysis',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <main class="ai-analysis-page">
      <header class="ai-analysis-header">
        <div class="ai-title-block">
          <a class="ai-back" [routerLink]="['/sar', assessmentId()]">← Back to assessment</a>
          <p class="ai-kicker">AI-ASSISTED RISK REVIEW</p>
          <h1>AI Analysis</h1>
          <p>{{ sortedQuestions().length }} evaluated questions with live re-scoring · AI Explainability</p>
        </div>
        <div class="ai-analysis-status">
          <span>Latest analysis run</span>
          <div class="ai-analysis-run" [class.completed]="analysis()?.latestAnalysisRun?.status === 'completed'">
            <i aria-hidden="true"></i>
            {{ analysis()?.latestAnalysisRun?.status === 'completed' ? 'Analysis complete' : 'Analysis pending' }}
          </div>
        </div>
      </header>

      @if (loading()) {
        <section class="ai-state"><span class="detail-loader"></span> Loading AI analysis…</section>
      }

      @if (error()) {
        <section class="ai-state is-error" role="alert">
          {{ error() }} <button type="button" (click)="loadAnalysis()">Try again</button>
        </section>
      }

      @if (analysis()) {
        <section class="ai-analysis-intro">
          <div>
            <p class="ai-section-kicker">RESPONSE-LEVEL REVIEW</p>
            <h2>SAR Triage questions ({{ sortedQuestions().length }})</h2>
            <p>Change a response from the dropdown — the risk band re-evaluates instantly and the list reorders High, Medium, then Low.</p>
          </div>
          <div class="ai-risk-counts" aria-label="Risk totals">
            <span class="high"><b>{{ riskCount('high') }}</b> High</span>
            <span class="medium"><b>{{ riskCount('medium') }}</b> Medium</span>
            <span class="low"><b>{{ riskCount('low') }}</b> Low</span>
          </div>
          <div class="ai-analysis-actions">
            <button type="button" class="ai-save-button" [disabled]="!canEdit() || saving() || !changedQuestionIds().size" (click)="saveReview()">{{ saving() ? 'Saving…' : 'Save AI review' }}</button>
            <button type="button" class="ai-rerun-button" [disabled]="!canEdit() || rerunning()" (click)="rerunAnalysis()">↻ {{ rerunning() ? 'Re-running…' : 'Re-run AI Analysis' }}</button>
          </div>
        </section>

        @if (!canEdit()) { <p class="ai-options-note">Only the SAR creator can update the AI review.</p> }
        @if (actionError()) { <p class="ai-options-note is-error">{{ actionError() }}</p> }
        @if (actionSuccess()) { <p class="ai-options-note is-success">{{ actionSuccess() }}</p> }

        @if (questionnaireError()) {
          <p class="ai-options-note">{{ questionnaireError() }} Existing values can still be reviewed.</p>
        }

        <section class="ai-analysis-table" aria-label="AI analysis breakdown">
          <div class="ai-analysis-columns" aria-hidden="true">
            <span>#</span><span>Question</span><span>Response</span><span>Risk</span><span>AI explainability</span><span>Remarks</span>
          </div>
          @for (question of sortedQuestions(); track question.questionId; let index = $index) {
            <article class="ai-analysis-row" [class.is-unscored]="!question.localRiskBand">
              <span class="ai-row-number">{{ index + 1 }}</span>
              <div class="ai-question-cell">
                <strong>{{ question.questionText }}</strong>
                <small>{{ question.domain }}</small>
              </div>
              <div class="ai-response-cell">
                @if (optionsFor(question).length) {
                  <select [disabled]="!canEdit()" [value]="question.selectedOptionId || ''" (change)="changeOption(question.questionId, $any($event.target).value || null)">
                    <option value="">Select a response</option>
                    @for (option of optionsFor(question); track option.optionId) {
                      <option [value]="option.optionId">{{ option.optionLabel }}</option>
                    }
                  </select>
                } @else {
                  <textarea rows="3" [disabled]="!canEdit()" [value]="question.answerValue || ''" placeholder="No response supplied" (input)="changeText(question.questionId, $any($event.target).value)"></textarea>
                }
                @if (!optionsFor(question).length && question.selectedOptionId) {
                  <small class="ai-option-missing">Selected response metadata is unavailable.</small>
                }
              </div>
              <div class="ai-risk-cell">
                @if (question.localRiskBand) {
                  <span class="ai-risk-badge" [class]="'ai-risk-badge risk-' + question.localRiskBand">{{ readableRisk(question.localRiskBand) }}</span>
                  @if (question.localRiskScore !== null) { <small>Score {{ question.localRiskScore }}</small> }
                } @else {
                  <span class="ai-risk-badge risk-unscored">Not scored</span>
                }
              </div>
              <div class="ai-explain-cell">
                @if (question.whyItMatters) {
                  <p><b>Why it matters:</b> {{ question.whyItMatters }}</p>
                }
                @if (question.riskSignal) {
                  <p><b>Risk signal:</b> {{ question.riskSignal }}</p>
                }
                @if (!question.whyItMatters && !question.riskSignal) { <p class="ai-muted">No explainability is available for this response.</p> }
              </div>
              <div class="ai-remarks-cell">
                <textarea rows="3" [disabled]="!canEdit()" placeholder="Reviewer remarks / rationale…" [value]="question.localRemarks" (input)="changeRemarks(question.questionId, $any($event.target).value)"></textarea>
              </div>
            </article>
          } @empty {
            <div class="ai-empty">No AI analysis questions were returned for this assessment.</div>
          }
        </section>
        <p class="ai-local-note">Changes on this page update the review view immediately. Saving revised rows needs a dedicated AI-analysis update API; the supplied endpoint is read-only.</p>
      }
    </main>
  `
})
export class AiAnalysisComponent implements OnInit {
  private readonly api = inject(SarApiService);
  private readonly auth = inject(EntraAuthService);
  private readonly route = inject(ActivatedRoute);
  readonly assessmentId = signal('');
  readonly analysis = signal<AiAnalysisResponse | null>(null);
  readonly questions = signal<AnalysisQuestion[]>([]);
  readonly questionnaire = signal<ActiveIntakeQuestionnaire | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly questionnaireError = signal('');
  readonly assessmentDetails = signal<AssessmentDetails | null>(null);
  readonly changedQuestionIds = signal<Set<string>>(new Set());
  readonly saving = signal(false);
  readonly rerunning = signal(false);
  readonly actionError = signal('');
  readonly actionSuccess = signal('');
  readonly canEdit = computed(() => { if (!this.auth.isEnabled()) return true; const user = this.auth.account()?.username?.toLowerCase(); return !!user && this.assessmentDetails()?.requestedBy?.toLowerCase() === user; });
  readonly sortedQuestions = computed(() => this.questions().slice().sort((a, b) => this.riskOrder(a.localRiskBand) - this.riskOrder(b.localRiskBand) || a.questionText.localeCompare(b.questionText)));

  ngOnInit(): void {
    this.assessmentId.set(this.route.snapshot.paramMap.get('id') || '');
    this.loadAnalysis();
    this.loadQuestionnaire();
    this.loadDetails();
  }

  loadAnalysis(): void {
    const id = this.assessmentId();
    if (!id) { this.error.set('No assessment identifier was supplied in the page address.'); return; }
    this.loading.set(true); this.error.set('');
    this.api.getAiAnalysis(id).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => {
        this.analysis.set(response);
        this.questions.set(response.questions.map(question => ({ ...question, localRiskBand: question.riskBand, localRiskScore: question.riskScore, localOptionWeight: question.optionWeight, localRemarks: question.reviewerRemarks || '' })));
      },
      error: () => this.error.set('AI analysis could not be loaded. Check that the backend is running and has an analysis run for this assessment.')
    });
  }

  private loadQuestionnaire(): void {
    this.api.getActiveIntakeQuestionnaire().subscribe({ next: value => this.questionnaire.set(value), error: () => this.questionnaireError.set('Response options could not be loaded from the active questionnaire.') });
  }
  private loadDetails(): void { const id = this.assessmentId(); if (!id) return; this.api.getAssessmentDetails(id).subscribe({ next: details => this.assessmentDetails.set(details) }); }

  optionsFor(question: AnalysisQuestion): BlankQuestionOption[] { return this.questionFor(question.questionId)?.options || []; }

  changeOption(questionId: string, optionId: string | null): void {
    const question = this.questions().find(item => item.questionId === questionId);
    if (!question) return;
    const option = this.optionsFor(question).find(item => item.optionId === optionId);
    const optionWeight = option?.optionWeight ?? option?.weight ?? this.estimatedOptionWeight(option?.optionLabel || '');
    const score = optionId ? (question.questionWeight || 1) * optionWeight : null;
    const band = score === null ? null : this.bandForScore(score);
    this.replaceQuestion(questionId, { selectedOptionId: optionId, answerValue: null, localOptionWeight: optionId ? optionWeight : null, localRiskScore: score, localRiskBand: band, riskSignal: band ? this.signalForBand(band) : null }); this.markChanged(questionId);
  }

  changeText(questionId: string, answerValue: string): void { this.replaceQuestion(questionId, { answerValue, selectedOptionId: null, localRiskBand: answerValue.trim() ? 'low' : null, localRiskScore: answerValue.trim() ? 0 : null, riskSignal: answerValue.trim() ? 'Free-text response recorded for reviewer assessment.' : null }); this.markChanged(questionId); }
  changeRemarks(questionId: string, localRemarks: string): void { this.replaceQuestion(questionId, { localRemarks }); }
  saveReview(): void { const changed = this.questions().filter(question => this.changedQuestionIds().has(question.questionId)); const version = this.assessmentDetails()?.workflow?.workflowVersion; if (version === null || version === undefined) { this.actionError.set('The assessment workflow version is unavailable. Refresh and try again.'); return; } if (changed.some(question => !question.localRemarks.trim())) { this.actionError.set('Add reviewer remarks for every changed response before saving.'); return; } this.saving.set(true); this.actionError.set(''); this.actionSuccess.set(''); forkJoin(changed.map(question => this.api.updateQuestionResponse(this.assessmentId(), question.questionId, { selectedOptionId: question.selectedOptionId, answerValue: question.answerValue, reason: question.localRemarks.trim(), expectedWorkflowVersion: version }))).pipe(finalize(() => this.saving.set(false))).subscribe({ next: () => { this.changedQuestionIds.set(new Set()); this.actionSuccess.set('AI review responses were saved.'); }, error: () => this.actionError.set('AI review changes could not be saved. Refresh the assessment and try again.') }); }
  rerunAnalysis(): void { this.rerunning.set(true); this.actionError.set(''); this.actionSuccess.set(''); this.api.calculateInherentRisk(this.assessmentId()).pipe(finalize(() => this.rerunning.set(false))).subscribe({ next: () => { this.actionSuccess.set('AI analysis is being re-run. Refreshing the latest results…'); this.loadAnalysis(); }, error: () => this.actionError.set('The AI analysis could not be re-run.') }); }
  private markChanged(questionId: string): void { this.changedQuestionIds.update(ids => new Set([...ids, questionId])); }
  riskCount(band: string): number { return this.questions().filter(question => question.localRiskBand === band).length; }
  readableRisk(value: string): string { return value.charAt(0).toUpperCase() + value.slice(1); }

  private replaceQuestion(questionId: string, change: Partial<AnalysisQuestion>): void { this.questions.update(items => items.map(item => item.questionId === questionId ? { ...item, ...change } : item)); }
  private questionFor(questionId: string): BlankQuestion | undefined { const questionnaire = this.questionnaire(); return questionnaire ? [...questionnaire.triage, ...questionnaire.sections.flatMap(section => section.questions)].find(question => question.questionId === questionId) : undefined; }
  private riskOrder(value: string | null): number { return value === 'critical' ? 0 : value === 'high' ? 1 : value === 'medium' ? 2 : value === 'low' ? 3 : 4; }
  private bandForScore(score: number): 'low' | 'medium' | 'high' { return score >= 15 ? 'high' : score >= 9 ? 'medium' : 'low'; }
  private signalForBand(band: 'low' | 'medium' | 'high'): string { return band === 'high' ? 'High response-level risk contribution; include in analyst review.' : band === 'medium' ? 'Moderate response-level risk contribution.' : 'Low response-level risk contribution.'; }
  private estimatedOptionWeight(label: string): number { const value = label.toLowerCase(); if (/yes|critical|new|external|public|restricted|high/.test(value)) return 5; if (/moderate|medium|saas|cloud|vendor|large|confidential/.test(value)) return 3; return 1; }
}
