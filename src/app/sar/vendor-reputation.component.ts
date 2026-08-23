import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, Subject, defaultIfEmpty, filter, finalize, forkJoin, switchMap, take, takeUntil, tap, timer } from 'rxjs';

import { SarApiService } from '../api/sar-api.service';
import {
  AssessmentDetails,
  VendorReputationEvidenceItem,
  VendorReputationLiveEvidence,
  VendorReputationLiveEvidenceItem,
  VendorCertificationStatus,
  VendorReputationCertificationResolution,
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
  imports: [CommonModule],
  template: `
    <main class="vendor-report-page">
      <header class="vendor-report-header">
        <div>
          <button type="button" class="back-button" (click)="backToAssessment()">← Back to assessment</button>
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
            </div>
            <p>{{ assessment.riskRationale }}</p>
            @if (data.certifications; as certifications) { <div class="vendor-certification-tags"><span>SOC 2 Type II <strong [class]="'certification-status status-' + statusClass(certifications.soc2TypeIi.effectiveStatus)">{{ certifications.soc2TypeIi.effectiveStatus }}</strong></span><span>ISO 27001 <strong [class]="'certification-status status-' + statusClass(certifications.iso27001.effectiveStatus)">{{ certifications.iso27001.effectiveStatus }}</strong></span></div> }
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
          <header><div><p>HUMAN-IN-THE-LOOP REVIEW</p><h2>Vendor Trust Center & certifications</h2></div><div class="vendor-hitl-heading-actions"><span>{{ readable(data.hitl_review?.review_status || 'awaiting_review') }}</span><button type="button" class="vendor-primary-button" (click)="submitHitlReview()" [disabled]="!canSaveHitlReview()">{{ submittingReview() ? 'Saving?' : 'Save review' }}</button></div></header>
          @if (actionError()) { <p class="vendor-action-message is-error" role="alert">{{ actionError() }}</p> } @if (actionSuccess()) { <p class="vendor-action-message is-success">{{ actionSuccess() }}</p> }
          <div class="vendor-trust-urls"><span>Certification evidence URLs</span>@for (url of trustCenterUrls(); track $index; let index = $index) { <div class="vendor-url-row"><input type="url" [value]="url" placeholder="https://vendor.example/trust" [disabled]="!canEditHitl() || verifyingTrustCenter()" (input)="setTrustCenterUrl(index, $any($event.target).value)" /><button type="button" class="vendor-secondary-button" (click)="removeTrustCenterUrl(index)" [disabled]="!canEditHitl() || verifyingTrustCenter() || trustCenterUrls().length === 1">Remove</button></div> }<div class="vendor-url-actions"><button type="button" class="vendor-secondary-button" (click)="addTrustCenterUrl()" [disabled]="!canEditHitl() || verifyingTrustCenter()">Add another URL</button><button type="button" class="vendor-primary-button" (click)="verifyTrustCenter()" [disabled]="!canVerifyTrustCenter()">{{ verifyingTrustCenter() ? 'Verifying?' : 'Verify' }}</button></div><small>Every supplied URL is verified for both SOC 2 Type II and ISO 27001.</small></div>
          <div class="vendor-certification-details">@if (certification(data, 'soc2TypeIi'); as cert) { <section class="vendor-certification-detail"><h3>SOC 2 Type II</h3><dl><dt>Initial agent detection</dt><dd>{{ cert.autoStatus }}</dd><dt>Initial evidence</dt><dd>{{ cert.autoEvidenceText || 'Not available' }}</dd><dt>Initial confidence</dt><dd>{{ cert.autoConfidence || 'Not available' }}</dd><dt>Verified machine result</dt><dd>{{ cert.reviewerSuppliedStatus || 'Not verified' }}</dd><dt>Verified evidence</dt><dd>{{ cert.reviewerSuppliedEvidenceText || 'Not available' }}</dd><dt>Verified confidence</dt><dd>{{ cert.reviewerSuppliedConfidence || 'Not available' }}</dd><dt>Effective status</dt><dd><strong [class]="'certification-status status-' + statusClass(cert.effectiveStatus)">{{ cert.effectiveStatus }}</strong> <small>{{ readable(cert.effectiveResolvedFrom) }}</small></dd></dl>@if (cert.reviewerSuppliedLimitations.length || cert.effectiveLimitations.length) { <p class="vendor-limitations">{{ limitationsText(cert.reviewerSuppliedLimitations, cert.effectiveLimitations) }}</p> }<label><span>Reviewer decision</span><select [value]="soc2Status() || ''" [disabled]="!canEditHitl() || submittingReview()" (change)="setSoc2Status($any($event.target).value)"><option value="">Use detected value</option>@for (status of reviewerStatuses; track status) { <option [value]="status">{{ status }}</option> }</select></label></section> } @if (certification(data, 'iso27001'); as cert) { <section class="vendor-certification-detail"><h3>ISO 27001</h3><dl><dt>Initial agent detection</dt><dd>{{ cert.autoStatus }}</dd><dt>Initial evidence</dt><dd>{{ cert.autoEvidenceText || 'Not available' }}</dd><dt>Initial confidence</dt><dd>{{ cert.autoConfidence || 'Not available' }}</dd><dt>Verified machine result</dt><dd>{{ cert.reviewerSuppliedStatus || 'Not verified' }}</dd><dt>Verified evidence</dt><dd>{{ cert.reviewerSuppliedEvidenceText || 'Not available' }}</dd><dt>Verified confidence</dt><dd>{{ cert.reviewerSuppliedConfidence || 'Not available' }}</dd><dt>Effective status</dt><dd><strong [class]="'certification-status status-' + statusClass(cert.effectiveStatus)">{{ cert.effectiveStatus }}</strong> <small>{{ readable(cert.effectiveResolvedFrom) }}</small></dd></dl>@if (cert.reviewerSuppliedLimitations.length || cert.effectiveLimitations.length) { <p class="vendor-limitations">{{ limitationsText(cert.reviewerSuppliedLimitations, cert.effectiveLimitations) }}</p> }<label><span>Reviewer decision</span><select [value]="iso27001Status() || ''" [disabled]="!canEditHitl() || submittingReview()" (change)="setIso27001Status($any($event.target).value)"><option value="">Use detected value</option>@for (status of reviewerStatuses; track status) { <option [value]="status">{{ status }}</option> }</select></label></section> }</div>
          <label class="vendor-remarks"><span>Reviewer remarks <i>(optional)</i></span><small>Add context for the reviewer decision. Saving updates the certification decision and recalculates the final vendor risk.</small><textarea rows="4" [value]="reviewerRemarks()" [disabled]="!canEditHitl() || submittingReview()" (input)="reviewerRemarks.set($any($event.target).value)"></textarea></label>
        </section>
      }
    </main>
  `
})
export class VendorReputationComponent implements OnDestroy, OnInit {
  private readonly api = inject(SarApiService);
  private readonly auth = inject(EntraAuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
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
  readonly trustCenterUrls = signal(['']);
  readonly soc2Status = signal<VendorCertificationStatus | null>(null);
  readonly iso27001Status = signal<VendorCertificationStatus | null>(null);
  readonly reviewerRemarks = signal('');
  readonly verifyingTrustCenter = signal(false);
  readonly submittingReview = signal(false);
  readonly actionError = signal('');
  readonly actionSuccess = signal('');
  readonly reviewerStatuses: VendorCertificationStatus[] = ['Available', 'Under NDA', 'Not Available', 'Unknown'];
  readonly sortedRows = computed(() => (this.report()?.rows || []).slice().sort((a, b) => a.row_order - b.row_order));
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
    const details = this.assessmentDetails();
    return !!this.auth.userId()
      && this.auth.userId() === details?.owner?.userId
      && this.auth.canActOnOwnedSar();
  });
  readonly canEditHitl = computed(() =>
    this.canWriteAssessment()
    && ['PARALLEL_ENRICHMENT_IN_PROGRESS', 'CHECKLIST_GENERATION_IN_PROGRESS', 'AWAITING_CHECKLIST_REVIEW']
      .includes(this.assessmentDetails()?.workflow?.currentState || '')
  );
  readonly canSaveHitlReview = computed(() => this.canEditHitl() && !!this.report()?.hitl_review && !this.submittingReview());
  readonly canVerifyTrustCenter = computed(() => this.canEditHitl() && !this.verifyingTrustCenter() && this.normalizedTrustCenterUrls().length > 0);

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

  backToAssessment(): void {
    const returnUrl = history.state?.['returnUrl'];
    if (typeof returnUrl === 'string' && returnUrl.startsWith('/')) {
      void this.router.navigateByUrl(returnUrl, { replaceUrl: true });
      return;
    }
    void this.router.navigate(['/sar', this.assessmentId()], {
      queryParams: { tab: 'inherent-risk' },
      replaceUrl: true,
    });
  }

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

  pollVendorReputation(requestId?: string): void {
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
      switchMap(() => this.api.getVendorReputationCurrent(assessmentId, requestId)),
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
    const normalized = value?.toLowerCase();
    if (normalized === 'completed' || normalized === 'completed_with_limitations') return 'Completed';
    return value ? value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()) : 'Not available';
  }

  statusClass(value: string | null | undefined): string {
    return (value || 'unknown').toLowerCase().replaceAll('_', '-').replaceAll(' ', '-');
  }

  addTrustCenterUrl(): void { this.trustCenterUrls.update(urls => [...urls, '']); }
  removeTrustCenterUrl(index: number): void { if (this.trustCenterUrls().length > 1) this.trustCenterUrls.update(urls => urls.filter((_, i) => i !== index)); }
  setTrustCenterUrl(index: number, value: string): void { this.trustCenterUrls.update(urls => urls.map((url, i) => i === index ? value : url)); }
  setSoc2Status(value: string): void { this.soc2Status.set(value ? value as VendorCertificationStatus : null); }
  setIso27001Status(value: string): void { this.iso27001Status.set(value ? value as VendorCertificationStatus : null); }
  verifyTrustCenter(): void { if (!this.canVerifyTrustCenter()) return; const jobId=this.jobId(), urls=this.normalizedTrustCenterUrls(); if (!jobId) return; if (urls.some(url => !url.startsWith('https://'))) { this.actionError.set('Enter one or more HTTPS URLs before verification.'); return; } this.resetActionMessage(); this.verifyingTrustCenter.set(true); this.api.verifyVendorTrustCenter(jobId, urls).pipe(finalize(() => this.verifyingTrustCenter.set(false))).subscribe({ next: response => { this.actionSuccess.set('Trust Center verification has started.'); this.pollVendorReputation(response.request_id); }, error: error => { if (error.status === 404 || error.status === 409) { this.loadReport(); return; } this.actionError.set(error.status === 422 ? 'One or more URLs could not be accepted. Check the URLs and try again.' : 'The Trust Center URLs could not be verified. Please try again.'); } }); }
  submitHitlReview(): void { if (!this.canSaveHitlReview()) return; const jobId=this.jobId(); if (!jobId) return; this.resetActionMessage(); this.submittingReview.set(true); this.api.submitVendorHitlReview(jobId, { soc2_reviewer_status: this.soc2Status(), iso27001_reviewer_status: this.iso27001Status(), reviewer_remarks: this.reviewerRemarks().trim() || null }).pipe(finalize(() => this.submittingReview.set(false))).subscribe({ next: response => { this.actionSuccess.set('Reviewer decisions were saved. Updated results are processing.'); this.pollVendorReputation(response.request_id); }, error: error => { if (error.status === 404 || error.status === 409) { this.loadReport(); return; } this.actionError.set('The review could not be saved. Please try again.'); } }); }
  certification(data: VendorReputationView, key: 'soc2TypeIi' | 'iso27001'): VendorReputationCertificationResolution | null { return data.certifications?.[key] || data.hitl_review?.[key] || null; }
  limitationsText(...groups: unknown[][]): string { return groups.flat().map(String).join(' '); }
  private normalizedTrustCenterUrls(): string[] { return this.trustCenterUrls().map(url => url.trim()).filter(Boolean); }

  private populateReview(report: VendorReputationView): void {
    const review = report.hitl_review;
    // The legacy single-URL snapshot is not a complete multi-URL history.
    this.trustCenterUrls.set(['']);
    this.soc2Status.set(report.certifications?.soc2TypeIi?.reviewerStatus ?? review?.soc2TypeIi?.reviewerStatus ?? review?.soc2_reviewer_status ?? null);
    this.iso27001Status.set(report.certifications?.iso27001?.reviewerStatus ?? review?.iso27001?.reviewerStatus ?? review?.iso27001_reviewer_status ?? null);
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
