import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, Subject, defaultIfEmpty, filter, finalize, forkJoin, switchMap, take, takeUntil, tap, timer } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import {
  AssessmentDetails,
  VendorReputationEvidenceItem,
  VendorReputationLiveEvidence,
  VendorReputationLiveEvidenceItem,
  VendorReputationRow,
  VendorReputationView
} from '../api/api.models';
import { EntraAuthService } from '../auth/entra-auth.service';

interface DisplayEvidence {
  id: string;
  group: string;
  title: string;
  url: string | null;
  text: string | null;
  confidence: string | null;
}

@Component({
  selector: 'sar-vendor-reputation',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <main class="vendor-report-page">
      <header class="vendor-report-header">
        <div>
          <a class="back-button" [routerLink]="['/sar', assessmentId()]">← Back to assessment</a>
          <p class="vendor-kicker">VENDOR INTELLIGENCE</p>
          <h1>Vendor reputation</h1>
          <p>Reputation intelligence and evidence review for {{ report()?.vendor_name || 'this vendor' }}.</p>
        </div>
        @if (report(); as data) {
          <div class="vendor-header-actions">
            <div class="vendor-report-status">
              <span>Reputation check</span>
              <strong [class]="'vendor-status ' + statusClass(data.status)"><i aria-hidden="true"></i>{{ readable(data.status) }}</strong>
            </div>
            <button type="button" class="vendor-hitl-jump" [class.is-inactive]="!canWriteAssessment()" [attr.title]="canWriteAssessment() ? 'Review HITL' : 'HITL review is inactive for your access level'" (click)="jumpToHitl()"><span aria-hidden="true">⌘</span> Review HITL @if (!canWriteAssessment()) { <small>Inactive</small> }</button>
          </div>
        }
      </header>

      @if (loading()) {
        <section class="vendor-state"><span class="detail-loader"></span> Loading vendor reputation report…</section>
      }
      @if (error()) {
        <section class="vendor-state is-error" role="alert">{{ error() }} <button type="button" (click)="loadReport()">Try again</button></section>
      }

      @if (report(); as data) {
        @if (data.error_summary) {
          <div class="vendor-alert"><strong>Report limitation</strong><span>{{ data.error_summary }}</span></div>
        }

        @if (data.overallAssessment; as assessment) {
          <section class="vendor-summary-card">
            <div class="vendor-summary-topline">
              <p>VENDOR REPUTATION RISK</p>
              <span>{{ assessment.signalCounts.positive }} positive · {{ assessment.signalCounts.neutral }} neutral · {{ assessment.signalCounts.negative }} negative signals</span>
            </div>
            <div class="vendor-risk-title">
              <span [class]="'vendor-risk-badge risk-' + assessment.riskBand">{{ readable(assessment.riskBand) }}</span>
              <h2>{{ readable(assessment.riskBand) }} risk vendor</h2>
              <button type="button" class="vendor-rerun-button" (click)="rerunReputation()" [disabled]="!canWriteAssessment() || rerunning()"><span aria-hidden="true">↻</span>{{ rerunning() ? 'Re-running reputation check…' : 'Re-run reputation check' }}</button>
            </div>
            <p>{{ assessment.riskRationale }}</p>
          </section>

          <section class="vendor-ai-summary">
            <p>AI SUMMARY</p>
            <div>{{ assessment.aiSummary }}</div>
          </section>
        } @else {
          <section class="vendor-summary-card vendor-pending-summary">
            <p>VENDOR REPUTATION RISK</p>
            <h2>Assessment pending</h2>
            <span>The latest check has not produced an overall reputation assessment yet.</span>
            <div class="vendor-summary-actions">
              <button type="button" class="vendor-rerun-button" (click)="rerunReputation()" [disabled]="!canWriteAssessment() || rerunning()"><span aria-hidden="true">↻</span>{{ rerunning() ? 'Re-running reputation check…' : 'Re-run reputation check' }}</button>
            </div>
          </section>
        }

        <section class="vendor-table-card">
          <header><div><p>REPUTATION SIGNALS</p><h2>Evidence assessment</h2></div><span>{{ sortedRows().length }} assessed sources</span></header>
          <div class="vendor-signals-list">
            <div class="vendor-signal-columns" aria-hidden="true"><span>Source</span><span>Category</span><span>Sentiment</span><span>AI interpretation</span><span>Risk impact</span><span>Confidence</span></div>
            @for (row of sortedRows(); track row.id) {
              <article class="vendor-signal-row">
                <div><span class="vendor-field-label">Source</span><strong>{{ row.source }}</strong></div>
                <div><span class="vendor-field-label">Category</span><span>{{ row.category }}</span></div>
                <div><span class="vendor-field-label">Sentiment</span><span [class]="'sentiment-pill ' + statusClass(row.sentiment)">{{ readable(row.sentiment) }}</span></div>
                <div><span class="vendor-field-label">AI interpretation</span><p>{{ row.ai_interpretation }}</p></div>
                <div><span class="vendor-field-label">Risk impact</span><p>{{ row.risk_impact }}</p></div>
                <div><span class="vendor-field-label">Confidence</span><span>{{ row.confidence }}</span></div>
              </article>
            } @empty {
              <div class="vendor-empty">No assessed sources were returned for this reputation check.</div>
            }
          </div>
        </section>

        <section class="vendor-evidence-card">
          <header><div><p>LIVE WEB EVIDENCE</p><h2>Research used to ground the report</h2></div><span>{{ evidenceCount() }} evidence item{{ evidenceCount() === 1 ? '' : 's' }}</span></header>
          @for (group of evidenceGroups(); track group.name) {
            <section class="vendor-evidence-group">
              <h3>{{ group.name }}</h3>
              @for (item of group.items; track item.id) {
                <article>
                  @if (item.url) {
                    <a [href]="item.url" target="_blank" rel="noopener noreferrer">{{ item.title }} ↗</a>
                  } @else {
                    <strong>{{ item.title }}</strong>
                  }
                  @if (item.text) { <p>{{ item.text }}</p> }
                  @if (item.confidence) { <small>Confidence: {{ item.confidence }}</small> }
                </article>
              }
            </section>
          } @empty {
            <div class="vendor-empty">No live evidence was returned for this reputation check.</div>
          }
        </section>

        <section class="vendor-hitl-card" id="hitl-review">
          <header>
            <div><p>HUMAN-IN-THE-LOOP REVIEW</p><h2><span aria-hidden="true">⌘</span> Vendor Trust Center & certifications</h2></div>
            <div class="vendor-hitl-heading-actions"><span>{{ readable(data.hitl_review?.review_status || 'awaiting_review') }}</span><button type="button" class="vendor-primary-button" (click)="submitHitlReview()" [disabled]="!canWriteAssessment() || submittingReview()"><span aria-hidden="true">✓</span>{{ submittingReview() ? 'Saving…' : 'Save review' }}</button></div>
          </header>
          @if (hasMissingEvidence()) {
            <div class="vendor-missing-evidence" role="alert">
              <strong>Missing evidence: {{ missingEvidenceLabels() }}</strong>
              <span>No supporting evidence was found. Request the relevant report or attestation directly from the vendor before submitting the review.</span>
            </div>
          }
          @if (actionError()) { <p class="vendor-action-message is-error" role="alert">{{ actionError() }}</p> }
          @if (actionSuccess()) { <p class="vendor-action-message is-success">{{ actionSuccess() }}</p> }
          <div class="vendor-hitl-form">
            <label class="vendor-trust-url">
              <span>Trust Center URL</span>
              <div><input type="url" [value]="trustCenterUrl()" placeholder="https://trust.vendor.com" [disabled]="!canWriteAssessment()" (input)="trustCenterUrl.set($any($event.target).value)" /><button type="button" (click)="verifyTrustCenter()" [disabled]="!canWriteAssessment() || verifyingTrustCenter() || !trustCenterUrl().trim()"><span aria-hidden="true">◎</span>{{ verifyingTrustCenter() ? 'Verifying…' : 'Verify' }}</button></div>
              <small>Verify the vendor-supplied Trust Center before submitting.</small>
            </label>
            <label [class]="'vendor-review-field status-' + statusClass(soc2Status())">
              <span>SOC 2 Report Availability <i>(AI-detected)</i></span>
              <select [class]="'status-' + statusClass(soc2Status())" [value]="soc2Status()" [disabled]="!canWriteAssessment()" (change)="soc2Status.set($any($event.target).value)">
                @for (status of reviewerStatuses; track status) { <option [value]="status">{{ status }}</option> }
              </select>
              @if (data.hitl_review?.soc2_auto_evidence_text) { <small>Source: AI explainability<br />{{ data.hitl_review!.soc2_auto_evidence_text }}</small> }
            </label>
            <label [class]="'vendor-review-field status-' + statusClass(iso27001Status())">
              <span>ISO 27001 Certification <i>(AI-detected)</i></span>
              <select [class]="'status-' + statusClass(iso27001Status())" [value]="iso27001Status()" [disabled]="!canWriteAssessment()" (change)="iso27001Status.set($any($event.target).value)">
                @for (status of reviewerStatuses; track status) { <option [value]="status">{{ status }}</option> }
              </select>
              @if (data.hitl_review?.iso27001_auto_evidence_text) { <small>Source: AI explainability<br />{{ data.hitl_review!.iso27001_auto_evidence_text }}</small> }
            </label>
          </div>
          <label class="vendor-remarks">
            <span>Reviewer remarks <i>(optional)</i></span>
            <small>Add context, concerns, or vendor facts. This is included when the reputation check is re-run.</small>
            <textarea rows="4" [value]="reviewerRemarks()" placeholder="Add reviewer context, concerns, or known vendor facts…" [disabled]="!canWriteAssessment()" (input)="reviewerRemarks.set($any($event.target).value)"></textarea>
          </label>
        </section>
      }
    </main>
  `
})
export class VendorReputationComponent implements OnDestroy, OnInit {
  private readonly api = inject(SarApiService);
  private readonly auth = inject(EntraAuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy$ = new Subject<void>();
  private pollingSubscription: Subscription | null = null;
  private isDestroyed = false;

  readonly assessmentId = signal('');
  readonly assessmentDetails = signal<AssessmentDetails | null>(null);
  readonly jobId = signal('');
  readonly report = signal<VendorReputationView | null>(null);
  readonly liveEvidence = signal<VendorReputationLiveEvidence | null>(null);
  readonly currentStatus = signal<string | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly trustCenterUrl = signal('');
  readonly soc2Status = signal('Unknown');
  readonly iso27001Status = signal('Unknown');
  readonly reviewerRemarks = signal('');
  readonly verifyingTrustCenter = signal(false);
  readonly submittingReview = signal(false);
  readonly rerunning = signal(false);
  readonly actionError = signal('');
  readonly actionSuccess = signal('');
  readonly reviewerStatuses = ['Available', 'Under NDA', 'Not Available', 'Missing', 'Unknown'] as const;
  readonly sortedRows = computed(() => (this.report()?.rows || []).slice().sort((a, b) => a.row_order - b.row_order));
  readonly hasMissingEvidence = computed(() => this.soc2Status() === 'Missing' || this.iso27001Status() === 'Missing');
  readonly missingEvidenceLabels = computed(() => [
    this.soc2Status() === 'Missing' ? 'SOC 2' : '',
    this.iso27001Status() === 'Missing' ? 'ISO 27001' : ''
  ].filter(Boolean).join(' and '));
  readonly evidenceGroups = computed(() => {
    const live = this.liveEvidence();
    const streams: Array<[string, VendorReputationLiveEvidenceItem[] | undefined]> = live
      ? [['web', live.web], ['news', live.news], ['structured', live.structured]]
      : [];
    const items: DisplayEvidence[] = live
      ? streams.flatMap(([group, values]) => (values || []).map((item: VendorReputationLiveEvidenceItem) => this.toLiveEvidence(group, item)))
      : (this.report()?.evidence_items || []).map(item => this.toReportEvidence(item));
    const groups = new Map<string, DisplayEvidence[]>();
    for (const item of items) groups.set(item.group, [...(groups.get(item.group) || []), item]);
    return Array.from(groups, ([name, groupItems]) => ({ name: this.readable(name), items: groupItems }));
  });
  readonly evidenceCount = computed(() => this.evidenceGroups().reduce((total, group) => total + group.items.length, 0));
  readonly canWriteAssessment = computed(() => {
    if (!this.auth.isEnabled()) return true;
    const details = this.assessmentDetails();
    return !this.auth.isAdmin()
      && !!this.auth.userId()
      && this.auth.userId() === details?.owner?.userId;
  });

  ngOnInit(): void {
    this.assessmentId.set(this.route.snapshot.paramMap.get('id') || '');
    const assessmentId = this.assessmentId();
    if (assessmentId) {
      this.api.getAssessmentDetails(assessmentId).pipe(takeUntil(this.destroy$)).subscribe({
        next: details => this.assessmentDetails.set(details)
      });
    }
    this.loadReport();
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
    this.pollingSubscription?.unsubscribe();
    this.pollingSubscription = null;
    this.destroy$.next();
    this.destroy$.complete();
  }

  jumpToHitl(): void { document.getElementById('hitl-review')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

  loadReport(): void {
    const assessmentId = this.assessmentId();
    if (!assessmentId) {
      this.error.set('No assessment identifier was supplied in the page address.');
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.report.set(null);
    this.liveEvidence.set(null);
    this.jobId.set('');
    this.currentStatus.set(null);
    this.pollingSubscription?.unsubscribe();
    this.pollingSubscription = null;
    this.api.getVendorReputationCurrent(assessmentId).pipe(takeUntil(this.destroy$)).subscribe({
      next: current => this.handleCurrentStatus(current, true),
      error: () => {
        this.loading.set(false);
        this.error.set('Vendor reputation status could not be loaded. Please try again.');
      }
    });
  }

  pollVendorReputation(): void {
    const assessmentId = this.assessmentId();
    if (!assessmentId || this.isDestroyed) return;
    this.pollingSubscription?.unsubscribe();
    this.pollingSubscription = null;
    this.loading.set(true);
    this.error.set('');
    this.report.set(null);
    this.liveEvidence.set(null);
    let timedOut = false;
    this.pollingSubscription = timer(2000, 2000).pipe(
      switchMap(() => this.api.getVendorReputationCurrent(assessmentId)),
      tap(current => {
        this.currentStatus.set(current.status);
        if (current.job_id) this.jobId.set(current.job_id);
      }),
      filter(current => this.isTerminalStatus(current.status)),
      take(1),
      takeUntil(timer(60000).pipe(tap(() => timedOut = true))),
      takeUntil(this.destroy$),
      defaultIfEmpty(null)
    ).subscribe({
      next: current => {
        if (this.isDestroyed) return;
        if (!current) {
          this.loading.set(false);
          if (timedOut) this.actionSuccess.set('Vendor reputation processing is still underway.');
          return;
        }
        this.handleCurrentStatus(current, false);
      },
      error: () => {
        if (this.isDestroyed) return;
        this.loading.set(false);
        this.error.set('Vendor reputation status could not be loaded. Please try again.');
      },
      complete: () => this.pollingSubscription = null
    });
  }

  readable(value: string | null | undefined): string {
    if (value === 'completed_with_limitations') return 'Completed w/ limits';
    return value ? value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()) : 'Not available';
  }

  statusClass(value: string | null | undefined): string {
    return (value || 'unknown').toLowerCase().replaceAll('_', '-').replaceAll(' ', '-');
  }

  verifyTrustCenter(): void {
    if (!this.canWriteAssessment()) return;
    const jobId = this.jobId();
    const trustCenterUrl = this.trustCenterUrl().trim();
    if (!jobId || !trustCenterUrl) return;
    this.resetActionMessage();
    this.verifyingTrustCenter.set(true);
    this.api.verifyVendorTrustCenter(jobId, trustCenterUrl)
      .pipe(finalize(() => this.verifyingTrustCenter.set(false)))
      .subscribe({
        next: () => {
          this.actionSuccess.set('Trust Center verification has started.');
          this.pollVendorReputation();
        },
        error: () => this.actionError.set('The Trust Center URL could not be verified. Check the URL and try again.')
      });
  }

  submitHitlReview(): void {
    if (!this.canWriteAssessment()) return;
    const jobId = this.jobId();
    if (!jobId) return;
    this.resetActionMessage();
    this.submittingReview.set(true);
    this.api.submitVendorHitlReview(jobId, {
      soc2_reviewer_status: this.soc2Status(),
      iso27001_reviewer_status: this.iso27001Status(),
      reviewer_remarks: this.reviewerRemarks().trim() || null
    }).pipe(finalize(() => this.submittingReview.set(false))).subscribe({
      next: () => {
        this.actionSuccess.set('Reviewer decisions and remarks were saved. Updated results are processing.');
        this.pollVendorReputation();
      },
      error: () => this.actionError.set('The review could not be saved. Please try again.')
    });
  }

  rerunReputation(): void {
    if (!this.canWriteAssessment()) return;
    const assessmentId = this.assessmentId();
    if (!assessmentId) return;
    this.resetActionMessage();
    this.rerunning.set(true);
    this.api.runVendorReputation(assessmentId)
      .pipe(finalize(() => this.rerunning.set(false)))
      .subscribe({
        next: () => {
          this.actionSuccess.set('A new vendor reputation check has been requested. Processing results now.');
          this.pollVendorReputation();
        },
        error: () => this.actionError.set('The vendor reputation check could not be started. Please try again.')
      });
  }

  private populateReview(report: VendorReputationView): void {
    const review = report.hitl_review;
    this.trustCenterUrl.set(review?.trust_center_url || '');
    this.soc2Status.set(review?.soc2_reviewer_status || review?.soc2_auto_status || 'Unknown');
    this.iso27001Status.set(review?.iso27001_reviewer_status || review?.iso27001_auto_status || 'Unknown');
    this.reviewerRemarks.set(review?.reviewer_remarks || '');
  }

  private handleCurrentStatus(current: { status: string; job_id?: string | null; error_summary?: string | null }, startPolling: boolean): void {
    this.currentStatus.set(current.status);
    if (current.job_id) this.jobId.set(current.job_id);
    if (this.isPollingStatus(current.status)) {
      this.loading.set(true);
      if (startPolling) this.pollVendorReputation();
      return;
    }
    if (this.isTerminalStatus(current.status) && current.job_id) {
      this.loadJobData(current.job_id);
      return;
    }
    this.loading.set(false);
    if (current.status === 'failed' || current.status === 'cancelled' || current.error_summary) {
      this.error.set(current.error_summary || 'Vendor reputation processing did not complete.');
    } else {
      this.error.set('A vendor reputation report has not been started for this assessment.');
    }
  }

  private loadJobData(jobId: string): void {
    this.jobId.set(jobId);
    this.loading.set(true);
    forkJoin({
      report: this.api.getVendorReputationView(jobId),
      evidence: this.api.getVendorReputationLiveEvidence(jobId)
    }).pipe(takeUntil(this.destroy$), finalize(() => this.loading.set(false))).subscribe({
      next: data => {
        this.report.set(data.report);
        this.liveEvidence.set(data.evidence);
        this.populateReview(data.report);
      },
      error: () => this.error.set('Vendor reputation report data could not be loaded. Please try again.')
    });
  }

  private isPollingStatus(status: string): boolean {
    return ['requested', 'queued', 'running', 'retry', 'review_submitted'].includes(status);
  }

  private isTerminalStatus(status: string): boolean {
    return ['completed', 'completed_with_limitations', 'awaiting_hitl_review', 'failed', 'cancelled'].includes(status);
  }

  private resetActionMessage(): void {
    this.actionError.set('');
    this.actionSuccess.set('');
  }

  private toLiveEvidence(group: string, item: VendorReputationLiveEvidenceItem): DisplayEvidence {
    return { id: item.id, group, title: item.title || item.evidence_label || item.source_system, url: item.source_url || null, text: item.evidence_text || null, confidence: item.confidence || null };
  }

  private toReportEvidence(item: VendorReputationEvidenceItem): DisplayEvidence {
    return { id: item.id, group: item.stream_type || item.source_system, title: item.source_title || item.evidence_label || item.source_system, url: item.source_url || null, text: item.evidence_text || item.claim || null, confidence: item.confidence || null };
  }
}
