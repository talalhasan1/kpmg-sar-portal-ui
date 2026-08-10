import { Component } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

@Component({
  selector: 'sar-assessment-entry',
  standalone: true,
  imports: [RouterLink],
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
      <strong>Excel upload is not yet supported.</strong>
      <span>Please use the manual questionnaire for now. You can still download the sample workbook below.</span>
    </section>

    <section class="template-download entry-template-download">
      <span>Need a starting point? Download the sample Security Assessment Q/A workbook.</span>
      <button type="button" class="text-link" (click)="downloadTemplate()">Download template</button>
    </section>
  `
})
export class AssessmentEntryComponent {
  constructor(private readonly router: Router) {}

  openManualForm(): void { this.router.navigateByUrl('/assessment/new/manual'); }

  downloadTemplate(): void {
    const blob = new Blob(['Section,Question,Response\nTechnology,Technology name,\nTriage,Data classification,'], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'security-assessment-questionnaire-template.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }
}
