import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { ApiErrorNotificationService } from '../api/api-error-notification.service';
import { EntraAuthService } from './entra-auth.service';

export const entraTokenInterceptor: HttpInterceptorFn = (request, next) => {
  if (!isApiRequest(request.url)) return next(request);
  const auth = inject(EntraAuthService);
  const router = inject(Router);
  const apiErrorNotification = inject(ApiErrorNotificationService);
  const requestRoutePath = routePath(router.url);
  if (!auth.isEnabled()) {
    return next(request).pipe(
      catchError(error => {
        if (apiErrorNotification.canDisplayForCurrentRoute() && requestRoutePath === routePath(router.url) && !isExpectedMissingQuestionnaireDraft(request.url, error)) apiErrorNotification.capture(error);
        return throwError(() => error);
      })
    );
  }
  return from(auth.acquireAccessToken()).pipe(
    switchMap(token => token
      ? next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }))
      : redirectToLogin(auth, router, 'Unable to acquire an access token for the API request.')
    ),
    catchError(error => {
      const isUnauthorized = error instanceof HttpErrorResponse && error.status === 401;
      if (apiErrorNotification.canDisplayForCurrentRoute() && requestRoutePath === routePath(router.url) && !isExpectedMissingQuestionnaireDraft(request.url, error)) {
        apiErrorNotification.capture(error, isUnauthorized);
      }
      if (isUnauthorized) {
        return redirectToLogin(auth, router, error.message);
      }
      return throwError(() => error);
    })
  );
};

function redirectToLogin(auth: EntraAuthService, router: Router, message: string) {
  auth.redirectToLogin(router.url);
  return throwError(() => new Error(message));
}

function routePath(url: string): string {
  return url.split(/[?#]/, 1)[0];
}

function isApiRequest(requestUrl: string): boolean {
  const apiUrl = new URL(environment.apiBaseUrl, window.location.origin);
  const targetUrl = new URL(requestUrl, window.location.origin);
  const basePath = apiUrl.pathname.replace(/\/$/, '');

  return targetUrl.origin === apiUrl.origin
    && (basePath === '' || targetUrl.pathname === basePath || targetUrl.pathname.startsWith(`${basePath}/`));
}

function isExpectedMissingQuestionnaireDraft(requestUrl: string, error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse) || error.status !== 404) return false;
  const path = new URL(requestUrl, window.location.origin).pathname;
  return /\/api\/v1\/admin\/questionnaires\/(intake|triage)\/draft$/.test(path)
    && error.error?.error?.code === 'QUESTIONNAIRE_DRAFT_NOT_FOUND';
}
