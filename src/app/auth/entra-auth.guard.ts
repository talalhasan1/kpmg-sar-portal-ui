import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { EntraAuthService } from './entra-auth.service';

export const entraAuthGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(EntraAuthService);
  const router = inject(Router);
  if (!auth.isEnabled()) return true;
  await auth.initialize();
  if (auth.isAuthenticated()) return true;
  return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};
