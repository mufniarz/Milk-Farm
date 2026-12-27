import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { LEGAL_DOCS, LegalDoc } from './legal-content';
import { LEGAL_DOCS_IT } from './legal-content-it';

@Component({
  selector: 'mf-legal',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="legal-page">
      <div class="legal-nav">
        <a routerLink="/privacy" [class.active]="doc()?.slug === 'privacy'">Privacy</a>
        <a routerLink="/terms" [class.active]="doc()?.slug === 'terms'">Terms</a>
        <a routerLink="/dpa" [class.active]="doc()?.slug === 'dpa'">DPA</a>
        <a routerLink="/retention" [class.active]="doc()?.slug === 'retention'">Retention</a>
      </div>
      <article class="legal-doc">
        <h1>{{ doc()?.title }}</h1>
        <div class="legal-body" [innerHTML]="doc()?.html"></div>
      </article>
    </div>
  `,
  styles: `
    .legal-page { max-width: 900px; margin: 0 auto; padding: 24px 16px 64px; }
    .legal-nav { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
    .legal-nav a { font-size: 14px; color: #1a1a3e; text-decoration: none; padding: 6px 10px; border-radius: 6px; background: rgba(26, 26, 62, 0.06); }
    .legal-nav a.active { background: #1a1a3e; color: #ffffff; }
    .legal-doc h1 { font-size: 28px; margin: 0 0 16px; }
    .legal-body { font-size: 15px; line-height: 1.6; color: rgba(0, 0, 0, 0.8); }
    .legal-body h2 { font-size: 19px; margin: 24px 0 8px; color: #1a1a3e; }
    .legal-body h3 { font-size: 16px; margin: 18px 0 6px; color: #1a1a3e; }
    .legal-body p { margin: 8px 0; }
    .legal-body ul { margin: 8px 0; padding-left: 22px; }
    .legal-body table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    .legal-body th, .legal-body td { border: 1px solid rgba(0,0,0,0.12); padding: 8px 10px; text-align: left; vertical-align: top; font-size: 14px; }
    .legal-body th { background: rgba(26, 26, 62, 0.06); }
  `,
})
export class LegalComponent {
  private route = inject(ActivatedRoute);
  private translate = inject(TranslateService);

  protected doc() {
    const slug = this.route.snapshot.url[0]?.path || 'privacy';
    const italian = this.translate.currentLang() === 'it' ? LEGAL_DOCS_IT[slug] : undefined;
    return (italian || LEGAL_DOCS[slug]) as LegalDoc | undefined;
  }
}
