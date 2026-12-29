import { Injectable, computed, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

export type AppLanguage = 'en' | 'it';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private translate = inject(TranslateService);
  private readonly storageKey = 'rationprofit.lang';

  /** Current language, defaulting to English. */
  readonly current = computed<AppLanguage>(() =>
    this.translate.currentLang() === 'it' ? 'it' : 'en',
  );

  /** Apply the persisted language (or English by default) at startup. */
  init(): void {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(this.storageKey);
    } catch {
      saved = null;
    }
    this.apply(saved === 'it' ? 'it' : 'en');
  }

  /** Switch and persist the user's language choice. */
  use(lang: string): void {
    const next: AppLanguage = lang === 'it' ? 'it' : 'en';
    this.apply(next);
    try {
      localStorage.setItem(this.storageKey, next);
    } catch {
      // private mode / storage unavailable: language still applies for the session
    }
  }

  private apply(lang: AppLanguage): void {
    this.translate.use(lang);
    try {
      document.documentElement.lang = lang;
    } catch {
      // non-browser environment
    }
  }
}
