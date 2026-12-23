import { Component, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { EntraAuthService } from './entra-auth.service';

@Component({
  selector: 'sar-login',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <main class="login-page">
      <section class="login-card">
        <span class="section-kicker">SECURITY ASSESSMENT REQUESTS</span>
        <h1>Sign in to your workspace</h1>
        <p>Use your KPMG Microsoft account to securely access assessments, risk findings, and reports.</p>
        @if (!auth.isConfigured()) {
          <div class="login-config-error" role="alert">Microsoft Entra ID has not been configured. Set <code>clientId</code>, <code>authority</code>, and API scopes in the application environment.</div>
        }
        <button type="button" class="login-button" [disabled]="!auth.isConfigured()" (click)="signIn()"><span>⊞</span> Continue with Microsoft</button>
      </section>
    </main>
  `
})
export class LoginComponent implements OnInit {
  readonly auth = inject(EntraAuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  ngOnInit(): void {
    if (this.auth.isAuthenticated()) {
      const returnUrl = sessionStorage.getItem('sar.auth.returnUrl') || '/workspace';
      sessionStorage.removeItem('sar.auth.returnUrl');
      this.router.navigateByUrl(returnUrl);
    }
  }
  signIn(): void { this.auth.signIn(this.route.snapshot.queryParamMap.get('returnUrl') || '/workspace'); }
}
