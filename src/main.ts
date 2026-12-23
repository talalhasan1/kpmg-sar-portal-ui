import 'zone.js';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideAppInitializer, inject, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { EntraAuthService } from './app/auth/entra-auth.service';
import { entraTokenInterceptor } from './app/auth/entra-token.interceptor';
import { ThemeService } from './app/theme.service';

bootstrapApplication(AppComponent, {
  providers: [
    provideZoneChangeDetection(),provideRouter(routes),
    provideHttpClient(withXhr(), withInterceptors([entraTokenInterceptor])),
    provideAppInitializer(() => inject(EntraAuthService).initialize()),
    provideAppInitializer(() => inject(ThemeService).initialize())
  ]
}).catch(console.error);
