import { Component, ChangeDetectionStrategy } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

@Component({
  selector: 'sar-assessment-entry',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <section class="page-heading assessment-entry-heading">
      <div>
        <a routerLink="/workspace" class="back">← Workspace</a>
        <p class="eyebrow">NEW SECURITY ASSESSMENT REQUEST</p>
        <h1>Create a Security Assessment Request</h1>
        <p class="muted">Start a security assessment questionnaire.</p>
      </div>
    </section>

    <section class="entry-options entry-options-direct" aria-label="Choose an assessment intake method">
      <button class="entry-card" type="button" (click)="openManualForm()">
        <span class="entry-icon">✎</span>
        <span class="entry-title">Fill in manually</span>
        <span class="entry-copy">Start a blank intake and triage questionnaire. You can review every response before saving.</span>
        <span class="entry-action">Open questionnaire <b>→</b></span>
      </button>

      <button class="entry-card" type="button" disabled aria-describedby="excel-upload-notice">
        <span class="entry-icon">▤</span>
        <span class="entry-title">Upload from Excel</span>
        <span class="entry-copy">Importing completed SAR Q/A workbooks will be available in a future release.</span>
        <span class="entry-action">Choose workbook <b>→</b></span>
      </button>
    </section>

    <section class="entry-upload-notice" id="excel-upload-notice" role="status">
      <strong>Excel upload and template download are not yet supported.</strong>
      <span>Please use the manual questionnaire for now.</span>
    </section>

    <section class="template-download entry-template-download">
      <span>A sample Security Assessment Q/A workbook will be available soon.</span>
      <button type="button" class="text-link" disabled aria-describedby="excel-upload-notice">Download template — Coming soon</button>
    </section>
  `
})
export class AssessmentEntryComponent {
  constructor(private readonly router: Router) {}

  openManualForm(): void { this.router.navigateByUrl('/assessment/new/manual'); }
}
