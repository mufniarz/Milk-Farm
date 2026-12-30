import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { LanguageService } from '../../core/services/language.service';
import { BillingStatusComponent } from '../../core/components/billing-status.component';

interface PricingPlan {
  id: 'starter' | 'professional' | 'enterprise';
  nameKey: string;
  taglineKey: string;
  priceKey: string;
  periodKey: string;
  annualKey: string;
  featureKeys: string[];
  enterprise?: boolean;
  ctaKey?: string;
}

@Component({
  selector: 'mf-pricing',
  standalone: true,
  imports: [
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    TranslatePipe,
    BillingStatusComponent,
  ],
  template: `
    <div class="pricing-page" id="pricing-page">
      @if (!auth.isAuthenticated()) {
        <header class="public-header">
          <a class="brand" routerLink="/login" aria-label="RationProfit">
            <mat-icon>agriculture</mat-icon>
            <span>RationProfit</span>
          </a>
          <div class="header-actions">
            <div class="lang-switch" role="group" aria-label="Language">
              <button type="button" [class.active]="language.current() === 'en'" (click)="useLanguage('en')">English</button>
              <button type="button" [class.active]="language.current() === 'it'" (click)="useLanguage('it')">Italiano</button>
            </div>
            <a class="header-signin" routerLink="/login" id="pricing-sign-in">{{ 'PRICING.SIGN_IN' | translate }}</a>
            <a mat-flat-button color="primary" routerLink="/register" id="pricing-header-trial">
              {{ 'PRICING.START_TRIAL' | translate }}
            </a>
          </div>
        </header>
      }

      <main>
        <section class="hero">
          <p class="eyebrow">{{ 'PRICING.EYEBROW' | translate }}</p>
          <h1>{{ 'PRICING.TITLE' | translate }}</h1>
          <p class="lede">{{ (auth.isAuthenticated() ? 'PRICING.SUBTITLE_MANAGE' : 'PRICING.SUBTITLE') | translate }}</p>
          <div class="hero-actions">
            @if (auth.isAuthenticated()) {
              <button
                mat-flat-button
                color="primary"
                type="button"
                class="hero-cta"
                id="pricing-manage-plan"
                (click)="scrollToYourPlan()"
              >
                {{ 'PRICING.MANAGE_PLAN' | translate }}
              </button>
            } @else {
              <a mat-flat-button color="primary" class="hero-cta" routerLink="/register" id="pricing-start-trial">
                {{ 'PRICING.START_TRIAL' | translate }}
              </a>
              <a mat-stroked-button class="hero-secondary" routerLink="/login">{{ 'PRICING.SIGN_IN' | translate }}</a>
            }
          </div>
        </section>

        <section class="pricing-content" id="pricing-plans" [attr.aria-label]="'PRICING.PLANS_LABEL' | translate">
          @if (auth.isAuthenticated()) {
            <section id="your-plan" class="your-plan" [attr.aria-label]="'PRICING.YOUR_PLAN' | translate">
              <mf-billing-status />
            </section>
          }

          <div class="plans">
            @for (plan of plans; track plan.id) {
              <mat-card appearance="outlined" class="plan-card" [attr.id]="'plan-' + plan.id">
                <mat-card-content>
                  <h2>{{ plan.nameKey | translate }}</h2>
                  <p class="tagline">{{ plan.taglineKey | translate }}</p>
                  <div class="price">
                    <span class="amount">{{ plan.priceKey | translate }}</span>
                    @if (plan.periodKey) {
                      <span class="period">{{ plan.periodKey | translate }}</span>
                    }
                  </div>
                  <p class="annual">{{ plan.annualKey | translate }}</p>
                  <ul class="features">
                    @for (featureKey of plan.featureKeys; track featureKey) {
                      <li>
                        <mat-icon>check_circle</mat-icon>
                        <span>{{ featureKey | translate }}</span>
                      </li>
                    }
                  </ul>
                  @if (plan.enterprise) {
                    <a mat-stroked-button class="plan-cta" [href]="enterpriseMailto">{{ ctaKeyFor(plan) | translate }}</a>
                  } @else if (!auth.isAuthenticated()) {
                    <a mat-stroked-button class="plan-cta" routerLink="/register">{{ ctaKeyFor(plan) | translate }}</a>
                  }
                </mat-card-content>
              </mat-card>
            }
          </div>

          <div class="pricing-foot">
            <p>{{ 'PRICING.NOTE' | translate }}</p>
            <div class="legal-links">
              <a routerLink="/privacy">{{ 'PRICING.PRIVACY' | translate }}</a>
              <a routerLink="/terms">{{ 'PRICING.TERMS' | translate }}</a>
            </div>
          </div>
        </section>
      </main>
    </div>
  `,
  styles: `
    .pricing-page { min-height: 100%; background: #f8f9fa; color: #1a1a2e; }
    .public-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 16px 28px;
      background: #0f0c29;
      color: #ffffff;
    }
    .brand { display: flex; align-items: center; gap: 10px; color: #ffffff; text-decoration: none; font-size: 20px; font-weight: 700; letter-spacing: -0.5px; }
    .brand mat-icon { color: #4ecca3; width: 28px; height: 28px; font-size: 28px; }
    .header-actions { display: flex; align-items: center; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
    .lang-switch { display: flex; gap: 6px; }
    .lang-switch button { border: 1px solid rgba(255,255,255,0.35); background: transparent; color: rgba(255,255,255,0.85); padding: 4px 10px; border-radius: 999px; font-size: 12px; cursor: pointer; }
    .lang-switch button.active { background: #4ecca3; border-color: #4ecca3; color: #0f0c29; font-weight: 600; }
    .header-signin { color: #ffffff; text-decoration: none; font-size: 14px; padding: 8px 10px; border-radius: 6px; }
    .header-signin:hover { background: rgba(255,255,255,0.1); }

    .hero { background: linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%); color: #ffffff; padding: 64px 24px 88px; text-align: center; }
    .eyebrow { margin: 0 0 12px; color: #4ecca3; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
    .hero h1 { margin: 0; font-size: 44px; line-height: 1.15; letter-spacing: -1px; }
    .lede { max-width: 640px; margin: 14px auto 26px; color: rgba(255,255,255,0.78); font-size: 18px; line-height: 1.5; }
    .hero-actions { display: flex; align-items: center; justify-content: center; gap: 12px; flex-wrap: wrap; }
    .hero-secondary { color: #ffffff !important; border-color: rgba(255,255,255,0.55) !important; }

    .pricing-content { position: relative; max-width: 1120px; margin: -48px auto 0; padding: 0 24px 56px; }
    .your-plan { scroll-margin-top: 80px; }
    .your-plan + .plans { margin-top: 12px; }
    .plans { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; align-items: stretch; }
    .plan-card { display: flex; flex-direction: column; background: #ffffff; border-radius: 16px !important; }
    .plan-card mat-card-content { display: flex; flex: 1; flex-direction: column; padding: 24px; }
    .plan-card h2 { margin: 0; color: #0f0c29; font-size: 22px; }
    .tagline { min-height: 40px; margin: 6px 0 18px; color: rgba(0,0,0,0.6); font-size: 14px; line-height: 1.4; }
    .price { display: flex; align-items: baseline; gap: 4px; }
    .amount { color: #0f0c29; font-size: 36px; font-weight: 700; letter-spacing: -1px; }
    .period { color: rgba(0,0,0,0.55); font-size: 15px; }
    .annual { min-height: 18px; margin: 4px 0 20px; color: rgba(0,0,0,0.55); font-size: 13px; }
    .features { display: flex; flex: 1; flex-direction: column; gap: 10px; margin: 0 0 24px; padding: 0; list-style: none; }
    .features li { display: flex; align-items: flex-start; gap: 8px; color: rgba(0,0,0,0.78); font-size: 14px; line-height: 1.35; }
    .features mat-icon { flex-shrink: 0; width: 18px; height: 18px; margin-top: 1px; color: #2e7d32; font-size: 18px; }
    .plan-cta { width: 100%; }
    .pricing-foot { margin-top: 24px; color: rgba(0,0,0,0.55); font-size: 13px; line-height: 1.5; }
    .legal-links { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 10px; }
    .legal-links a { color: #1a1a3e; text-decoration: none; }
    .legal-links a:hover { text-decoration: underline; }

    @media (max-width: 900px) {
      .plans { grid-template-columns: 1fr; }
      .hero h1 { font-size: 34px; }
      .pricing-content { margin-top: -32px; }
    }
    @media (max-width: 600px) {
      .public-header { padding: 14px 16px; }
      .pricing-content { padding: 0 16px 40px; }
      .plan-card mat-card-content { padding: 20px; }
      .tagline { min-height: 0; }
    }
  `,
})
export class PricingComponent {
  readonly auth = inject(AuthService);
  readonly language = inject(LanguageService);

  readonly enterpriseMailto =
    'mailto:marcin.ufniarz@savvyworker.com?subject=RationProfit%20Enterprise%20inquiry';

  readonly plans: PricingPlan[] = [
    {
      id: 'starter',
      nameKey: 'PRICING.STARTER.NAME',
      taglineKey: 'PRICING.STARTER.TAGLINE',
      priceKey: 'PRICING.STARTER.PRICE',
      periodKey: 'PRICING.STARTER.PERIOD',
      annualKey: 'PRICING.STARTER.ANNUAL',
      featureKeys: [
        'PRICING.STARTER.F1',
        'PRICING.STARTER.F2',
        'PRICING.STARTER.F3',
        'PRICING.STARTER.F4',
      ],
    },
    {
      id: 'professional',
      nameKey: 'PRICING.PROFESSIONAL.NAME',
      taglineKey: 'PRICING.PROFESSIONAL.TAGLINE',
      priceKey: 'PRICING.PROFESSIONAL.PRICE',
      periodKey: 'PRICING.PROFESSIONAL.PERIOD',
      annualKey: 'PRICING.PROFESSIONAL.ANNUAL',
      featureKeys: [
        'PRICING.PROFESSIONAL.F1',
        'PRICING.PROFESSIONAL.F2',
        'PRICING.PROFESSIONAL.F3',
        'PRICING.PROFESSIONAL.F4',
        'PRICING.PROFESSIONAL.F5',
      ],
    },
    {
      id: 'enterprise',
      nameKey: 'PRICING.ENTERPRISE.NAME',
      taglineKey: 'PRICING.ENTERPRISE.TAGLINE',
      priceKey: 'PRICING.ENTERPRISE.PRICE',
      periodKey: '',
      annualKey: 'PRICING.ENTERPRISE.ANNUAL',
      featureKeys: [
        'PRICING.ENTERPRISE.F1',
        'PRICING.ENTERPRISE.F2',
        'PRICING.ENTERPRISE.F3',
        'PRICING.ENTERPRISE.F4',
      ],
      enterprise: true,
      ctaKey: 'PRICING.ENTERPRISE.CTA',
    },
  ];

  useLanguage(lang: string): void {
    this.language.use(lang);
  }

  ctaKeyFor(plan: PricingPlan): string {
    if (plan.enterprise) return plan.ctaKey ?? '';
    return 'PRICING.PLAN_TRIAL_CTA';
  }

  scrollToYourPlan(): void {
    document.getElementById('your-plan')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
