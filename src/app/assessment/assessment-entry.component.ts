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
        <p class="muted">Choose whether to complete the questionnaire manually or begin with an existing Excel workbook.</p>
      </div>
    </section>

    <section class="entry-options entry-options-direct" aria-label="Choose an assessment intake method">
      <button class="entry-card" type="button" (click)="openManualForm()">
        <span class="entry-icon">✎</span>
        <span class="entry-title">Fill in manually</span>
        <span class="entry-copy">Start a blank intake and triage questionnaire. You can review every response before saving.</span>
        <span class="entry-action">Open questionnaire <b>→</b></span>
      </button>

      <button class="entry-card" type="button" (click)="openExcelUpload()">
        <span class="entry-icon">▤</span>
        <span class="entry-title">Upload from Excel</span>
        <span class="entry-copy">Select a completed SAR Q/A workbook to begin. Imported responses remain editable in the form.</span>
        <span class="entry-action">Choose workbook <b>→</b></span>
      </button>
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

  openExcelUpload(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx,.xls,.csv';
    input.onchange = () => { if (input.files?.length) this.router.navigateByUrl('/assessment/new/manual'); };
    input.click();
  }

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
