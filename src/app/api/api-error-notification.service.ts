import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ApiErrorNotificationService {
  readonly message = signal('');

  capture(error: unknown): void {
    if (!(error instanceof HttpErrorResponse)) return;

    const detail = error.error?.detail;
    if (typeof detail === 'string' && detail.trim()) {
      this.message.set(detail.trim());
      return;
    }
    if (detail !== undefined && detail !== null) {
      this.message.set(typeof detail === 'string' ? detail : JSON.stringify(detail));
      return;
    }
    this.message.set(error.statusText || `The request failed (HTTP ${error.status || 'unknown'}).`);
  }

  clear(): void { this.message.set(''); }
}
