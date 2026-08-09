import { Injectable, computed, signal } from '@angular/core';
import { AccountInfo, PublicClientApplication } from '@azure/msal-browser';
import { environment } from '../../environments/environment';

type Claims = Record<string, unknown>;

@Injectable({ providedIn: 'root' })
export class EntraAuthService {
  private readonly enabled = environment.enableEntraAuth;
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
  readonly roles = computed(() => this.claimRoles(this.account()));
  readonly userId = computed(() => this.claimUserId(this.account()));
  readonly isAdmin = computed(() => this.roles().includes('sar.admin'));
  readonly isAuthenticated = computed(() => !!this.account());
  readonly isEnabled = () => this.enabled;
  readonly isConfigured = () => this.configured;
  readonly userName = computed(() => this.account()?.name || this.account()?.username || 'User');
  readonly userInitials = computed(() => this.userName().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'U');

  async initialize(): Promise<void> {
    if (this.ready()) return;
    if (!this.client) { this.ready.set(true); return; }
    await this.client.initialize();
    const result = await this.client.handleRedirectPromise();
    const account = result?.account || this.client.getActiveAccount() || this.client.getAllAccounts()[0] || null;
    if (account) this.client.setActiveAccount(account);
    this.account.set(account);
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

  private claimRoles(account: AccountInfo | null): string[] {
    const roles = (account?.idTokenClaims as Claims | undefined)?.['roles'];
    return Array.isArray(roles) ? roles.filter((role): role is string => typeof role === 'string') : [];
  }

  private claimUserId(account: AccountInfo | null): string | null {
    const userId = (account?.idTokenClaims as Claims | undefined)?.['oid'];
    return typeof userId === 'string' && userId.trim() ? userId : null;
  }
}
