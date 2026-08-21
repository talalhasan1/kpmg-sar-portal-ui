import { Component, OnInit, computed, inject, signal } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { finalize, forkJoin } from "rxjs";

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

@Component({
  selector: "sar-workspace",
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="page-heading workspace-heading">
      <div class="workspace-title-block">
        <p class="eyebrow">SECURITY ASSESSMENT REQUESTS</p>
        <h1>Workspace</h1>
        <p class="muted">
          Track requests, ownership, decisions, and evidence from intake to
          closure.
        </p>
      </div>
      <div class="workspace-header-actions">
        <button
          class="my-actions-summary"
          type="button"
          (click)="applyAssignedToMeFilter()"
          aria-label="View your review queue"
        >
          <span class="action-icon">✓</span>
          <span
            ><small>MY ACTIONS</small
            ><strong>{{ summary().assignedToMe }} assigned to you</strong></span
          >
          <span class="action-arrow">→</span>
        </button>
        @if (auth.canCreateSar()) {
          <a routerLink="/assessment/new" class="button primary create-request">+ Create request</a>
        }
      </div>
    </section>

    <section class="dashboard-stats" aria-label="Assessment summary">
      <button type="button" class="dashboard-stat" (click)="showAllRequests()" aria-label="Show all requests">
        <span>Total requests</span
        ><strong>{{ summary().sarRequestsReceived }}</strong
        ><small>{{ summary().receivedToday }} received today</small>
      </button>
      <button type="button" class="dashboard-stat" (click)="applyPendingFilter()" aria-label="Show pending requests">
        <span>Pending</span><strong>{{ summary().pending }}</strong
        ><small class="amber-text">Awaiting progress or review</small>
      </button>
      <button type="button" class="dashboard-stat" (click)="applyAssignedToMeFilter()" aria-label="Show requests awaiting review">
        <span>Assigned to me</span><strong>{{ summary().assignedToMe }}</strong
        ><small>My current work queue</small>
      </button>
      <button type="button" class="dashboard-stat" (click)="applyHighRiskFilter()" aria-label="Show high-risk requests">
        <span>High risk</span><strong>{{ summary().highRisk }}</strong
        ><small class="risk-high-text">Requires focused attention</small>
      </button>
      <button type="button" class="dashboard-stat" (click)="applyCompletedThisMonthFilter()" aria-label="Show requests completed this month">
        <span>Completed this month</span
        ><strong>{{ summary().completedThisMonth }}</strong
        ><small class="green-text">Closed assessments</small>
      </button>
    </section>

    <section class="card request-list-card">
      <div class="list-heading">
        <div>
          <p class="list-kicker">REQUEST REGISTER</p>
          <h2>Security assessment requests</h2>
          <p class="muted">
            {{ totalRecords() }} request{{
              totalRecords() === 1 ? "" : "s"
            }}
            matching the current view.
          </p>
        </div>
        <button
          type="button"
          class="button secondary"
          (click)="refresh()"
          [disabled]="loading()"
        >
          ↻ Refresh
        </button>
      </div>

      <div class="request-toolbar">
        <label class="search request-search"
          ><span aria-hidden="true" class="search-icon">⌕</span
          ><input
            aria-label="Search assessments"
            [value]="filters().search || ''"
            placeholder="Search by SAR ID, vendor, product or assessment"
            (input)="onSearch($any($event.target).value)"
        /></label>
        <button
          type="button"
          class="filter-toggle"
          (click)="filtersOpen.set(!filtersOpen())"
          [class.active]="hasActiveFilters()"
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
        <div class="filter-panel">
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
              @if (selectedVendor(); as selectedVendor) {
                <option [value]="selectedVendor" [selected]="true">{{ selectedVendor }}</option>
              }
              @for (vendor of filterOptions().vendors; track vendor) {
                @if (vendor !== filters().vendor) {
                  <option [value]="vendor">{{ vendor }}</option>
                }
              }
            </select></label
          >
          <label
            >Product<select
              [value]="filters().product || ''"
              (change)="updateFilter('product', $any($event.target).value)"
            >
              <option value="">All products</option>
              @if (selectedProduct(); as selectedProduct) {
                <option [value]="selectedProduct" [selected]="true">{{ selectedProduct }}</option>
              }
              @for (product of filterOptions().products; track product) {
                @if (product !== filters().product) {
                  <option [value]="product">{{ product }}</option>
                }
              }
            </select></label
          >
          <label
            >Status<select
              [value]="filters().status || ''"
              (change)="updateFilter('status', $any($event.target).value)"
            >
              <option value="">All statuses</option>
              @if (selectedStatus(); as selectedStatus) {
                <option [value]="selectedStatus.value" [selected]="true">{{ selectedStatus.label }}</option>
              }
              @for (status of filterOptions().statuses; track status.value) {
                @if (status.value !== filters().status) {
                  <option [value]="status.value">{{ status.label }}</option>
                }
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
              @if (selectedAssignee(); as selectedAssignee) {
                <option [value]="selectedAssignee.userId" [selected]="true">
                  {{ selectedAssignee.username }}
                </option>
              }
              @for (
                assignee of filterOptions().assignees;
                track assignee.userId
              ) {
                @if (assignee.userId !== filters().assigneeUserId) {
                  <option [value]="assignee.userId">
                    {{ assignee.username }}
                  </option>
                }
              }
            </select></label
          >
          <label
            >Risk<select
              [value]="filters().risk || ''"
              (change)="updateFilter('risk', $any($event.target).value)"
            >
              <option value="">All risk levels</option>
              @if (selectedRisk(); as selectedRisk) {
                <option [value]="selectedRisk.value" [selected]="true">{{ selectedRisk.label }}</option>
              }
              @for (risk of filterOptions().risks; track risk.value) {
                @if (risk.value !== filters().risk) {
                  <option [value]="risk.value">{{ risk.label }}</option>
                }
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

      <div class="table-wrap" [class.table-loading]="loading()">
        <table>
          <thead>
            <tr>
              <th>
                <button type="button" (click)="sortBy('sarId')">
                  SAR ID <span [class]="sortClass('sarId')"></span>
                </button>
              </th>
              <th>
                <button type="button" (click)="sortBy('vendor')">
                  Vendor / product <span [class]="sortClass('vendor')"></span>
                </button>
              </th>
              <th>
                <button type="button" (click)="sortBy('assignedTo')">
                  Business owner <span [class]="sortClass('assignedTo')"></span>
                </button>
              </th>
              <th>
                <button type="button" (click)="sortBy('createdAt')">
                  Created <span [class]="sortClass('createdAt')"></span>
                </button>
              </th>
              <th>
                <button type="button" (click)="sortBy('status')">
                  Status <span [class]="sortClass('status')"></span>
                </button>
              </th>
              <th>
                <button type="button" (click)="sortBy('risk')">
                  Risk <span [class]="sortClass('risk')"></span>
                </button>
              </th>
              <th>
                <button type="button" (click)="sortBy('progressPercent')">
                  Progress <span [class]="sortClass('progressPercent')"></span>
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            @if (loading() && !rows().length) {
              <tr>
                <td colspan="7" class="table-state">
                  <span class="small-loader"></span> Loading requests…
                </td>
              </tr>
            } @else if (!rows().length) {
              <tr>
                <td colspan="7" class="table-state">
                  No security assessment requests match these filters.
                </td>
              </tr>
            } @else {
              @for (row of sortedRows(); track row.sarId) {
                <tr class="request-row" tabindex="0" (click)="openRequest(row.sarId)" (keydown.enter)="openRequest(row.sarId)" (keydown.space)="openRequest(row.sarId); $event.preventDefault()">
                  <td>
                    <a [routerLink]="['/sar', row.sarId]" class="id">{{
                      displaySarReference(row)
                    }}</a
                    ><small>{{ formatAssessment(row.assessment) }}</small>
                  </td>
                  <td>
                    <strong>{{ row.vendor || "Not specified" }}</strong
                    ><small>{{ row.product }}</small>
                  </td>
                  <td class="business-owner-cell">
                    {{ row.assignedTo || "Unassigned"
                    }}<small>{{ row.category || row.access || "—" }}</small>
                  </td>
                  <td>{{ formatDate(row.createdAt) }}</td>
                  <td>
                    <span class="badge" [class]="'status-' + row.status">{{
                      formatStatus(row.status)
                    }}</span>
                  </td>
                  <td>
                    <span class="risk" [class]="row.risk"
                      >{{ formatRisk(row.risk) }}
                      @if (row.riskScore !== null) {
                        <small>{{ displayRiskScore(row.riskScore) }}%</small>
                      }
                    </span>
                  </td>
                  <td>
                    <div class="progress-cell">
                      <span>{{ row.progressPercent ?? 0 }}%</span
                      ><i><b [style.width.%]="row.progressPercent ?? 0"></b></i>
                    </div>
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
  readonly selectedVendor = computed(() => this.filters().vendor || null);
  readonly selectedProduct = computed(() => this.filters().product || null);
  readonly selectedStatus = computed(() => {
    const value = this.filters().status;
    if (!value) return null;
    return this.filterOptions().statuses.find((status) => status.value === value)
      ?? { value, label: this.formatStatus(value) };
  });
  readonly selectedRisk = computed(() => {
    const value = this.filters().risk;
    if (!value) return null;
    return this.filterOptions().risks.find((risk) => risk.value === value)
      ?? { value, label: this.formatRisk(value) };
  });
  readonly selectedAssignee = computed(() => {
    const assigneeUserId = this.filters().assigneeUserId;
    if (!assigneeUserId) return null;

    const filterOption = this.filterOptions().assignees.find(
      (assignee) => assignee.userId === assigneeUserId,
    );
    if (filterOption) return filterOption;

    const matchingRow = this.rows().find(
      (row) => row.assigneeUserId === assigneeUserId,
    );
    return {
      userId: assigneeUserId,
      username: matchingRow?.assignedTo || 'Selected assignee',
    };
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
  displayRiskScore(score: number): number {
    const whole = Math.floor(score);
    return score - whole < 0.5 ? whole : Math.ceil(score);
  }

  private updateFilters(changes: Partial<DashboardSarRequestFilters>): void {
    this.filters.set({ ...this.filters(), ...changes });
    this.loadRequests();
  }
  private loadRequests(refreshSummary = false): void {
    const requestVersion = ++this.requestVersion;
    this.loading.set(true);
    this.error.set("");
    if (refreshSummary)
      this.api
        .getDashboardSummary()
        .subscribe({ next: (summary) => this.summary.set(summary) });
    this.api
      .getDashboardSarRequests(this.filters())
      .pipe(finalize(() => {
        if (requestVersion === this.requestVersion) this.loading.set(false);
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
