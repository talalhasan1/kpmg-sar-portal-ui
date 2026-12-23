import { Component, ElementRef, HostListener, OnDestroy, ViewChild, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { EntraAuthService } from './auth/entra-auth.service';
import { Router } from '@angular/router';
import { Subject, catchError, debounceTime, distinctUntilChanged, filter, of, switchMap, takeUntil, tap } from 'rxjs';
import { SarApiService } from './api/sar-api.service';
import { ApiErrorNotificationService } from './api/api-error-notification.service';
import { DashboardSarRequest } from './api/api.models';
import { ThemeService } from './theme.service';

@Component({
  selector: 'sar-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <header class="topbar">
      <a routerLink="/workspace" class="brand">
        <img class="brand-logo" src="https://kpmg.com/content/dam/kpmgsites/uk/images/logo.svg" alt="KPMG" />
        <span>SAR</span>
      </a>

      <nav>
        <a routerLink="/workspace" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">Workspace</a>
        @if (auth.isAdmin()) { <a routerLink="/settings/questionnaires" routerLinkActive="active">Settings</a> }
      </nav>

      <div #globalSearch class="global-search" [class.is-open]="globalSearchOpen()">
        <span aria-hidden="true">⌕</span>
        <input type="search" placeholder="Search SARs, vendors, products…" aria-label="Global SAR search" (input)="search(($any($event.target)).value)" (focus)="globalSearchOpen.set(true)" (keydown.escape)="clearSearch()" />
        @if (globalSearchLoading()) { <i class="global-search-loader"></i> }
        @if (globalSearchOpen()) {
          <div class="global-search-results" role="listbox">
            <p class="global-search-group">QUICK ACTIONS</p>
            @if (auth.canCreateSar()) { <button type="button" class="global-search-action" role="option" (click)="createNewSar()"><strong>＋ Create new SAR</strong><span>Start a security assessment request</span></button> }
            @if (globalSearchQuery().length >= 2) { <p class="global-search-group">SAR RESULTS</p> }
            @if (globalSearchError()) { <p class="global-search-empty">{{ globalSearchError() }}</p> }
            @if (globalSearchQuery().length >= 2 && !globalSearchLoading() && !globalSearchError() && !globalResults().length) { <p class="global-search-empty">No matching SAR requests found.</p> }
            @for (result of globalResults(); track result.sarId) {
              <button type="button" role="option" (click)="openSearchResult(result)"><strong>{{ result.sarId }}</strong><span>{{ result.vendor || 'No vendor' }} · {{ result.product }}</span><small>{{ result.status.replaceAll('_', ' ') }} · {{ result.risk }} risk</small></button>
            }
          </div>
        }
      </div>

      <button class="theme-toggle" type="button" [attr.aria-label]="theme.theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'" [title]="theme.theme() === 'dark' ? 'Light theme' : 'Dark theme'" (click)="theme.toggle()">{{ theme.theme() === 'dark' ? '☀' : '◐' }}</button>

      @if (auth.isAuthenticated()) {
        <div class="user-session"><span class="user-session-name">{{ auth.userName() }}</span>@if (auth.roles().length) { <span class="user-session-role">{{ auth.roles()[0] }}</span> }</div>
      }
      <button class="avatar" type="button" [class.sign-out-avatar]="auth.isAuthenticated()" [attr.aria-label]="auth.isAuthenticated() ? 'Sign out' : 'Developer session'" [attr.data-tooltip]="auth.isAuthenticated() ? 'Sign out' : null" [title]="auth.isAuthenticated() ? 'Sign out' : 'Developer session'" (click)="signOut()">{{ auth.isAuthenticated() ? auth.userInitials() : 'DV' }}</button>
    </header>

    @if (apiErrorNotification.message()) {
      <div class="api-error-alert" role="alert">
        <span>{{ apiErrorNotification.message() }}</span>
        <button type="button" aria-label="Dismiss error" (click)="apiErrorNotification.clear()">×</button>
      </div>
    }

    <main>
      <router-outlet />
    </main>

    @if (showScrollTop()) {
      <button type="button" class="scroll-top-button" aria-label="Scroll to top" title="Scroll to top" (click)="scrollToTop()"><span aria-hidden="true">↑</span><b>Top</b></button>
    }
  `
})
export class AppComponent implements OnDestroy {
  @ViewChild('globalSearch') private globalSearchElement?: ElementRef<HTMLElement>;
  readonly auth = inject(EntraAuthService);
  readonly theme = inject(ThemeService);
  private readonly api = inject(SarApiService);
  readonly apiErrorNotification = inject(ApiErrorNotificationService);
  private readonly router = inject(Router);
  private readonly searchTerms = new Subject<string>();
  private readonly destroyed = new Subject<void>();
  readonly globalResults = signal<DashboardSarRequest[]>([]);
  readonly globalSearchOpen = signal(false);
  readonly globalSearchLoading = signal(false);
  readonly globalSearchError = signal('');
  readonly globalSearchQuery = signal('');
  readonly showScrollTop = signal(false);
  constructor() {
    this.router.events.pipe(
      filter(event => event instanceof NavigationStart),
      takeUntil(this.destroyed)
    ).subscribe(() => this.apiErrorNotification.clearForNavigation());
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError),
      takeUntil(this.destroyed)
    ).subscribe(() => this.apiErrorNotification.finishNavigation());

    this.searchTerms.pipe(
      debounceTime(260), distinctUntilChanged(),
      tap(() => { this.globalSearchLoading.set(true); this.globalSearchError.set(''); this.globalSearchOpen.set(true); }),
      switchMap(search => this.api.getDashboardSarRequests({ search, page: 1, pageSize: 6 }).pipe(catchError(() => { this.globalSearchError.set('Search is temporarily unavailable.'); return of({ items: [] } as { items: DashboardSarRequest[] }); }))),
      takeUntil(this.destroyed)
    ).subscribe(response => { this.globalResults.set(response.items); this.globalSearchLoading.set(false); });
  }
  search(value: string): void { const term = value.trim(); this.globalSearchQuery.set(term); this.globalSearchOpen.set(true); if (term.length < 2) { this.globalResults.set([]); this.globalSearchError.set(''); this.globalSearchLoading.set(false); return; } this.searchTerms.next(term); }
  clearSearch(): void { this.globalResults.set([]); this.globalSearchQuery.set(''); this.globalSearchError.set(''); this.globalSearchLoading.set(false); this.globalSearchOpen.set(false); }
  openSearchResult(result: DashboardSarRequest): void { this.clearSearch(); this.router.navigate(['/sar', result.sarId]); }
  createNewSar(): void { this.clearSearch(); this.router.navigate(['/assessment/new']); }
  signOut(): void { if (this.auth.isAuthenticated()) this.auth.signOut(); }
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target;
    if (this.globalSearchOpen() && target instanceof Node && !this.globalSearchElement?.nativeElement.contains(target)) this.clearSearch();
  }
  @HostListener('window:scroll')
  onWindowScroll(): void { this.showScrollTop.set(window.scrollY > 480); }
  scrollToTop(): void { window.scrollTo({ top: 0, behavior: 'smooth' }); }
  ngOnDestroy(): void { this.destroyed.next(); this.destroyed.complete(); }
}
