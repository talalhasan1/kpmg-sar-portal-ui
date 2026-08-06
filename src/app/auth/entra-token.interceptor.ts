import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { EntraAuthService } from './entra-auth.service';

export const entraTokenInterceptor: HttpInterceptorFn = (request, next) => {
  if (!isApiRequest(request.url)) return next(request);
  const auth = inject(EntraAuthService);
  if (!auth.isEnabled()) return next(request);
  return from(auth.acquireAccessToken()).pipe(
    switchMap(token => token
      ? next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }))
      : throwError(() => new Error('Unable to acquire an access token for the API request.'))
    )
  );
};

function isApiRequest(requestUrl: string): boolean {
  const apiUrl = new URL(environment.apiBaseUrl, window.location.origin);
  const targetUrl = new URL(requestUrl, window.location.origin);
  const basePath = apiUrl.pathname.replace(/\/$/, '');

  return targetUrl.origin === apiUrl.origin
    && (basePath === '' || targetUrl.pathname === basePath || targetUrl.pathname.startsWith(`${basePath}/`));
}
