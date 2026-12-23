import { Component, DestroyRef, OnInit, computed, inject, signal, ChangeDetectionStrategy } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Router, RouterLink } from "@angular/router";
import { finalize, forkJoin, timer } from "rxjs";

import { SarApiService } from "../api/sar-api.service";
import { EntraAuthService } from '../auth/entra-auth.service';
import {
  DashboardFilterOptions,
  DashboardRisk,
  DashboardSarRequest,
  DashboardSarRequestFilters,
  DashboardStatus,
  DashboardSummaryBucket,
  DashboardSummary,
} from "../api/api.models";

type SortKey =
  | "sarId"
  | "vendor"
  | "product"
  | "assignedTo"
  | "createdAt"
  | "status"
  | "risk"
  | "progressPercent";

type StageTone = "info" | "warning" | "success" | "danger" | "neutral";
type StageMeta = { label: string; tone: StageTone; live?: boolean };
const STAGE_META: Record<string, Omit<StageMeta, "tone"> & { tone?: StageTone }> = {
  INTAKE_SAVED: { label: "Intake saved", tone: "neutral" },
  INTAKE_COMPLETED: { label: "Intake complete", tone: "info" },
  CHECKLIST_GENERATION_IN_PROGRESS: { label: "Generating checklist", tone: "info", live: true },
  AWAITING_CHECKLIST_REVIEW: { label: "Awaiting checklist review", tone: "warning" },
  PARALLEL_ENRICHMENT_IN_PROGRESS: { label: "Enrichment in progress", tone: "info", live: true },
  REPORT_GENERATION_IN_PROGRESS: { label: "Generating report", tone: "info", live: true },
  COMPLETED: { label: "Completed", tone: "success" },
  COMPLETED_WITH_LIMITATIONS: { label: "Completed with limitations", tone: "warning" },
  FAILED: { label: "Requires attention", tone: "danger" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

@Component({
  selector: "sar-workspace",
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <section class="page-heading workspace-heading">
      <div class="workspace-title-block workspace-welcome">
        <p class="eyebrow">SECURITY ASSESSMENT REQUESTS</p>
        <h1>{{ greeting() }}@if (auth.displayName()) {, {{ auth.displayName() }}}</h1>
        <div class="workspace-header-actions">
        @if (auth.canCreateSar()) {
          <a routerLink="/assessment/new" class="button primary create-request">+ Create request</a>
        }
        </div>
      </div>

      <section class="workspace-snapshot" aria-label="Operational snapshot">
        <header>
          <span>Operational snapshot</span>
          <strong>{{ summary().sarRequestsReceived }} total requests</strong>
        </header>
        <div class="snapshot-metrics">
          <button type="button" class="snapshot-metric pending" (click)="applyPendingFilter()" aria-label="Show {{ summary().pending }} pending requests">
            <span>Pending</span><strong>{{ summary().pending }}</strong>
          </button>
          <button type="button" class="snapshot-metric assigned" (click)="applyAssignedToMeFilter()" aria-label="Show {{ summary().assignedToMe }} requests assigned to you">
            <span>Assigned to you</span><strong>{{ summary().assignedToMe }}</strong>
          </button>
          <button type="button" class="snapshot-metric high-risk" (click)="applyHighRiskFilter()" aria-label="Show {{ summary().highRisk }} high-risk requests">
            <span>High risk</span><strong>{{ summary().highRisk }}</strong>
          </button>
          <button type="button" class="snapshot-metric completed" (click)="applyCompletedThisMonthFilter()" aria-label="Show {{ summary().completedThisMonth }} assessments completed this month">
            <span>Completed this month</span><strong>{{ summary().completedThisMonth }}</strong>
          </button>
        </div>
      </section>
    </section>

    <section class="card request-list-card">
      <div class="request-toolbar">
        <label class="search request-search"
          ><span aria-hidden="true" class="search-icon">⌕</span
          ><input
            aria-label="Search assessments"
            [value]="filters().search || ''"
            placeholder="Search by SAR ID, vendor, product or assessment"
            (input)="onSearch($any($event.target).value)"
        /></label>
        <label class="toolbar-select"><span>Status</span><select [value]="filters().status || ''" (change)="updateFilter('status', $any($event.target).value)"><option value="">All</option>@for (status of filterOptions().statuses; track status.value) { <option [value]="status.value">{{ status.label }}</option> }</select></label>
        <label class="toolbar-select"><span>Risk</span><select [value]="filters().risk || ''" (change)="updateFilter('risk', $any($event.target).value)"><option value="">All</option>@for (risk of filterOptions().risks; track risk.value) { <option [value]="risk.value">{{ risk.label }}</option> }</select></label>
        <button
          type="button"
          class="refresh-list-button"
          (click)="refresh()"
          [disabled]="loading()"
          aria-label="Refresh requests"
          title="Refresh requests"
        ><span aria-hidden="true">&#8635;</span></button>
        <button
          type="button"
          class="filter-toggle"
          (click)="filtersOpen.set(!filtersOpen())"
          [class.active]="hasActiveFilters()"
          [attr.aria-expanded]="filtersOpen()"
          aria-controls="workspace-filters"
        >
          <span class="filter-icon">☷</span> Filters
          @if (hasActiveFilters()) {
            <b>Active</b>
          }
          <span class="filter-caret">{{ filtersOpen() ? "−" : "+" }}</span>
        </button>
        @if (hasActiveFilters()) {
          <button
            class="text-link clear-filters toolbar-clear-filters"
            type="button"
            (click)="clearFilters()"
          >
            Clear
          </button>
        }
      </div>

      @if (filtersOpen()) {
        <div class="filter-panel" id="workspace-filters">
          @if (summaryBucketLabel()) {
            <div class="filter-quick-view" role="status">
              <span>Quick view: <strong>{{ summaryBucketLabel() }}</strong></span>
              <button type="button" (click)="clearFilters()">Clear</button>
            </div>
          }
          <label
            >Vendor<select
              [value]="filters().vendor || ''"
              (change)="updateFilter('vendor', $any($event.target).value)"
            >
              <option value="">All vendors</option>
              @for (vendor of filterOptions().vendors; track vendor) {
                <option [value]="vendor">{{ vendor }}</option>
              }
            </select></label
          >
          <label
            >Product<select
              [value]="filters().product || ''"
              (change)="updateFilter('product', $any($event.target).value)"
            >
              <option value="">All products</option>
              @for (product of filterOptions().products; track product) {
                <option [value]="product">{{ product }}</option>
              }
            </select></label
          >
          <label
            >Assignee<select
              [value]="filters().assigneeUserId || ''"
              (change)="
                updateFilter('assigneeUserId', $any($event.target).value)
              "
            >
              <option value="">All assignees</option>
              @for (
                assignee of filterOptions().assignees;
                track assignee.userId
              ) {
                <option [value]="assignee.userId">
                  {{ assignee.username }}
                </option>
              }
            </select></label
          >
          <label
            >From date<input
              type="date"
              [value]="filters().fromDate || ''"
              (change)="updateFilter('fromDate', $any($event.target).value)"
          /></label>
          <label
            >To date<input
              type="date"
              [value]="filters().toDate || ''"
              (change)="updateFilter('toDate', $any($event.target).value)"
          /></label>
        </div>
      }

      @if (error()) {
        <div class="workspace-error">{{ error() }}</div>
      }

      <div
        class="table-wrap"
        [class.table-loading]="loading()"
        tabindex="0"
        aria-label="Security assessment request register. Scroll horizontally to view all columns."
      >
        <table>
          <colgroup>
            <col class="request-col-request" />
            <col class="request-col-stage" />
            <col class="request-col-risk" />
            <col class="request-col-owner" />
          <col class="request-col-progress" />
          </colgroup>
          <caption class="visually-hidden">
            Security assessment requests. Select a column heading to sort the register.
          </caption>
          <thead>
            <tr>
              <th [attr.aria-sort]="sortAria('sarId')">
                <button type="button" (click)="sortBy('sarId')">
                  Request <span [class]="sortClass('sarId')"></span>
                </button>
              </th>
              <th>Stage</th>
              <th [attr.aria-sort]="sortAria('risk')">
                <button type="button" (click)="sortBy('risk')">
                  Risk <span [class]="sortClass('risk')"></span>
                </button>
              </th>
              <th [attr.aria-sort]="sortAria('assignedTo')">
                <button type="button" (click)="sortBy('assignedTo')">
                  Owner <span [class]="sortClass('assignedTo')"></span>
                </button>
              </th>
              <th [attr.aria-sort]="sortAria('progressPercent')">
                <button type="button" (click)="sortBy('progressPercent')">
                  Progress <span [class]="sortClass('progressPercent')"></span>
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            @if (loading() && !rows().length) {
              <tr>
                <td colspan="5" class="table-state">
                  <span class="small-loader"></span> Loading requests…
                </td>
              </tr>
            } @else if (!rows().length) {
              <tr>
                <td colspan="5" class="table-state">
                  No security assessment requests match these filters.
                </td>
              </tr>
            } @else {
              @for (row of sortedRows(); track row.sarId) {
                <tr class="request-row" tabindex="0" (click)="openRequest(row.sarId)" (keydown.enter)="openRequest(row.sarId)" (keydown.space)="openRequest(row.sarId); $event.preventDefault()">
                  <td>
                    <div class="request-identity">
                      <span class="vendor-avatar" aria-hidden="true">{{ vendorInitial(row) }}</span>
                      <div>
                        <strong>{{ row.product || "Uncategorized" }}</strong>
                        <small>{{ row.vendor || "Uncategorized" }} · {{ displaySarReference(row) }} @if (isSynthetic(row)) { <em>Test</em> }</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span class="stage-pill" [class]="'tone-' + stageMeta(row).tone"><i [class.live]="stageMeta(row).live" aria-hidden="true"></i>{{ stageMeta(row).label }}</span>
                    <small class="stage-detail">{{ row.access || "Restricted access" }} · {{ row.category || "Uncategorized" }}</small>
                    <small class="due-date" [class]="dueMeta(row).tone" [title]="exactDate(row.dueAt)">{{ dueMeta(row).label }}</small>
                  </td>
                  <td>
                    <div class="risk-score" [class]="row.risk"><strong>{{ riskScore(row) }}</strong><span>{{ row.riskScore === null ? "Not scored" : formatRisk(row.risk) }}</span></div>
                  </td>
                  <td>
                    <div class="owner-cell" [title]="row.assignedTo || 'Unassigned'"><span class="owner-avatar">{{ ownerInitials(row.assignedTo) }}</span><div><strong>{{ ownerName(row.assignedTo) }}</strong><small [title]="exactDate(row.createdAt)">Created {{ relativeDate(row.createdAt) }}</small></div></div>
                  </td>
                  <td>
                    <div class="step-progress" [attr.aria-label]="'Progress ' + (row.progressPercent ?? 0) + ' percent'"><div><span [style.width.%]="row.progressPercent ?? 0"></span></div><strong>{{ row.progressPercent ?? 0 }}%</strong></div>
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>

      <footer class="pagination">
        <span
          >Showing {{ rangeStart() }}–{{ rangeEnd() }} of
          {{ totalRecords() }}</span
        >
        <div>
          <label aria-label="Rows per page"
            ><select
              [value]="filters().pageSize"
              (change)="changePageSize($any($event.target).value)"
            >
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="50">50</option>
            </select></label
          ><button
            type="button"
            class="page-button"
            [disabled]="loading() || filters().page === 1"
            (click)="goToPage(filters().page - 1)"
          >
            Previous</button
          ><span class="page-count"
            >Page {{ filters().page }} of {{ totalPages() }}</span
          ><button
            type="button"
            class="page-button"
            [disabled]="loading() || filters().page >= totalPages()"
            (click)="goToPage(filters().page + 1)"
          >
            Next
          </button>
        </div>
      </footer>
    </section>
  `,
})
export class WorkspaceComponent implements OnInit {
  private readonly api = inject(SarApiService);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(EntraAuthService);
  private readonly router = inject(Router);
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private requestVersion = 0;

  readonly loading = signal(false);
  readonly error = signal("");
  readonly filtersOpen = signal(false);
  readonly summary = signal<DashboardSummary>({
    sarRequestsReceived: 0,
    receivedToday: 0,
    processed: 0,
    pending: 0,
    assignedToMe: 0,
    highRisk: 0,
    completedThisMonth: 0,
  });
  readonly filterOptions = signal<DashboardFilterOptions>({
    vendors: [],
    products: [],
    statuses: [],
    assignees: [],
    risks: [],
  });
  readonly rows = signal<DashboardSarRequest[]>([]);
  readonly totalRecords = signal(0);
  readonly totalPages = signal(1);
  readonly filters = signal<DashboardSarRequestFilters>({
    search: '',
    page: 1,
    pageSize: 20,
  });
  readonly sortKey = signal<SortKey>("createdAt");
  readonly sortDirection = signal<"asc" | "desc">("desc");

  readonly sortedRows = computed(() =>
    [...this.rows()].sort((left, right) => {
      const key = this.sortKey();
      const a = this.sortValue(left, key);
      const b = this.sortValue(right, key);
      const comparison =
        typeof a === "number" && typeof b === "number"
          ? a - b
          : String(a).localeCompare(String(b));
      return this.sortDirection() === "asc" ? comparison : -comparison;
    }),
  );
  readonly rangeStart = computed(() =>
    this.totalRecords()
      ? (this.filters().page - 1) * this.filters().pageSize + 1
      : 0,
  );
  readonly rangeEnd = computed(() =>
    Math.min(
      this.filters().page * this.filters().pageSize,
      this.totalRecords(),
    ),
  );
  readonly hasActiveFilters = computed(() =>
    Object.entries(this.filters()).some(
      ([key, value]) => !["page", "pageSize"].includes(key) && Boolean(value),
    ),
  );
  readonly summaryBucketLabel = computed(() => {
    switch (this.filters().summaryBucket) {
      case 'pending': return 'Pending';
      case 'assigned_to_me': return 'Assigned to me';
      case 'high_risk': return 'High risk';
      case 'completed_this_month': return 'Completed this month';
      default: return '';
    }
  });
  ngOnInit(): void {
    // The request register is the primary content, so never wait for cards or filter metadata.
    this.loadRequests();
    forkJoin({
      summary: this.api.getDashboardSummary(),
      filterOptions: this.api.getDashboardFilterOptions(),
    }).subscribe({
      next: (data) => {
        this.summary.set(data.summary);
        this.filterOptions.set(data.filterOptions);
      },
      error: () =>
        this.error.set(
          "Dashboard summary and filter options could not be loaded. The request register remains available.",
        ),
    });
    timer(30000, 30000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.rows().some(row => this.stageMeta(row).live)) this.loadRequests(true, true);
    });
  }

  refresh(): void {
    this.loadRequests(true);
  }
  onSearch(value: string): void {
    window.clearTimeout(this.searchTimer);
    this.searchTimer = window.setTimeout(
      () => this.updateFilters({ search: value.trim(), page: 1 }),
      300,
    );
  }
  updateFilter(key: keyof DashboardSarRequestFilters, value: string): void {
    this.updateFilters({ [key]: value.trim(), summaryBucket: undefined, page: 1 });
  }
  setStatus(status: DashboardStatus): void {
    this.filtersOpen.set(true);
    this.updateFilters({ status, summaryBucket: undefined, page: 1 });
  }
  showAllRequests(): void { this.clearFilters(); }
  applySummaryBucket(bucket: DashboardSummaryBucket): void {
    this.filtersOpen.set(true);
    this.filters.set({
      search: '',
      summaryBucket: bucket,
      page: 1,
      pageSize: this.filters().pageSize,
    });
    this.loadRequests();
  }
  applyPendingFilter(): void {
    this.applySummaryBucket('pending');
  }
  applyHighRiskFilter(): void {
    this.applySummaryBucket('high_risk');
  }

  applyAssignedToMeFilter(): void {
    this.applySummaryBucket('assigned_to_me');
  }
  applyCompletedThisMonthFilter(): void {
    this.applySummaryBucket('completed_this_month');
  }
  clearFilters(): void {
    window.clearTimeout(this.searchTimer);
    this.filters.set({ search: "", page: 1, pageSize: this.filters().pageSize });
    this.loadRequests();
  }
  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) this.updateFilters({ page });
  }
  changePageSize(value: string): void {
    this.updateFilters({ page: 1, pageSize: Number(value) });
  }
  openRequest(sarId: string): void {
    this.router.navigate(["/sar", sarId]);
  }
  sortBy(key: SortKey): void {
    if (this.sortKey() === key)
      this.sortDirection.set(this.sortDirection() === "asc" ? "desc" : "asc");
    else {
      this.sortKey.set(key);
      this.sortDirection.set("asc");
    }
  }
  sortClass(key: SortKey): string {
    return this.sortKey() === key
      ? `sort-indicator ${this.sortDirection()}`
      : "sort-indicator";
  }
  sortAria(key: SortKey): "ascending" | "descending" | "none" {
    if (this.sortKey() !== key) return "none";
    return this.sortDirection() === "asc" ? "ascending" : "descending";
  }
  greeting(): string {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  }

  shortId(id: string): string {
    return id.startsWith("SAR-") ? id : `SAR-${id.slice(0, 8).toUpperCase()}`;
  }
  displaySarReference(row: DashboardSarRequest): string {
    return row.sarReference || this.shortId(row.sarId);
  }
  formatDate(value: string | null): string {
    return value
      ? new Intl.DateTimeFormat("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }).format(new Date(value))
      : "Not set";
  }
  formatStatus(value: DashboardStatus): string {
    if (value === "completed" || value === "completed_with_limitations") return "Completed";
    return value
      .replaceAll("_", " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
  formatAssessment(value: string): string {
    const normalized = value.trim().toLowerCase().replaceAll("_", " ").replace(/\s+/g, " ");
    return normalized === "completed with limitations" || normalized === "completed w/ limits"
      ? "Completed"
      : value;
  }
  formatRisk(value: DashboardRisk): string {
    return value === "not_assessed"
      ? "Not assessed"
      : value.charAt(0).toUpperCase() + value.slice(1);
  }
  stageMeta(row: DashboardSarRequest): StageMeta {
    const configured = row.workflowState ? STAGE_META[row.workflowState] : undefined;
    const tone: StageTone = row.status === 'failed' ? 'danger'
      : row.status === 'completed' || row.status === 'completed_with_limitations' ? 'success'
      : row.status === 'awaiting_review' ? 'warning'
      : configured?.tone || 'neutral';
    return { label: configured?.label || row.assessment || 'Awaiting triage', tone, live: configured?.live };
  }
  riskScore(row: DashboardSarRequest): string { return row.riskScore === null ? '—' : String(Math.round(row.riskScore)); }
  vendorInitial(row: DashboardSarRequest): string { return (row.vendor || row.product || '?').trim().charAt(0).toUpperCase(); }
  isSynthetic(row: DashboardSarRequest): boolean { return (row.sarReference || '').toUpperCase().startsWith('SYNTH-'); }
  ownerName(owner: string | null | undefined): string {
    if (!owner) return 'Unassigned';
    const local = owner.split('@')[0].replace(/[._-]+/g, ' ').trim();
    return local.replace(/\b\w/g, letter => letter.toUpperCase()) || 'Unassigned';
  }
  ownerInitials(owner: string | null | undefined): string {
    const name = this.ownerName(owner);
    return name === 'Unassigned' ? '—' : name.split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase();
  }
  relativeDate(value: string | null): string {
    if (!value) return 'date unavailable';
    const days = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86400000));
    return days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`;
  }
  exactDate(value: string | null): string { return value ? new Date(value).toLocaleString('en-GB') : 'No date available'; }
  dueMeta(row: DashboardSarRequest): { label: string; tone: string } {
    if (!row.dueAt) return { label: 'No due date', tone: 'muted' };
    const days = Math.ceil((new Date(row.dueAt).getTime() - Date.now()) / 86400000);
    if (days < 0) return { label: `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} overdue`, tone: 'overdue' };
    if (days === 0) return { label: 'Due today', tone: 'urgent' };
    return { label: `Due in ${days} day${days === 1 ? '' : 's'}`, tone: days <= 2 ? 'urgent' : 'muted' };
  }

  private updateFilters(changes: Partial<DashboardSarRequestFilters>): void {
    this.filters.set({ ...this.filters(), ...changes });
    this.loadRequests();
  }
  private loadRequests(refreshSummary = false, silent = false): void {
    const requestVersion = ++this.requestVersion;
    if (!silent) this.loading.set(true);
    this.error.set("");
    if (refreshSummary)
      this.api
        .getDashboardSummary()
        .subscribe({ next: (summary) => this.summary.set(summary) });
    this.api
      .getDashboardSarRequests(this.filters())
      .pipe(finalize(() => {
        if (!silent && requestVersion === this.requestVersion) this.loading.set(false);
      }))
      .subscribe({
        next: (page) => {
          if (requestVersion !== this.requestVersion) return;
          this.rows.set(page.items ?? []);
          this.totalRecords.set(page.totalRecords);
          this.totalPages.set(Math.max(page.totalPages, 1));
          if (page.page !== this.filters().page)
            this.filters.update((filters) => ({ ...filters, page: page.page }));
        },
        error: () => {
          if (requestVersion !== this.requestVersion) return;
          this.rows.set([]);
          this.totalRecords.set(0);
          this.totalPages.set(1);
          this.error.set(
            "Security assessment requests could not be loaded. Please try again.",
          );
        },
      });
  }
  private sortValue(row: DashboardSarRequest, key: SortKey): string | number {
    const value = row[key];
    if (key === "createdAt")
      return value ? new Date(value as string).getTime() : 0;
    if (key === "progressPercent") return value ?? 0;
    return value ?? "";
  }
}
