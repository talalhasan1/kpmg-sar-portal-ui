import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, defaultIfEmpty, filter, finalize, of, switchMap, take, takeUntil, tap, timer } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import {
  AiAnalysisQuestion,
  AiAnalysisResponse,
  AssessmentDetails,
  RiskLevel
} from '../api/api.models';
import { EntraAuthService } from '../auth/entra-auth.service';

interface AnalysisQuestion extends AiAnalysisQuestion {
  localRiskBand: RiskLevel | null;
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
          <a class="ai-back" [routerLink]="['/sar', assessmentId()]">&larr; Back to assessment</a>
          <p class="ai-kicker">AI-ASSISTED RISK REVIEW</p>
          <h1>AI Analysis</h1>
          <p>{{ sortedQuestions().length }} evaluated questions with live re-scoring · AI Explainability</p>
        </div>
        <div class="ai-analysis-status">
          <span>Latest analysis run</span>
          <div class="ai-analysis-run" [class.completed]="isCompletedRunStatus(analysis()?.latestAnalysisRun?.status)">
            <i aria-hidden="true"></i>
            {{ isCompletedRunStatus(analysis()?.latestAnalysisRun?.status) ? 'Analysis complete' : 'Analysis pending' }}
          </div>
        </div>
      </header>

      @if (loading()) {
        <section class="ai-state"><span class="detail-loader"></span> Loading AI analysis...</section>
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
            <p>Change a response from the dropdown - the risk band re-evaluates instantly and the list reorders High, Medium, then Low.</p>
          </div>
          <div class="ai-risk-counts" aria-label="Risk totals">
            <span class="high"><b>{{ riskCount('high') }}</b> High</span>
            <span class="medium"><b>{{ riskCount('medium') }}</b> Medium</span>
            <span class="low"><b>{{ riskCount('low') }}</b> Low</span>
          </div>
          <div class="ai-analysis-actions">
            <button type="button" class="ai-save-button" [disabled]="!canEdit() || saving() || !changedQuestionIds().size" (click)="saveReview()">{{ saving() ? 'Saving & Recalculating...' : 'Save & Recalculate' }}</button>
          </div>
        </section>

        @if (!canEdit()) { <p class="ai-options-note">AI review editing is available only to the assessment owner during an editable workflow state.</p> }
        @if (actionError()) { <p class="ai-options-note is-error">{{ actionError() }}</p> }
        @if (actionSuccess()) { <p class="ai-options-note is-success">{{ actionSuccess() }}</p> }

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
                @if (question.options.length) {
                  <select [disabled]="!canEdit()" [value]="selectedOptionIdFor(question)" (change)="changeOption(question.questionId, $any($event.target).value || null)">
                    <option value="">Select a response</option>
                    @for (option of question.options; track option.optionId) {
                      <option [value]="option.optionId">{{ option.optionLabel }}</option>
                    }
                  </select>
                } @else {
                  <textarea rows="3" [disabled]="!canEdit()" [value]="question.answerValue || ''" placeholder="No response supplied" (input)="changeText(question.questionId, $any($event.target).value)"></textarea>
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
                <textarea rows="3" [disabled]="!canEdit()" placeholder="Reviewer remarks / rationale..." [value]="question.localRemarks" (input)="changeRemarks(question.questionId, $any($event.target).value)"></textarea>
              </div>
            </article>
          } @empty {
            <div class="ai-empty">No AI analysis questions were returned for this assessment.</div>
          }
        </section>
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
  readonly loading = signal(false);
  readonly error = signal('');
  readonly assessmentDetails = signal<AssessmentDetails | null>(null);
  readonly changedQuestionIds = signal<Set<string>>(new Set());
  readonly saving = signal(false);
  readonly actionError = signal('');
  readonly actionSuccess = signal('');
  readonly canEdit = computed(() => {
    if (!this.auth.isEnabled()) return true;
    const details = this.assessmentDetails();
    const state = details?.workflow?.currentState;
    const editableState = state === 'AWAITING_CHECKLIST_REVIEW'
      || state === 'COMPLETED'
      || state === 'COMPLETED_WITH_LIMITATIONS';
    return !this.auth.isAdmin()
      && !!this.auth.userId()
      && this.auth.userId() === details?.owner?.userId
      && editableState;
  });
  readonly sortedQuestions = computed(() => this.questions().slice().sort((a, b) => this.riskOrder(a.localRiskBand) - this.riskOrder(b.localRiskBand) || a.questionText.localeCompare(b.questionText)));

  ngOnInit(): void {
    this.assessmentId.set(this.route.snapshot.paramMap.get('id') || '');
    this.loadAnalysis();
    this.loadDetails();
  }

  loadAnalysis(): void {
    const id = this.assessmentId();
    if (!id) { this.error.set('No assessment identifier was supplied in the page address.'); return; }
    this.loading.set(true); this.error.set('');
    this.api.getAiAnalysis(id).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => this.applyAnalysis(response),
      error: () => this.error.set('AI analysis could not be loaded. Check that the backend is running and has an analysis run for this assessment.')
    });
  }

  private loadDetails(): void { const id = this.assessmentId(); if (!id) return; this.api.getAssessmentDetails(id).subscribe({ next: details => this.assessmentDetails.set(details) }); }

  changeOption(questionId: string, optionId: string | null): void {
    const question = this.questions().find(item => item.questionId === questionId);
    if (!question) return;
    const option = question.options.find(item => item.optionId === optionId);
    const optionWeight = option?.riskWeight ?? null;
    const score = question.questionWeight !== null && question.questionWeight !== undefined && optionWeight !== null
      ? question.questionWeight * optionWeight
      : null;
    this.replaceQuestion(questionId, {
      selectedOptionId: optionId,
      answerValue: null,
      localOptionWeight: optionId ? optionWeight : null,
      localRiskScore: optionId ? score : null,
      localRiskBand: optionId ? (option?.riskBand ?? null) : null,
      riskSignal: optionId ? (option?.riskSignal ?? null) : null
    });
    this.updateChangedState(questionId);
  }

  changeText(questionId: string, answerValue: string): void {
    this.replaceQuestion(questionId, { answerValue, selectedOptionId: null, localRiskBand: null, localRiskScore: null, localOptionWeight: null, riskSignal: null });
    this.updateChangedState(questionId);
  }

  changeRemarks(questionId: string, localRemarks: string): void { this.replaceQuestion(questionId, { localRemarks }); }

  saveReview(): void {
    if (!this.canEdit()) {
      this.actionError.set('AI review editing is unavailable for your account or the assessment workflow state.');
      return;
    }
    const changed = this.questions().filter(question => this.changedQuestionIds().has(question.questionId));
    if (!changed.length) {
      this.changedQuestionIds.set(new Set());
      return;
    }

    const version = this.assessmentDetails()?.workflow?.workflowVersion;
    if (version === null || version === undefined) { this.actionError.set('The assessment workflow version is unavailable. Refresh and try again.'); return; }
    if (changed.some(question => !question.localRemarks.trim())) { this.actionError.set('Add reviewer remarks for every changed response before saving.'); return; }

    const previousAnalysisRunId = this.analysis()?.latestAnalysisRun.analysisRunId ?? null;
    this.saving.set(true);
    this.actionError.set('');
    this.actionSuccess.set('');

    this.api.updateAiAnalysisResponses(this.assessmentId(), {
      expectedWorkflowVersion: version,
      responses: changed.map(question => question.options.length
        ? { questionId: question.questionId, selectedOptionId: question.selectedOptionId ?? undefined, reason: question.localRemarks.trim() }
        : { questionId: question.questionId, answerValue: question.answerValue ?? '', reason: question.localRemarks.trim() })
    }).pipe(
      tap(() => {
        this.syncAnalysisBaseline(changed);
        this.changedQuestionIds.set(new Set());
      }),
      switchMap(() => this.pollForUpdatedAnalysis(previousAnalysisRunId).pipe(catchError(() => of('poll_error' as const)))),
      finalize(() => this.saving.set(false))
    ).subscribe({
      next: result => {
        this.loadDetails();
        if (result === 'poll_error') {
          this.actionSuccess.set('AI review responses were saved. Recalculation was accepted, but the latest analysis could not be refreshed.');
          return;
        }
        if (result) {
          this.applyAnalysis(result);
          this.actionSuccess.set('AI review responses were saved and recalculation completed.');
          return;
        }
        this.actionSuccess.set('AI review responses were saved. Recalculation was accepted but is still processing.');
      },
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 409) {
          this.changedQuestionIds.set(new Set());
          this.loadDetails();
          this.loadAnalysis();
          this.actionError.set('This assessment changed while you were reviewing it. The latest analysis has been reloaded. Review your changes and try again.');
          return;
        }
        this.actionError.set('AI review changes could not be saved. Refresh the assessment and try again.');
      }
    });
  }

  riskCount(band: string): number { return this.questions().filter(question => question.localRiskBand === band).length; }
  readableRisk(value: string): string { return value.charAt(0).toUpperCase() + value.slice(1); }
  isCompletedRunStatus(status: string | null | undefined): boolean { return status === 'completed' || status === 'completed_with_limitations'; }
  selectedOptionIdFor(question: AiAnalysisQuestion): string {
    const selectedOptionId = question.selectedOptionId;
    return selectedOptionId && question.options.some(option => option.optionId === selectedOptionId) ? selectedOptionId : '';
  }

  private replaceQuestion(questionId: string, change: Partial<AnalysisQuestion>): void { this.questions.update(items => items.map(item => item.questionId === questionId ? { ...item, ...change } : item)); }
  private applyAnalysis(response: AiAnalysisResponse): void {
    this.analysis.set(response);
    this.questions.set(response.questions.map(question => ({
      ...question,
      localRiskBand: question.riskBand,
      localRiskScore: question.riskScore,
      localOptionWeight: question.optionWeight,
      localRemarks: question.reviewerRemarks || ''
    })));
  }
  private syncAnalysisBaseline(changed: AnalysisQuestion[]): void {
    const updates = new Map(changed.map(question => [question.questionId, question]));
    this.analysis.update(current => current ? {
      ...current,
      questions: current.questions.map(question => {
        const updated = updates.get(question.questionId);
        return updated ? {
          ...question,
          selectedOptionId: updated.selectedOptionId,
          answerValue: updated.answerValue,
          reviewerRemarks: updated.localRemarks.trim(),
          optionWeight: updated.localOptionWeight,
          riskBand: updated.localRiskBand,
          riskScore: updated.localRiskScore,
          riskSignal: updated.riskSignal
        } : question;
      })
    } : current);
  }
  private pollForUpdatedAnalysis(previousAnalysisRunId: string | null) {
    return timer(0, 2000).pipe(
      switchMap(() => this.api.getAiAnalysis(this.assessmentId())),
      takeUntil(timer(60000)),
      filter(response => {
        const latestRunId = response.latestAnalysisRun.analysisRunId;
        return !!latestRunId && latestRunId !== previousAnalysisRunId && this.isCompletedRunStatus(response.latestAnalysisRun.status);
      }),
      take(1),
      defaultIfEmpty(null)
    );
  }
  private updateChangedState(questionId: string): void {
    const original = this.analysis()?.questions.find(question => question.questionId === questionId);
    const current = this.questions().find(question => question.questionId === questionId);
    if (!original || !current) return;
    const hasChanged = (original.selectedOptionId ?? null) !== (current.selectedOptionId ?? null)
      || (original.answerValue ?? '') !== (current.answerValue ?? '');
    this.changedQuestionIds.update(ids => {
      const next = new Set(ids);
      if (hasChanged) next.add(questionId);
      else next.delete(questionId);
      return next;
    });
  }
  private riskOrder(value: RiskLevel | null): number { return value === 'critical' ? 0 : value === 'high' ? 1 : value === 'medium' ? 2 : value === 'low' ? 3 : 4; }
}
