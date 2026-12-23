import { Component, HostListener, Injectable, booleanAttribute, inject, input, signal, ChangeDetectionStrategy } from '@angular/core';

interface AnnexureQuestion {
  code: string;
  question: string;
  weight: number;
  maximum: number;
  reason: string;
}

@Injectable({ providedIn: 'root' })
export class InherentRiskAnnexureService {
  readonly open = signal(false);
  show(): void { this.open.set(true); }
  close(): void { this.open.set(false); }
}

@Component({
  selector: 'sar-inherent-risk-annexure',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    @if (!overlayOnly()) { <button type="button" class="annexure-trigger" (click)="show()"><span aria-hidden="true">i</span> How triage scoring works</button> }

    @if (!triggerOnly() && open()) {
      <div class="annexure-backdrop" (click)="close()" aria-hidden="true"></div>
      <aside class="annexure-drawer" role="dialog" aria-modal="true" aria-labelledby="annexure-title">
        <header class="annexure-header">
          <div><p>INHERENT RISK ANNEXURE</p><h2 id="annexure-title">Triage weight rationale</h2><span>Understand how each response contributes to the assessment.</span></div>
          <button type="button" class="annexure-close" aria-label="Close triage scoring information" (click)="close()">×</button>
        </header>

        <div class="annexure-body">
          <section class="annexure-overview">
            <strong>How the overall band is determined</strong>
            <p>Each selected option has a configured risk band and numeric contribution. The backend calculates the normalized score from the answered triage questions and persists the resulting inherent-risk level.</p>
            <code>normalized score = raw score ÷ maximum possible score × 100</code>
          </section>

          <section class="annexure-section">
            <h3>Overall score bands</h3>
            <div class="annexure-bands"><span class="low"><b>Low</b><small>0% – 44.32%</small></span><span class="medium"><b>Medium</b><small>&gt;44.32% – 56.82%</small></span><span class="high"><b>High</b><small>&gt;56.82% – 100%</small></span></div>
            <p class="annexure-note">When all nine scored questions are resolved, the configured maximum possible weighted score is 176. The runtime maximum is based on the resolved questions in that analysis run.</p>
          </section>

          <section class="annexure-section">
            <h3>Important scoring rules</h3>
            <ul><li>Option risk bands are authoritative; they are not inferred from score alone.</li><li>Question maxima differ: A.4 and A.5 use 4; A.9 uses an exception score of 10.</li><li>The application displays the persisted backend assessment and does not override it.</li></ul>
          </section>

          <section class="annexure-section">
            <h3>Question weighting</h3>
            <div class="annexure-questions">
              @for (item of questions; track item.code) {
                <article><div class="annexure-question-heading"><span>{{ item.code }}</span><b>Weight ×{{ item.weight }}</b><small>Maximum {{ item.maximum }}</small></div><strong>{{ item.question }}</strong><p>{{ item.reason }}</p></article>
              }
            </div>
          </section>
        </div>
      </aside>
    }
  `
})
export class InherentRiskAnnexureComponent {
  private readonly annexure = inject(InherentRiskAnnexureService);
  readonly triggerOnly = input(false, { transform: booleanAttribute });
  readonly overlayOnly = input(false, { transform: booleanAttribute });
  readonly open = this.annexure.open;
  readonly questions: AnnexureQuestion[] = [
    { code: 'A.1', question: 'Estimated user base', weight: 2, maximum: 10, reason: 'A larger user base increases the blast radius and operational impact of an incident.' },
    { code: 'A.2', question: 'Client-facing solution', weight: 5, maximum: 25, reason: 'Client-facing applications carry brand and regulatory exposure.' },
    { code: 'A.3', question: 'Existing or new solution', weight: 4, maximum: 20, reason: 'New applications and major changes have greater implementation uncertainty.' },
    { code: 'A.4', question: 'Hosting solution', weight: 4, maximum: 16, reason: 'Hosting determines applicable controls, jurisdictional protections and oversight.' },
    { code: 'A.5', question: 'Data residency', weight: 5, maximum: 20, reason: 'Data residency determines legal jurisdiction and cross-border exposure.' },
    { code: 'A.6', question: 'Business continuity rating', weight: 3, maximum: 15, reason: 'Continuity rating reflects the impact of an outage or data loss.' },
    { code: 'A.7', question: 'Personally identifiable information', weight: 5, maximum: 25, reason: 'PII requires stronger safeguards and creates privacy obligations.' },
    { code: 'A.8', question: 'Information classification', weight: 5, maximum: 25, reason: 'Classification determines the minimum controls for protecting information.' },
    { code: 'A.9', question: 'Expected SAR sign-off', weight: 2, maximum: 20, reason: 'Compressed timelines reduce time available for evidence review and may require an exception.' }
  ];

  show(): void { this.annexure.show(); }
  close(): void { this.annexure.close(); }
  @HostListener('document:keydown.escape') onEscape(): void { this.close(); }
}
