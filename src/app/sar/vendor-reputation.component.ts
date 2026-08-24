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

type ReviewerDecision = 'keep_ai' | 'use_verified' | VendorCertificationStatus;

interface PreVerifyPresentation {
  soc2TypeIi: VendorCertificationStatus | null;
  iso27001: VendorCertificationStatus | null;
  overallAssessment: VendorReputationView['overallAssessment'];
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
            <button type="button" class="vendor-hitl-jump" [class.is-inactive]="!canEditHitl()" [attr.title]="canEditHitl() ? 'Review HITL' : 'HITL review is inactive for your access level'" [disabled]="!canEditHitl()" (click)="jumpToHitl()"><span class="vendor-hitl-icon" aria-hidden="true">&#8984;</span><span class="vendor-hitl-label">Review HITL</span>@if (!canEditHitl()) { <small>Inactive</small> }</button>
            <div class="vendor-report-status">
              <span>Reputation check</span>
              <strong [class]="'vendor-status ' + statusClass(data.status)"><i aria-hidden="true"></i>{{ readable(data.status) }}</strong>
            </div>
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

            @if (displayedOverallAssessment(data); as assessment) {
          <section class="vendor-summary-card">
            <div class="vendor-summary-topline">
              <p>VENDOR REPUTATION RISK</p>
              <span>{{ assessment.signalCounts.positive }} positive · {{ assessment.signalCounts.neutral }} neutral · {{ assessment.signalCounts.negative }} negative sentiments</span>
            </div>
            <div class="vendor-risk-title">
              <span [class]="'vendor-risk-badge risk-' + assessment.riskBand">{{ readable(assessment.riskBand) }}</span>
              <h2>{{ readable(assessment.riskBand) }} risk vendor</h2>
            </div>
            @if (data.certifications) { <div class="vendor-certification-tags"><strong [class]="'certification-status certification-status-wide status-' + statusClass(displayedCertificationStatus(data, 'soc2TypeIi'))">SOC 2 Type II &middot; {{ displayedCertificationStatus(data, 'soc2TypeIi') }}</strong><strong [class]="'certification-status certification-status-wide status-' + statusClass(displayedCertificationStatus(data, 'iso27001'))">ISO 27001 &middot; {{ displayedCertificationStatus(data, 'iso27001') }}</strong></div> }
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
          <header><div><p>HUMAN-IN-THE-LOOP REVIEW</p><h2>Vendor Trust Center & certifications</h2></div><div class="vendor-hitl-heading-actions"><span>{{ readable(data.hitl_review?.review_status || 'awaiting_review') }}</span><button type="button" class="vendor-primary-button" (click)="submitHitlReview()" [disabled]="!canSaveHitlReview()">{{ submittingReview() ? 'Saving&hellip;' : 'Save review' }}</button></div></header>
          @if (actionError()) { <p class="vendor-action-message is-error" role="alert">{{ actionError() }}</p> } @if (actionSuccess()) { <p class="vendor-action-message is-success">{{ actionSuccess() }}</p> }
          <div class="vendor-trust-urls"><span>Certification evidence URLs</span><small>Optional URLs can be verified against both certifications.</small>@for (url of trustCenterUrls(); track $index; let index = $index) { <div class="vendor-url-row"><input type="url" [value]="url" placeholder="https://vendor.example/trust" [disabled]="!canEditHitl() || verifyingTrustCenter() || submittingReview() || awaitingSavedReviewRefresh()" (input)="setTrustCenterUrl(index, $any($event.target).value)" /><button type="button" class="vendor-secondary-button" (click)="removeTrustCenterUrl(index)" [disabled]="!canEditHitl() || verifyingTrustCenter() || submittingReview() || awaitingSavedReviewRefresh() || trustCenterUrls().length === 1">Remove</button></div> }<div class="vendor-url-actions"><button type="button" class="vendor-secondary-button" (click)="addTrustCenterUrl()" [disabled]="!canEditHitl() || verifyingTrustCenter() || submittingReview() || awaitingSavedReviewRefresh()">Add another URL</button><button type="button" class="vendor-primary-button" (click)="verifyTrustCenter()" [disabled]="!canVerifyTrustCenter()">{{ verifyingTrustCenter() ? 'Verifying&hellip;' : 'Verify' }}</button></div></div>
          <div class="vendor-certification-details">
            @if (certification(data, 'soc2TypeIi'); as cert) {
              <section class="vendor-certification-detail"><h3>SOC 2 Type II</h3><div class="vendor-certification-observations"><div class="vendor-certification-observation"><span>AI-detected result</span><strong class="certification-status" [class]="'certification-status status-' + statusClass(cert.autoStatus)">{{ cert.autoStatus }}</strong>@if (cert.autoEvidenceText) { <small>{{ cert.autoEvidenceText }}</small> }</div>@if (hasVerifiedStatus(cert)) { <div class="vendor-certification-observation"><span>URL verification</span><strong class="certification-status" [class]="'certification-status status-' + statusClass(verifiedStatus(cert))">{{ verifiedStatusLabel(cert) }}</strong><small>{{ verifiedResultText(cert) }}</small></div> }</div><label class="vendor-reviewer-decision"><span>Reviewer decision</span><select [value]="soc2Decision()" [disabled]="!canEditHitl() || submittingReview() || verifyingTrustCenter() || awaitingSavedReviewRefresh()" (change)="setSoc2Decision($any($event.target).value)"><option value="keep_ai">Keep AI-detected result</option><option value="use_verified" [disabled]="!hasVerifiedStatus(cert)">Use verified URL result</option>@for (status of reviewerStatuses; track status) { <option [value]="status">{{ status }}</option> }</select></label><div class="vendor-final-result"><span>Final result</span><strong class="certification-status" [class]="'certification-status status-' + statusClass(displayedCertificationStatus(data, 'soc2TypeIi'))">{{ displayedCertificationStatus(data, 'soc2TypeIi') }}</strong></div></section>
            }
            @if (certification(data, 'iso27001'); as cert) {
              <section class="vendor-certification-detail"><h3>ISO 27001</h3><div class="vendor-certification-observations"><div class="vendor-certification-observation"><span>AI-detected result</span><strong class="certification-status" [class]="'certification-status status-' + statusClass(cert.autoStatus)">{{ cert.autoStatus }}</strong>@if (cert.autoEvidenceText) { <small>{{ cert.autoEvidenceText }}</small> }</div>@if (hasVerifiedStatus(cert)) { <div class="vendor-certification-observation"><span>URL verification</span><strong class="certification-status" [class]="'certification-status status-' + statusClass(verifiedStatus(cert))">{{ verifiedStatusLabel(cert) }}</strong><small>{{ verifiedResultText(cert) }}</small></div> }</div><label class="vendor-reviewer-decision"><span>Reviewer decision</span><select [value]="iso27001Decision()" [disabled]="!canEditHitl() || submittingReview() || verifyingTrustCenter() || awaitingSavedReviewRefresh()" (change)="setIso27001Decision($any($event.target).value)"><option value="keep_ai">Keep AI-detected result</option><option value="use_verified" [disabled]="!hasVerifiedStatus(cert)">Use verified URL result</option>@for (status of reviewerStatuses; track status) { <option [value]="status">{{ status }}</option> }</select></label><div class="vendor-final-result"><span>Final result</span><strong class="certification-status" [class]="'certification-status status-' + statusClass(displayedCertificationStatus(data, 'iso27001'))">{{ displayedCertificationStatus(data, 'iso27001') }}</strong></div></section>
            }
          </div>
          <label class="vendor-remarks"><span>Reviewer remarks <i>(optional)</i></span><small>Add optional context for the final certification decision.</small><textarea rows="3" [value]="reviewerRemarks()" [disabled]="!canEditHitl() || submittingReview() || verifyingTrustCenter() || awaitingSavedReviewRefresh()" (input)="reviewerRemarks.set($any($event.target).value)"></textarea></label>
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
  private verifyAttemptCreatedSnapshot = false;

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
  readonly soc2Decision = signal<ReviewerDecision>('keep_ai');
  readonly iso27001Decision = signal<ReviewerDecision>('keep_ai');
  readonly reviewerRemarks = signal('');
  readonly verifyingTrustCenter = signal(false);
  readonly submittingReview = signal(false);
  readonly preVerifyPresentation = signal<PreVerifyPresentation | null>(null);
  readonly awaitingSavedReviewRefresh = signal(false);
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
  readonly canSaveHitlReview = computed(() => this.canEditHitl() && !!this.report()?.hitl_review && !this.submittingReview() && !this.verifyingTrustCenter() && !this.awaitingSavedReviewRefresh());
  readonly canVerifyTrustCenter = computed(() => this.canEditHitl() && !this.verifyingTrustCenter() && !this.submittingReview() && !this.awaitingSavedReviewRefresh() && this.normalizedTrustCenterUrls().length > 0);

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
    this.preVerifyPresentation.set(null);
    this.awaitingSavedReviewRefresh.set(false);
    this.verifyingTrustCenter.set(false);
    this.verifyAttemptCreatedSnapshot = false;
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
          this.failSavedReviewRefresh();
          this.failVerification();
          if (timedOut) this.actionSuccess.set('Vendor reputation processing is still underway.');
          return;
        }
        this.handleCurrentStatus(current, false);
      },
      error: () => {
        if (this.isDestroyed) return;
        this.loading.set(false);
        this.failSavedReviewRefresh();
        this.failVerification();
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
  setSoc2Status(value: string): void { this.setSoc2Decision(value); }
  setIso27001Status(value: string): void { this.setIso27001Decision(value); }
  setSoc2Decision(value: string): void { const decision = this.toReviewerDecision(value); this.soc2Decision.set(decision); this.soc2Status.set(this.isExplicitStatus(decision) ? decision : null); }
  setIso27001Decision(value: string): void { const decision = this.toReviewerDecision(value); this.iso27001Decision.set(decision); this.iso27001Status.set(this.isExplicitStatus(decision) ? decision : null); }
  verifyTrustCenter(): void {
    if (!this.canVerifyTrustCenter()) return;
    const jobId = this.jobId();
    const urls = this.normalizedTrustCenterUrls();
    if (!jobId) return;
    if (urls.some(url => !url.startsWith('https://'))) {
      this.actionError.set('Enter one or more HTTPS URLs before verification.');
      return;
    }
    this.capturePreVerifyPresentation();
    this.resetActionMessage();
    this.verifyingTrustCenter.set(true);
    this.api.verifyVendorTrustCenter(jobId, urls).subscribe({
      next: response => {
        this.actionSuccess.set('Trust Center verification has started.');
        this.pollVendorReputation(response.request_id);
      },
      error: error => {
        this.failVerification();
        if (error.status === 404 || error.status === 409) {
          this.loadReport();
          return;
        }
        this.actionError.set(error.status === 422 ? 'One or more URLs could not be accepted. Check the URLs and try again.' : 'The Trust Center URLs could not be verified. Please try again.');
      }
    });
  }
  submitHitlReview(): void {
    if (!this.canSaveHitlReview()) return;
    const jobId = this.jobId();
    if (!jobId) return;
    this.resetActionMessage();
    this.submittingReview.set(true);
    this.api.submitVendorHitlReview(jobId, {
      soc2_reviewer_status: this.reviewerStatusFor('soc2TypeIi', this.soc2Decision(), this.soc2Status()),
      iso27001_reviewer_status: this.reviewerStatusFor('iso27001', this.iso27001Decision(), this.iso27001Status()),
      reviewer_remarks: this.reviewerRemarks().trim() || null
    }).pipe(finalize(() => this.submittingReview.set(false))).subscribe({
      next: response => {
        this.awaitingSavedReviewRefresh.set(true);
        this.actionSuccess.set('Reviewer decisions were saved. Updated results are processing.');
        this.pollVendorReputation(response.request_id);
      },
      error: error => {
        if (error.status === 404 || error.status === 409) {
          this.loadReport();
          return;
        }
        this.actionError.set('The review could not be saved. Please try again.');
      }
    });
  }
  displayedCertificationStatus(data: VendorReputationView, key: 'soc2TypeIi' | 'iso27001'): VendorCertificationStatus | null {
    const snapshot = this.preVerifyPresentation();
    if (snapshot) return key === 'soc2TypeIi' ? snapshot.soc2TypeIi : snapshot.iso27001;
    return data.certifications?.[key]?.effectiveStatus || null;
  }
  displayedOverallAssessment(data: VendorReputationView): VendorReputationView['overallAssessment'] {
    const snapshot = this.preVerifyPresentation();
    return snapshot ? snapshot.overallAssessment : data.overallAssessment || null;
  }
  hasVerifiedStatus(cert: VendorReputationCertificationResolution): boolean { return cert.reviewerSuppliedStatus !== null && cert.reviewerSuppliedStatus !== undefined; }
  certification(data: VendorReputationView, key: 'soc2TypeIi' | 'iso27001'): VendorReputationCertificationResolution | null {
    const resolved = data.certifications?.[key] || data.hitl_review?.[key];
    if (resolved) return resolved;
    const review = data.hitl_review;
    if (!review) return null;
    const isSoc2 = key === 'soc2TypeIi';
    const autoStatus = isSoc2 ? review.soc2_auto_status : review.iso27001_auto_status;
    const reviewerStatus = isSoc2 ? review.soc2_reviewer_status ?? null : review.iso27001_reviewer_status ?? null;
    return {
      autoStatus,
      autoEvidenceText: isSoc2 ? review.soc2_auto_evidence_text || null : null,
      autoConfidence: null,
      reviewerSuppliedStatus: null,
      reviewerSuppliedEvidenceText: null,
      reviewerSuppliedConfidence: null,
      reviewerSuppliedLimitations: [],
      reviewerStatus,
      effectiveStatus: autoStatus,
      effectiveResolvedFrom: 'agent_discovered',
      effectiveLimitations: []
    };
  }
  verifiedStatus(cert: VendorReputationCertificationResolution): VendorCertificationStatus | null { return cert.reviewerSuppliedStatus ?? null; }
  verifiedStatusLabel(cert: VendorReputationCertificationResolution): string { return cert.reviewerSuppliedStatus ?? 'Not verified'; }
  verifiedResultText(cert: VendorReputationCertificationResolution): string {
    if (cert.reviewerSuppliedStatus === null || cert.reviewerSuppliedStatus === undefined) return 'Not verified yet.';
    if (this.hasVerificationFailure(cert)) return 'Could not verify the supplied page.';
    return cert.reviewerSuppliedEvidenceText || (cert.reviewerSuppliedStatus === 'Unknown' ? 'The supplied page was inconclusive.' : 'Verified from the supplied page.');
  }
  hasVerificationFailure(cert: VendorReputationCertificationResolution): boolean {
    return (cert.reviewerSuppliedLimitations || []).some(limitation => {
      const value = typeof limitation === 'string' ? limitation : JSON.stringify(limitation);
      return ['no_usable_text', 'text_below_minimum_length', 'unsupported_content_type'].some(code => value?.toLowerCase().includes(code));
    });
  }
  limitationsText(...groups: unknown[][]): string { return groups.flat().map(String).join(' '); }
  private normalizedTrustCenterUrls(): string[] { return this.trustCenterUrls().map(url => url.trim()).filter(Boolean); }

  private populateReview(report: VendorReputationView): void {
    const review = report.hitl_review;
    // The legacy single-URL snapshot is not a complete multi-URL history.
    this.trustCenterUrls.set(['']);
    const soc2 = this.certification(report, 'soc2TypeIi');
    const iso27001 = this.certification(report, 'iso27001');
    const soc2ReviewerStatus = soc2?.reviewerStatus ?? review?.soc2_reviewer_status ?? null;
    const iso27001ReviewerStatus = iso27001?.reviewerStatus ?? review?.iso27001_reviewer_status ?? null;
    this.soc2Status.set(soc2ReviewerStatus);
    this.iso27001Status.set(iso27001ReviewerStatus);
    this.soc2Decision.set(this.defaultDecision(soc2, soc2ReviewerStatus));
    this.iso27001Decision.set(this.defaultDecision(iso27001, iso27001ReviewerStatus));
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
      if (['failed', 'cancelled'].includes(current.status)) {
        this.failSavedReviewRefresh();
        this.failVerification();
      }
      this.loadJobData(current.job_id);
      return;
    }
    this.loading.set(false);
    this.failSavedReviewRefresh();
    this.failVerification();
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
    }).pipe(takeUntil(this.destroy$), finalize(() => { this.loading.set(false); this.finishVerification(); })).subscribe({
      next: data => {
        this.report.set(data.report);
        this.liveEvidence.set(data.evidence);
        this.populateReview(data.report);
        this.clearSavedReviewPresentation();
      },
      error: () => {
        this.failSavedReviewRefresh();
        this.failVerification();
        this.error.set('Vendor reputation report data could not be loaded. Please try again.');
      }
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

  private capturePreVerifyPresentation(): void {
    const report = this.report();
    if (!report) return;
    if (this.preVerifyPresentation()) {
      this.verifyAttemptCreatedSnapshot = false;
      return;
    }
    this.preVerifyPresentation.set({
      soc2TypeIi: this.displayedCertificationStatus(report, 'soc2TypeIi'),
      iso27001: this.displayedCertificationStatus(report, 'iso27001'),
      overallAssessment: this.displayedOverallAssessment(report)
    });
    this.verifyAttemptCreatedSnapshot = true;
  }

  private clearSavedReviewPresentation(): void {
    if (!this.awaitingSavedReviewRefresh()) return;
    this.preVerifyPresentation.set(null);
    this.awaitingSavedReviewRefresh.set(false);
  }

  private finishVerification(): void {
    if (!this.verifyingTrustCenter()) return;
    this.verifyingTrustCenter.set(false);
    this.verifyAttemptCreatedSnapshot = false;
  }

  private failVerification(): void {
    if (!this.verifyingTrustCenter()) return;
    this.verifyingTrustCenter.set(false);
    if (this.verifyAttemptCreatedSnapshot) this.preVerifyPresentation.set(null);
    this.verifyAttemptCreatedSnapshot = false;
  }

  private failSavedReviewRefresh(): void {
    if (this.awaitingSavedReviewRefresh()) this.awaitingSavedReviewRefresh.set(false);
  }

  private toReviewerDecision(value: string): ReviewerDecision {
    if (value === 'keep_ai' || value === 'use_verified' || this.reviewerStatuses.includes(value as VendorCertificationStatus)) return value as ReviewerDecision;
    return 'keep_ai';
  }

  private isExplicitStatus(decision: ReviewerDecision): decision is VendorCertificationStatus { return this.reviewerStatuses.includes(decision as VendorCertificationStatus); }

  private defaultDecision(cert: VendorReputationCertificationResolution | null, reviewerStatus: VendorCertificationStatus | null): ReviewerDecision {
    if (reviewerStatus) return reviewerStatus;
    if (!cert || cert.reviewerSuppliedStatus === null || cert.reviewerSuppliedStatus === undefined) return 'keep_ai';
    if (this.hasVerificationFailure(cert)) return 'keep_ai';
    if (cert.reviewerSuppliedStatus === 'Unknown' && ['Available', 'Under NDA'].includes(cert.autoStatus)) return 'keep_ai';
    return 'use_verified';
  }

  private reviewerStatusFor(key: 'soc2TypeIi' | 'iso27001', decision: ReviewerDecision, fallback: VendorCertificationStatus | null): VendorCertificationStatus | null {
    if (decision === 'use_verified') return null;
    if (decision === 'keep_ai') return this.certification(this.report()!, key)?.autoStatus || fallback;
    return decision;
  }

  private toLiveEvidence(group: string, item: VendorReputationLiveEvidenceItem): DisplayEvidence {
    return { id: item.id, group, title: item.title || item.evidence_label || item.source_system, url: item.source_url || null, text: item.evidence_text || null, confidence: item.confidence || null };
  }

  private toReportEvidence(item: VendorReputationEvidenceItem): DisplayEvidence {
    return { id: item.id, group: item.stream_type || item.source_system, title: item.source_title || item.evidence_label || item.source_system, url: item.source_url || null, text: item.evidence_text || item.claim || null, confidence: item.confidence || null };
  }
}
