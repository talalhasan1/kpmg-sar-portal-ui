import 'zone.js';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideAppInitializer, inject } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { EntraAuthService } from './app/auth/entra-auth.service';
import { entraTokenInterceptor } from './app/auth/entra-token.interceptor';
import { ThemeService } from './app/theme.service';

bootstrapApplication(AppComponent, {
  providers: [
    provideRouter(routes),
    provideHttpClient(withInterceptors([entraTokenInterceptor])),
    provideAppInitializer(() => inject(EntraAuthService).initialize()),
    provideAppInitializer(() => inject(ThemeService).initialize())
  ]
}).catch(console.error);
