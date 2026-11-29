import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ApiErrorNotificationService {
  readonly message = signal('');
  private preserveOnNextNavigation = false;
  private navigationInProgress = false;
  private dismissTimer: ReturnType<typeof setTimeout> | null = null;

  capture(error: unknown, preserveOnNextNavigation = false): void {
    if (!(error instanceof HttpErrorResponse)) return;

    this.preserveOnNextNavigation = preserveOnNextNavigation;

    const apiMessage = error.error?.error?.message;
    if (typeof apiMessage === 'string' && apiMessage.trim()) {
      this.show(apiMessage.trim());
      return;
    }
    const detail = error.error?.detail;
    if (typeof detail === 'string' && detail.trim()) {
      this.show(detail.trim());
      return;
    }
    if (detail !== undefined && detail !== null) {
      this.show(typeof detail === 'string' ? detail : JSON.stringify(detail));
      return;
    }
    this.show(error.statusText || `The request failed (HTTP ${error.status || 'unknown'}).`);
  }

  private show(message: string): void {
    if (this.dismissTimer) clearTimeout(this.dismissTimer);
    this.message.set(message);
    this.dismissTimer = setTimeout(() => this.clear(), 8000);
  }

  clear(): void {
    if (this.dismissTimer) clearTimeout(this.dismissTimer);
    this.dismissTimer = null;
    this.message.set('');
  }

  clearForNavigation(): void {
    this.navigationInProgress = true;
    if (this.preserveOnNextNavigation) {
      this.preserveOnNextNavigation = false;
      return;
    }
    this.clear();
  }

  finishNavigation(): void { this.navigationInProgress = false; }
  canDisplayForCurrentRoute(): boolean { return !this.navigationInProgress; }
}
