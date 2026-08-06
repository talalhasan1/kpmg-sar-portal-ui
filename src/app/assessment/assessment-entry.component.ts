import { Component } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

@Component({
  selector: 'sar-assessment-entry',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="page-heading">
      <div>
        <a routerLink="/workspace" class="back">← Workspace</a>
        <p class="eyebrow">NEW SECURITY ASSESSMENT REQUEST</p>
        <h1>Open a Security Assessment Request</h1>
        <p class="muted">
          Choose how you want to provide the intake information and supporting
          evidence.
        </p>
      </div>

      <span class="step">Step 1 of 2</span>
    </section>

    <div class="notice intake-notice">
      <strong>Start with the information you have available</strong>
      <span>
        You can add or update responses and evidence before submitting the
        request for review.
      </span>
    </div>

    <section class="entry-options">
      <button
        class="entry-card"
        type="button"
        (click)="showQuestionnaireChoice = true"
      >
        <span class="entry-icon">✎</span>
        <span class="entry-title">Security Assessment Questionnaire</span>
        <span class="entry-copy">
          Complete the intake and triage questions manually, or upload a
          completed workbook.
        </span>
        <span class="entry-action">
          Choose how to provide Q/A <b>→</b>
        </span>
      </button>

      <button
        class="entry-card"
        type="button"
        (click)="attachmentInput.click()"
      >
        <span class="entry-icon">⌕</span>
        <span class="entry-title">Document Attachment</span>
        <span class="entry-copy">
          Upload architecture diagrams, SOC 2, ISO 27001, NIST 800-53, pen
          tests, DPIA, or other supporting documents.
        </span>
        <span class="entry-action">
          Upload documents <b>→</b>
        </span>
      </button>
    </section>

    <input
      #attachmentInput
      type="file"
      multiple
      hidden
      (change)="onFilesSelected($event)"
    />

    @if (files.length > 0) {
      <section class="card upload-summary">
        <div>
          <h2>
            {{ files.length }} document{{ files.length === 1 ? '' : 's' }}
            selected
          </h2>
          <p class="muted">Review the files below before continuing.</p>
        </div>

        <div class="file-list">
          @for (file of files; track file.name) {
            <div>
              <span>▣ {{ file.name }}</span>
              <small>{{ formatSize(file.size) }}</small>
            </div>
          }
        </div>

        <div class="form-actions">
          <button
            type="button"
            class="button secondary"
            (click)="files = []"
          >
            Clear
          </button>

          <button
            type="button"
            class="button primary"
            (click)="continueWithDocuments()"
          >
            Continue with documents →
          </button>
        </div>
      </section>
    }

    @if (showQuestionnaireChoice) {
      <div
        class="modal-backdrop"
        (click)="showQuestionnaireChoice = false"
      >
        <section
          class="choice-modal"
          role="dialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
        >
          <div class="modal-heading">
            <div>
              <h2>How would you like to provide the questionnaire?</h2>
              <p class="muted">
                Start with a blank form or import responses from an existing
                workbook.
              </p>
            </div>

            <button
              type="button"
              class="modal-close"
              aria-label="Close"
              (click)="showQuestionnaireChoice = false"
            >
              ×
            </button>
          </div>

          <div class="choice-grid">
            <button
              type="button"
              class="choice-card selected"
              (click)="openManualForm()"
            >
              <span class="choice-icon">✎</span>
              <strong>Fill Q/A form manually</strong>
              <span>
                Start with a blank form and answer the intake and triage
                questions directly.
              </span>
            </button>

            <button
              type="button"
              class="choice-card"
              (click)="openExcelUpload()"
            >
              <span class="choice-icon">▤</span>
              <strong>Upload from Excel</strong>
              <span>
                Import a completed SAR Q/A workbook. Answers remain editable
                after import.
              </span>
            </button>
          </div>

          <div class="template-download">
            <span>
              Need a starting point? Download the sample Security Assessment
              Q/A workbook.
            </span>

            <button
              type="button"
              class="text-link"
              (click)="downloadTemplate()"
            >
              Download template
            </button>
          </div>
        </section>
      </div>
    }
  `
})
export class AssessmentEntryComponent {
  showQuestionnaireChoice = false;
  files: File[] = [];

  constructor(private readonly router: Router) {}

  openManualForm(): void {
    this.router.navigateByUrl('/assessment/new/manual');
  }

  openExcelUpload(): void {
    this.showQuestionnaireChoice = false;

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx,.xls,.csv';

    input.onchange = () => {
      if (input.files?.length) {
        this.router.navigateByUrl('/assessment/new/manual');
      }
    };

    input.click();
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.files = Array.from(input.files ?? []);
  }

  continueWithDocuments(): void {
    this.router.navigateByUrl('/assessment/new/manual');
  }

  formatSize(bytes: number): string {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  downloadTemplate(): void {
    const csv = [
      'Section,Question,Response',
      'Technology,Technology name,',
      'Triage,Data classification,'
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download =
      'security-assessment-questionnaire-template.csv';
    anchor.click();

    URL.revokeObjectURL(url);
  }
}