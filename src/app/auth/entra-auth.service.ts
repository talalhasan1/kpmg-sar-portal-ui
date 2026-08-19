import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AccountInfo, PublicClientApplication } from '@azure/msal-browser';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { CurrentUserProfile } from '../api/api.models';
import { SarApiService } from '../api/sar-api.service';

type Claims = Record<string, unknown>;

@Injectable({ providedIn: 'root' })
export class EntraAuthService {
  private readonly api = inject(SarApiService);
  private readonly router = inject(Router);
  private readonly enabled = environment.enableEntraAuth;
  private readonly idleSessionTimeoutMs = environment.idleSessionTimeoutMs;
  private readonly sessionActivityEvents = ['click', 'keydown', 'pointerdown', 'scroll', 'touchstart'] as const;
  private idleSessionTimer: ReturnType<typeof window.setTimeout> | null = null;
  private sessionEnding = false;
  private readonly configured = this.enabled && Boolean(environment.msal.clientId && environment.msal.authority);
  private readonly client = this.configured ? new PublicClientApplication({
    auth: {
      clientId: environment.msal.clientId,
      authority: environment.msal.authority,
      redirectUri: environment.msal.redirectUri || window.location.origin
    },
    cache: { cacheLocation: 'sessionStorage' }
  }) : null;

  readonly ready = signal(false);
  readonly account = signal<AccountInfo | null>(null);
  readonly profile = signal<CurrentUserProfile | null>(null);
  readonly profileError = signal('');
  readonly roles = computed(() => this.enabled ? this.claimRoles(this.account()) : this.profile()?.role ? [this.profile()!.role] : []);
  readonly userId = computed(() => this.enabled ? this.claimUserId(this.account()) : this.profile()?.userId || null);
  readonly isAdmin = computed(() => this.roles().includes('sar.admin'));
  readonly isAuthenticated = computed(() => this.enabled ? !!this.account() : !!this.profile());
  readonly isEnabled = () => this.enabled;
  readonly isConfigured = () => this.configured;
  readonly userName = computed(() => this.enabled ? this.account()?.name || this.account()?.username || 'User' : this.profile()?.username || 'User');
  readonly userInitials = computed(() => this.userName().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'U');

  async initialize(): Promise<void> {
    if (this.ready()) return;
    if (!this.enabled) {
      try {
        this.profile.set(await firstValueFrom(this.api.getCurrentUser()));
      } catch {
        this.profile.set(null);
        this.profileError.set('Your user profile could not be loaded. Actions are unavailable until it can be retrieved.');
      }
      this.ready.set(true);
      return;
    }
    if (!this.client) { this.ready.set(true); return; }
    await this.client.initialize();
    const result = await this.client.handleRedirectPromise();
    const account = result?.account || this.client.getActiveAccount() || this.client.getAllAccounts()[0] || null;
    if (account) this.client.setActiveAccount(account);
    this.account.set(account);
    if (account) this.startIdleSessionTimeout();
    this.ready.set(true);
  }

  async signIn(returnUrl = '/workspace'): Promise<void> {
    if (!this.client) return;
    sessionStorage.setItem('sar.auth.returnUrl', returnUrl);
    await this.client.loginRedirect({
      scopes: environment.apiScopes.length ? environment.apiScopes : ['openid', 'profile'],
      redirectStartPage: window.location.href
    });
  }

  async signOut(): Promise<void> {
    if (!this.client || !this.account()) return;
    await this.client.logoutRedirect({ account: this.account(), postLogoutRedirectUri: window.location.origin });
  }

  async acquireAccessToken(): Promise<string | null> {
    const account = this.account();
    if (!this.client || !account || !environment.apiScopes.length) return null;
    try {
      const result = await this.client.acquireTokenSilent({ account, scopes: environment.apiScopes });
      return result.accessToken;
    } catch {
      return null;
    }
  }

  /**
   * Ends the application and Entra session after token renewal or API
   * authentication fails, then returns the user to sign-in.
   */
  redirectToLogin(returnUrl: string): void {
    if (!this.enabled) return;
    void this.endSession(returnUrl);
  }

  private startIdleSessionTimeout(): void {
    this.stopIdleSessionTimeout();
    this.sessionEnding = false;
    for (const event of this.sessionActivityEvents) {
      window.addEventListener(event, this.resetIdleSessionTimeout, { passive: true });
    }
    this.resetIdleSessionTimeout();
  }

  private stopIdleSessionTimeout(): void {
    if (this.idleSessionTimer !== null) {
      window.clearTimeout(this.idleSessionTimer);
      this.idleSessionTimer = null;
    }
    for (const event of this.sessionActivityEvents) {
      window.removeEventListener(event, this.resetIdleSessionTimeout);
    }
  }

  private readonly resetIdleSessionTimeout = (): void => {
    if (this.idleSessionTimer !== null) window.clearTimeout(this.idleSessionTimer);
    this.idleSessionTimer = window.setTimeout(() => {
      void this.endSession(this.router.url);
    }, this.idleSessionTimeoutMs);
  };

  private async endSession(returnUrl: string): Promise<void> {
    if (this.sessionEnding) return;
    this.sessionEnding = true;
    this.stopIdleSessionTimeout();

    const account = this.account();
    this.account.set(null);
    this.profile.set(null);
    this.client?.setActiveAccount(null);
    sessionStorage.setItem('sar.auth.returnUrl', returnUrl);

    if (this.client && account) {
      try {
        await this.client.logoutRedirect({
          account,
          postLogoutRedirectUri: `${window.location.origin}/login`
        });
      } catch {
        // Fall through to the application's login route if the Entra sign-out redirect cannot start.
      }
    }
    void this.router.navigate(['/login'], { queryParams: { returnUrl } });
  }

  canCreateSar(): boolean { return this.enabled || this.profile()?.permissions.canCreateSar === true; }
  canViewAllSars(): boolean { return this.enabled || this.profile()?.permissions.canViewAllSars === true; }
  canEditOwnedSar(): boolean { return this.enabled || this.profile()?.permissions.canEditOwnedSar === true; }
  canActOnOwnedSar(): boolean { return this.enabled || this.profile()?.permissions.canActOnOwnedSar === true; }

  private claimRoles(account: AccountInfo | null): string[] {
    const roles = (account?.idTokenClaims as Claims | undefined)?.['roles'];
    return Array.isArray(roles) ? roles.filter((role): role is string => typeof role === 'string') : [];
  }

  private claimUserId(account: AccountInfo | null): string | null {
    const userId = (account?.idTokenClaims as Claims | undefined)?.['oid'];
    return typeof userId === 'string' && userId.trim() ? userId : null;
  }
}
