import { Injectable, signal } from '@angular/core';

export type AppTheme = 'light' | 'dark';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<AppTheme>('light');
  initialize(): void { this.setTheme((localStorage.getItem('sar.theme') as AppTheme) || 'light'); }
  toggle(): void { this.setTheme(this.theme() === 'light' ? 'dark' : 'light'); }
  private setTheme(theme: AppTheme): void { this.theme.set(theme); document.documentElement.dataset['theme'] = theme; localStorage.setItem('sar.theme', theme); }
}
