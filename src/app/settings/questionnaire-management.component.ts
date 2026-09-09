import { CommonModule, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, catchError, finalize, forkJoin, of } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import { ManagedQuestionnaireQuestion, QuestionnaireDraftValidation, QuestionnaireQuestionInput, QuestionnaireType, QuestionnaireVersion, QuestionnaireVersionSummary } from '../api/api.models';
import { EntraAuthService } from '../auth/entra-auth.service';

@Component({
  selector: 'sar-questionnaire-management',
  standalone: true,
  imports: [CommonModule, DatePipe, FormsModule, RouterLink],
  template: `
    <main class="settings-page">
      <section class="settings-heading">
        <div><p class="eyebrow">SETTINGS</p><h1>Questionnaire management</h1><p>Manage future SAR questionnaires through controlled draft versions. Published versions remain immutable.</p></div>
        <a routerLink="/workspace" class="button secondary">Back to workspace</a>
      </section>

      @if (!auth.isAdmin()) {
        <section class="settings-access-card" role="alert"><h2>Administrator access required</h2><p>Questionnaire configuration is available only to users with the <code>sar.admin</code> role.</p></section>
      } @else {
        <section class="settings-tabs" aria-label="Questionnaire type">
          <button type="button" [class.active]="type === 'intake'" (click)="selectType('intake')">Intake questionnaire</button>
          <button type="button" [class.active]="type === 'triage'" (click)="selectType('triage')">Triage & scoring</button>
        </section>

        @if (error) { <section class="settings-notice error" role="alert"><strong>Unable to complete the action.</strong><span>{{ error }}</span></section> }
        @if (notice) { <section class="settings-notice success" role="status">{{ notice }}</section> }

        @if (loading) { <section class="settings-loading"><span></span>Loading questionnaire configuration…</section> }

        @if (!loading) {
          <section class="settings-version-grid">
            <article class="settings-version-card">
              <p class="settings-card-label">ACTIVE VERSION</p>
              @if (active) { <h2>Version {{ active.version }}</h2><p>Published {{ active.publishedAt ? (active.publishedAt | date:'d MMM y, h:mm a') : '—' }}</p><span class="settings-status active">Active · read-only</span> } @else { <p>There is no active {{ type }} questionnaire.</p> }
            </article>
            <article class="settings-version-card draft-card">
              <p class="settings-card-label">DRAFT VERSION</p>
              @if (draft) { <h2>Version {{ draft.version }}</h2><p>Revision {{ draft.lockVersion }} · based on v{{ active?.version || '—' }}</p><span class="settings-status draft">Draft · editable</span> } @else { <h2>No draft in progress</h2><p>Clone the active version to safely prepare the next release.</p><button type="button" class="button primary" (click)="createDraft()" [disabled]="acting || !active">Create new version</button> }
            </article>
          </section>

          @if (active) {
            <section class="settings-active-review">
              <details>
                <summary>Review active version {{ active.version }} configuration <span>Read-only</span></summary>
                <div class="settings-active-questions">
                  @for (question of active.questions; track question.questionId) {
                    <article><strong>{{ question.questionOrder }}. {{ question.questionText }}</strong><span>{{ question.responseType === 'single_select' ? 'Dropdown' : 'Text' }} · {{ question.isRequired ? 'Required' : 'Optional' }}@if (type === 'triage') { · Weight {{ question.questionWeight }} · {{ question.riskDomain }} }</span>@if (question.options.length) { <small>@for (option of question.options; track option.optionId) { {{ option.optionLabel }}@if (type === 'triage') { ({{ option.riskWeight }}) }{{$last ? '' : ' · '}} }</small> }</article>
                  }
                </div>
              </details>
            </section>
          }

          @if (draft) {
            <section class="settings-draft-toolbar">
              <div><strong>Editing {{ type === 'intake' ? 'Intake' : 'Triage' }} v{{ draft.version }}</strong><span>Each save creates a new draft revision. Another administrator’s change will require a reload.</span></div>
              <div><button type="button" class="button secondary" (click)="validateDraft()" [disabled]="acting">Validate draft</button><button type="button" class="button primary" (click)="publishDraft()" [disabled]="acting">Publish version</button><button type="button" class="settings-danger-button" (click)="discardDraft()" [disabled]="acting">Discard draft</button></div>
            </section>

            @if (validation) {
              <section class="settings-validation" [class.invalid]="!validation.valid"><div><strong>{{ validation.valid ? 'Draft is ready to publish' : 'Draft needs attention' }}</strong><span>{{ validation.questionCount }} questions · {{ validation.maximumPossibleScore === null ? '—' : validation.maximumPossibleScore }} maximum possible score</span></div><div>@for (item of validation.errors; track item) { <p class="validation-error">{{ item }}</p> } @for (item of validation.warnings; track item) { <p class="validation-warning">{{ item }}</p> }</div></section>
            }

            @if (type === 'triage') {
              <section class="settings-scoring-card">
                <div><p class="settings-card-label">INHERENT-RISK SCORING</p><h2>Thresholds</h2><p>LOW applies up to its maximum percentage; HIGH is implied above MEDIUM.</p></div>
                <div class="settings-thresholds"><label>LOW maximum %<input type="number" min="0" max="99.9999" step="0.0001" [(ngModel)]="lowThreshold" [ngModelOptions]="{standalone: true}"></label><label>MEDIUM maximum %<input type="number" min="0" max="99.9999" step="0.0001" [(ngModel)]="mediumThreshold" [ngModelOptions]="{standalone: true}"></label><button type="button" class="button secondary" (click)="saveThresholds()" [disabled]="acting">Save thresholds</button></div>
              </section>
            }

            <section class="settings-question-list">
              <header><div><p class="settings-card-label">DRAFT QUESTIONS</p><h2>{{ draft.questions.length }} questions</h2></div><button type="button" class="button primary" (click)="addQuestion()" [disabled]="acting">+ Add question</button></header>
              @for (question of draft.questions; track question.questionId || $index; let index = $index) {
                <article class="settings-question-card" [class.new-question]="!question.questionId">
                  <div class="settings-question-heading"><span>{{ index + 1 }}</span><div><strong>{{ question.questionId ? 'Question configuration' : 'New question' }}</strong><small>{{ question.questionCode || 'Code assigned when saved' }}</small></div><button type="button" class="settings-danger-button" (click)="deleteQuestion(question)" [disabled]="acting">Remove</button></div>
                  <div class="settings-form-grid">
                    <label class="wide">Question wording<textarea [(ngModel)]="question.questionText" [ngModelOptions]="{standalone: true}" placeholder="Enter the question shown to requesters"></textarea></label>
                    @if (type === 'intake') {
                      <label>Response type<select [(ngModel)]="question.responseType" [ngModelOptions]="{standalone: true}" [disabled]="!!question.questionId"><option value="text">Text</option><option value="single_select">Dropdown</option></select></label>
                      <label>Section<select [(ngModel)]="question.sectionCode" [ngModelOptions]="{standalone: true}">@for (section of intakeSections; track section) { <option [value]="section">{{ formatName(section) }}</option> }</select></label>
                      <label class="settings-toggle"><input type="checkbox" [(ngModel)]="question.isRequired" [ngModelOptions]="{standalone: true}"><span>Required response</span></label>
                    } @else {
                      <label>Risk domain<select [(ngModel)]="question.riskDomain" [ngModelOptions]="{standalone: true}"><option value="">Select a domain</option>@for (domain of riskDomains; track domain) { <option [value]="domain">{{ domain }}</option> }</select></label>
                      <label>Question weight<input type="number" min="1" max="5" step="1" [(ngModel)]="question.questionWeight" [ngModelOptions]="{standalone: true}"></label>
                      <label class="wide">Why it matters<textarea [(ngModel)]="question.whyItMatters" [ngModelOptions]="{standalone: true}" placeholder="Optional explanation for analysts"></textarea></label>
                    }
                    <label>Display order<input type="number" min="1" step="1" [(ngModel)]="question.questionOrder" [ngModelOptions]="{standalone: true}"></label>
                  </div>
                  @if (question.responseType === 'single_select') {
                    <div class="settings-options"><div><strong>Dropdown options</strong><small>At least two options are required to publish.</small></div>@for (option of question.options; track option.optionId || $index; let optionIndex = $index) { <div class="settings-option-row" [class.triage-options]="type === 'triage'"><input type="text" [(ngModel)]="option.optionLabel" [ngModelOptions]="{standalone: true}" placeholder="Option label"><input type="number" min="1" step="1" [(ngModel)]="option.displayOrder" [ngModelOptions]="{standalone: true}" aria-label="Display order">@if (type === 'triage') { <input type="number" min="0" max="5" step="1" [(ngModel)]="option.riskWeight" [ngModelOptions]="{standalone: true}" aria-label="Risk weight"> }<button type="button" class="settings-icon-button" (click)="removeOption(question, optionIndex)" [disabled]="acting" aria-label="Remove option">×</button></div> }<button type="button" class="settings-add-option" (click)="addOption(question)" [disabled]="acting">+ Add option</button></div>
                  }
                  <footer><button type="button" class="button secondary" (click)="saveQuestion(question)" [disabled]="acting">{{ question.questionId ? 'Save question' : 'Create question' }}</button></footer>
                </article>
              }
            </section>
          }

          <section class="settings-history"><header><p class="settings-card-label">VERSION HISTORY</p><h2>Published and retired versions</h2></header><div class="settings-history-table"><div class="settings-history-row settings-history-head"><span>Version</span><span>Status</span><span>Published</span></div>@for (version of versions; track version.questionnaireVersionId) { <div class="settings-history-row"><span>Version {{ version.version }}</span><span class="settings-status" [class.active]="version.status === 'active'" [class.draft]="version.status === 'draft'">{{ version.status }}</span><span>{{ version.publishedAt ? (version.publishedAt | date:'d MMM y, h:mm a') : 'Not published' }}</span></div> }</div></section>
        }
      }
    </main>
  `
})
export class QuestionnaireManagementComponent implements OnInit {
  private readonly api = inject(SarApiService);
  readonly auth = inject(EntraAuthService);
  readonly intakeSections = ['general', 'solution', 'hosting_data', 'operations', 'security_access', 'findings'];
  type: QuestionnaireType = 'intake';
  active: QuestionnaireVersion | null = null;
  draft: QuestionnaireVersion | null = null;
  versions: QuestionnaireVersionSummary[] = [];
  riskDomains: string[] = [];
  validation: QuestionnaireDraftValidation | null = null;
  lowThreshold = 0;
  mediumThreshold = 0;
  loading = false;
  acting = false;
  error = '';
  notice = '';

  ngOnInit(): void { if (this.auth.isAdmin()) this.load(); }
  selectType(type: QuestionnaireType): void { if (this.type === type) return; this.type = type; this.load(); }

  load(preserveFeedback = false): void {
    this.loading = true;
    if (!preserveFeedback) { this.error = ''; this.notice = ''; this.validation = null; }
    this.active = null; this.draft = null;
    forkJoin({
      active: this.api.getActiveQuestionnaire(this.type),
      versions: this.api.getQuestionnaireVersions(this.type),
      draft: this.api.getQuestionnaireDraft(this.type).pipe(catchError(error => error instanceof HttpErrorResponse && error.status === 404 ? of(null) : (() => { throw error; })())),
      domains: this.type === 'triage' ? this.api.getTriageRiskDomains() : of([])
    }).pipe(finalize(() => this.loading = false)).subscribe({
      next: result => { this.active = result.active; this.versions = result.versions; this.draft = result.draft; this.riskDomains = result.domains; this.lowThreshold = result.draft?.lowRiskThresholdPct ?? 0; this.mediumThreshold = result.draft?.mediumRiskThresholdPct ?? 0; },
      error: error => this.handleError(error, 'Questionnaire configuration could not be loaded.')
    });
  }

  createDraft(): void { this.run(() => this.api.createQuestionnaireDraft(this.type), 'Draft created. You can now edit the next questionnaire version.'); }
  discardDraft(): void { if (!this.draft || !window.confirm('Discard this draft and all of its unpublished changes?')) return; this.run(() => this.api.discardQuestionnaireDraft(this.type, this.draft!.lockVersion), 'Draft discarded.'); }
  validateDraft(): void { if (!this.draft) return; this.acting = true; this.error = ''; this.notice = ''; this.api.validateQuestionnaireDraft(this.type, this.draft.lockVersion).pipe(finalize(() => this.acting = false)).subscribe({ next: result => { this.validation = result; this.notice = result.valid ? 'Validation passed. The draft is ready to publish.' : 'Validation found items that need attention.'; }, error: error => this.handleError(error, 'Draft validation could not be completed.') }); }
  publishDraft(): void { if (!this.draft || !window.confirm('Publish this version? The current active version will be retired and this draft will become immutable.')) return; this.run(() => this.api.publishQuestionnaireDraft(this.type, this.draft!.lockVersion), `Version ${this.draft.version} was published.`); }
  saveThresholds(): void { if (!this.draft) return; this.run(() => this.api.updateTriageDraftScoring({ expectedLockVersion: this.draft!.lockVersion, lowRiskThresholdPct: Number(this.lowThreshold), mediumRiskThresholdPct: Number(this.mediumThreshold) }), 'Scoring thresholds saved.'); }

  addQuestion(): void {
    if (!this.draft) return;
    const nextOrder = Math.max(0, ...this.draft.questions.map(question => Number(question.questionOrder) || 0)) + 1;
    this.draft.questions = [...this.draft.questions, { questionId: '', questionCode: '', questionText: '', responseType: this.type === 'triage' ? 'single_select' : 'text', isRequired: this.type === 'triage', sectionCode: this.type === 'triage' ? 'triage' : 'general', questionOrder: nextOrder, riskDomain: null, questionWeight: this.type === 'triage' ? 1 : null, whyItMatters: null, isVisible: true, options: [] }];
  }
  addOption(question: ManagedQuestionnaireQuestion): void { question.options = [...question.options, { optionId: '', optionCode: '', optionLabel: '', displayOrder: question.options.length + 1, riskWeight: this.type === 'triage' ? 0 : null }]; }
  removeOption(question: ManagedQuestionnaireQuestion, index: number): void { question.options = question.options.filter((_, optionIndex) => optionIndex !== index); }
  deleteQuestion(question: ManagedQuestionnaireQuestion): void {
    if (!this.draft) return;
    if (!question.questionId) { this.draft.questions = this.draft.questions.filter(item => item !== question); return; }
    if (!window.confirm('Remove this question from the draft?')) return;
    this.run(() => this.api.deleteDraftQuestion(this.type, question.questionId, this.draft!.lockVersion), 'Question removed from draft.');
  }
  saveQuestion(question: ManagedQuestionnaireQuestion): void {
    if (!this.draft) return;
    const payload = this.questionPayload(question);
    const request = question.questionId ? this.api.updateDraftQuestion(this.type, question.questionId, payload) : this.api.createDraftQuestion(this.type, payload);
    this.run(() => request, question.questionId ? 'Question saved.' : 'Question created.');
  }
  formatName(value: string | null): string { return (value || '').replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()); }

  private questionPayload(question: ManagedQuestionnaireQuestion): QuestionnaireQuestionInput {
    const options = question.responseType === 'single_select' ? question.options.map(option => {
      const optionPayload = { ...(option.optionId ? { optionId: option.optionId } : {}), optionLabel: option.optionLabel.trim(), displayOrder: Number(option.displayOrder) };
      return this.type === 'triage' ? { ...optionPayload, riskWeight: Number(option.riskWeight) } : optionPayload;
    }) : [];
    return { expectedLockVersion: this.draft!.lockVersion, questionText: question.questionText.trim(), responseType: this.type === 'intake' ? question.responseType : undefined, isRequired: this.type === 'intake' ? question.isRequired : undefined, sectionCode: this.type === 'intake' ? question.sectionCode : undefined, questionOrder: Number(question.questionOrder), riskDomain: this.type === 'triage' ? question.riskDomain : undefined, questionWeight: this.type === 'triage' ? Number(question.questionWeight) : undefined, whyItMatters: this.type === 'triage' ? (question.whyItMatters || '').trim() || null : undefined, options };
  }
  private run(request: () => Observable<unknown>, success: string): void {
    this.acting = true; this.error = ''; this.notice = ''; this.validation = null;
    request().pipe(finalize(() => this.acting = false)).subscribe({ next: () => { this.notice = success; this.load(true); }, error: error => this.handleError(error, 'The draft could not be saved.') });
  }
  private handleError(error: unknown, fallback: string): void {
    this.error = error instanceof HttpErrorResponse && error.status === 409
      ? 'This draft was changed by another administrator. The latest version has been reloaded; reapply your change before saving.'
      : error instanceof HttpErrorResponse && error.status === 403
        ? 'You do not have permission to manage questionnaires.'
        : this.backendErrorMessage(error) || fallback;
    if (error instanceof HttpErrorResponse && error.status === 409) this.load(true);
  }
  private backendErrorMessage(error: unknown): string | null {
    if (!(error instanceof HttpErrorResponse) || !error.error || typeof error.error !== 'object') return null;
    const body = error.error as { message?: unknown; detail?: unknown };
    if (typeof body.message === 'string' && body.message.trim()) return body.message;
    if (typeof body.detail === 'string' && body.detail.trim()) return body.detail;
    if (Array.isArray(body.detail)) {
      const message = body.detail
        .map(item => item && typeof item === 'object' && 'msg' in item && typeof item.msg === 'string' ? item.msg : null)
        .find((item): item is string => !!item);
      return message || null;
    }
    return null;
  }
}
