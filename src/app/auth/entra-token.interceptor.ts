import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';
import { EntraAuthService } from './entra-auth.service';

export const entraTokenInterceptor: HttpInterceptorFn = (request, next) => {
  const apiBaseUrl = environment.apiBaseUrl.replace(/\/$/, '');
  if (!request.url.startsWith(apiBaseUrl)) return next(request);
  const auth = inject(EntraAuthService);
  if (!auth.isEnabled()) return next(request);
  return from(auth.acquireAccessToken()).pipe(switchMap(token => next(token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request)));
};
