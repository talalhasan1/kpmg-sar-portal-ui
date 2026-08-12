import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, finalize } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import { ActiveIntakeQuestionnaire, AssessmentResponseInput, BlankQuestion, BlankQuestionSection } from '../api/api.models';
import { InherentRiskAnnexureComponent } from '../shared/inherent-risk-annexure.component';
import { EntraAuthService } from '../auth/entra-auth.service';

@Component({
  selector: 'sar-assessment',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, InherentRiskAnnexureComponent],
  template: `
    <main class="assessment-page">
    <section class="overview-heading">
      <div>
        <p class="overview-title">Intake Overview</p>
        <p class="overview-subtitle">Complete the intake assessment and SAR triage questions below.</p>
      </div>
      <div class="overview-actions">
        @if (requiredFieldsRemaining) { <span class="intake-missing-count" role="status">{{ requiredFieldsRemaining }} required {{ requiredFieldsRemaining === 1 ? 'field' : 'fields' }} remaining</span> }
        <button type="submit" form="assessment-form" class="button primary intake-submit-button" [disabled]="loading || !questionnaire || !auth.canCreateSar()">{{ loading ? 'Saving assessment…' : 'Save draft & continue' }}</button>
      </div>
    </section>

    @if (error) { <div class="notice error-notice"><strong>Action required</strong><span>{{ error }}</span></div> }
    @if (success) { <div class="notice success-notice"><strong>Saved</strong><span>{{ success }}</span></div> }

    @if (loading && !questionnaire) {
      <section class="card loading-card">Loading intake questions…</section>
    }

    @if (questionnaire) {
      <form id="assessment-form" [formGroup]="questionnaireForm" (ngSubmit)="submitAssessment()">
        <section class="screenshot-section assessment-identifiers">
          <header class="section-bar">
            <div class="section-bar-title">
              <span class="section-eyebrow">Request details</span>
              <h2>Technology, vendor &amp; product</h2>
            </div>
          </header>
          <div class="question-grid">
            <div class="screenshot-question" [class.invalid-question]="technologyNameControl.touched && technologyNameControl.invalid">
              <div class="question-meta"><label for="technologyName">Technology name <em>*</em></label></div>
              <input id="technologyName" type="text" formControlName="technologyName" autocomplete="organization" placeholder="Enter the technology name" />
              @if (technologyNameControl.touched && technologyNameControl.hasError('required')) { <small class="field-error">Technology name is required</small> }
            </div>
            <div class="screenshot-question" [class.invalid-question]="vendorNameControl.touched && vendorNameControl.invalid">
              <div class="question-meta"><label for="vendorName">Vendor name <em>*</em></label></div>
              <input id="vendorName" type="text" formControlName="vendorName" autocomplete="organization" placeholder="Enter the vendor name" />
              @if (vendorNameControl.touched && vendorNameControl.hasError('required')) { <small class="field-error">Vendor name is required</small> }
            </div>
            <div class="screenshot-question" [class.invalid-question]="productNameControl.touched && productNameControl.invalid">
              <div class="question-meta"><label for="productName">Product name <em>*</em></label></div>
              <input id="productName" type="text" formControlName="productName" placeholder="Enter the product name" />
              @if (productNameControl.touched && productNameControl.hasError('required')) { <small class="field-error">Product name is required</small> }
            </div>
          </div>
        </section>
        @for (section of displaySections; track section.sectionCode) {
          <section class="screenshot-section" [attr.id]="section.sectionCode" [class.findings-restricted]="section.sectionCode === 'findings' && findingsRestricted()">
            <header class="section-bar">
              <div class="section-bar-title">
                <span class="section-eyebrow">Assessment section</span>
                <h2>{{ sectionTitle(section.sectionCode) }}</h2>
              </div>
              @if (section.sectionCode === 'triage') { <sar-inherent-risk-annexure triggerOnly /> }
            </header>
            @if (section.sectionCode === 'findings' && findingsRestricted()) {
              <p class="findings-restriction-notice" role="status">Findings are not applicable for a new technology. Select a production option in Solution to add findings.</p>
            }
            <div class="question-grid" [class.findings-grid]="section.sectionCode === 'findings'">
              @for (question of section.questions; track question.questionId) {
                <div class="screenshot-question" [class.invalid-question]="controlFor(question).touched && controlFor(question).invalid">
                  <div class="question-meta"><label [attr.for]="question.questionId">{{ question.label }} @if (question.required) { <em>*</em> }</label><span class="domain-badge">{{ question.riskDomain || 'General' }}</span></div>
                  @if (question.responseType === 'single_select') {
                    <select [id]="question.questionId" [formControl]="controlFor(question)"><option value="">— Select —</option>@for (option of question.options; track option.optionId) { <option [value]="option.optionId">{{ option.optionLabel }}</option> }</select>
                  } @else {
                    <textarea [id]="question.questionId" [formControl]="controlFor(question)" placeholder="Enter response..."></textarea>
                  }
                  @if (controlFor(question).touched && controlFor(question).hasError('required')) { <small class="field-error">Required</small> }
                </div>
              }
            </div>
          </section>
        }
      </form>
    }
    <sar-inherent-risk-annexure overlayOnly />
    </main>
  `
})
export class AssessmentComponent implements OnDestroy, OnInit {
  private readonly api = inject(SarApiService);
  readonly auth = inject(EntraAuthService);
  private readonly router = inject(Router);
  questionnaire: ActiveIntakeQuestionnaire | null = null;
  questionnaireForm = new FormGroup<Record<string, FormControl<string>>>({});
  loading = false; error = ''; success = '';
  private findingsAvailabilitySubscription: Subscription | null = null;

  ngOnInit(): void {
    this.loading = true;
    this.api.getActiveIntakeQuestionnaire().pipe(finalize(() => this.loading = false)).subscribe({
      next: q => {
        this.questionnaire = q;
        const controls: Record<string, FormControl<string>> = {
          technologyName: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
          vendorName: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
          productName: new FormControl('', { nonNullable: true, validators: [Validators.required] })
        };
        for (const question of this.allQuestions) {
          controls[question.questionId] = new FormControl('', { nonNullable: true, validators: question.required ? Validators.required : [] });
        }
        this.questionnaireForm = new FormGroup(controls);
        this.watchFindingsAvailability();
      },
      error: () => this.error = 'The active questionnaire could not be loaded. Check that the backend is running on http://127.0.0.1:8000.'
    });
  }
  ngOnDestroy(): void { this.findingsAvailabilitySubscription?.unsubscribe(); }

  get displaySections(): BlankQuestionSection[] {
    if (!this.questionnaire) return [];
    const sections = this.questionnaire.sections.map(section => ({ sectionCode: section.sectionCode, questions: section.questions.slice().sort((a, b) => (a.questionOrder ?? 99999) - (b.questionOrder ?? 99999)) })).filter(section => section.questions.length).sort((a, b) => (a.questions[0].questionOrder ?? 99999) - (b.questions[0].questionOrder ?? 99999));
    const findings = sections.find(s => s.sectionCode === 'findings');
    const withoutFindings = sections.filter(s => s.sectionCode !== 'findings');
    if (findings) withoutFindings.push(findings);
    if (this.questionnaire.triage.length) withoutFindings.push({ sectionCode: 'triage', questions: this.questionnaire.triage });
    return withoutFindings;
  }
  get allQuestions(): BlankQuestion[] { return this.displaySections.flatMap(s => s.questions); }
  get technologyNameControl(): FormControl<string> { return this.questionnaireForm.controls['technologyName']; }
  get vendorNameControl(): FormControl<string> { return this.questionnaireForm.controls['vendorName']; }
  get productNameControl(): FormControl<string> { return this.questionnaireForm.controls['productName']; }
  get requiredFieldsRemaining(): number { return Object.values(this.questionnaireForm.controls).filter(control => control.enabled && control.hasValidator(Validators.required) && control.invalid).length; }
  controlFor(q: BlankQuestion): FormControl<string> { return this.questionnaireForm.controls[q.questionId]; }
  findingsRestricted(): boolean {
    const productionQuestion = this.productionQuestion();
    if (!productionQuestion) return false;
    const selectedOptionId = this.controlFor(productionQuestion)?.value;
    const selectedOption = productionQuestion.options.find(option => option.optionId === selectedOptionId);
    const optionValue = (selectedOption?.optionCode || selectedOption?.optionLabel || '').trim().toLowerCase();
    return /(^|[\s_-])new([\s_-]|$)/.test(optionValue);
  }
  sectionTitle(code: string | null): string { return code === 'hosting_data' ? 'Hosting & Data' : code === 'triage' ? 'SAR Triage' : this.formatName(code); }
  formatName(value: string | null): string { return value ? value.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'Assessment'; }
  saveForm(): void { this.submitAssessment(); }
  submitAssessment(): void {
    if (!this.auth.canCreateSar()) {
      this.error = 'You do not have permission to create a SAR.';
      return;
    }
    if (!this.questionnaire) return;
    const requiredRootControls = [this.technologyNameControl, this.vendorNameControl, this.productNameControl];
    if (requiredRootControls.some(control => !control.value.trim())) {
      requiredRootControls.forEach(control => control.markAsTouched());
      this.error = 'Please complete the technology, vendor, and product details before saving.';
      return;
    }
    this.loading = true; this.error = ''; this.success = '';
    const responses: AssessmentResponseInput[] = this.allQuestions.reduce<AssessmentResponseInput[]>((items, question) => {
      const rawValue = this.controlFor(question).value;
      const value = question.responseType === 'single_select' ? rawValue : rawValue.trim();
      if (!value || (question.sectionCode === 'findings' && this.findingsRestricted())) return items;
      items.push(question.responseType === 'single_select'
        ? { questionId: question.questionId, selectedOptionId: value }
        : { questionId: question.questionId, answerValue: value });
      return items;
    }, []);
    this.api.createAssessment({
      intakeQuestionnaireVersionId: this.questionnaire.intakeQuestionnaireVersionId,
      triageQuestionnaireVersionId: this.questionnaire.triageQuestionnaireVersionId,
      technologyName: this.technologyNameControl.value.trim(),
      vendorName: this.vendorNameControl.value.trim(),
      productName: this.productNameControl.value.trim(),
      responses
    }).pipe(finalize(() => this.loading = false)).subscribe({
      next: result => {
        const createdAssessmentId = result.assessmentId;
        this.router.navigate(['/sar', createdAssessmentId]);
      },
      error: () => this.error = 'Assessment submission failed. Please review the API response and try again.'
    });
  }

  private productionQuestion(): BlankQuestion | undefined {
    return this.allQuestions.find(question => question.sectionCode === 'solution'
      && /production|new/i.test(`${question.questionCode} ${question.label}`));
  }

  private watchFindingsAvailability(): void {
    this.findingsAvailabilitySubscription?.unsubscribe();
    const productionQuestion = this.productionQuestion();
    if (!productionQuestion) return;
    this.syncFindingsAvailability();
    this.findingsAvailabilitySubscription = this.controlFor(productionQuestion).valueChanges.subscribe(() => this.syncFindingsAvailability());
  }

  private syncFindingsAvailability(): void {
    const restrictFindings = this.findingsRestricted();
    for (const question of this.allQuestions.filter(item => item.sectionCode === 'findings')) {
      const control = this.controlFor(question);
      if (restrictFindings) {
        control.reset('', { emitEvent: false });
        control.disable({ emitEvent: false });
      } else {
        control.enable({ emitEvent: false });
      }
    }
  }
}
