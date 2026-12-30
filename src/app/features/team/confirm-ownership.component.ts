import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  OwnershipTransferConfirmResult,
  OwnershipTransferPreview,
} from '../../core/models/team.model';
import { AuthService } from '../../core/services/auth.service';
import { TeamService, teamErrorMessage } from '../../core/services/team.service';

/**
 * Target-side ownership-transfer confirmation. The current owner initiates from
 * Settings; the target confirms with the emailed token while signed in as the
 * target account. New accounts are not created here because the target is
 * already an active member.
 */
@Component({
  selector: 'mf-confirm-ownership',
  standalone: true,
  imports: [
    RouterLink,
    DatePipe,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
  ],
  template: `
    <div class="confirm-container">
      <div class="confirm-card-wrapper">
        <div class="confirm-branding">
          <mat-icon class="confirm-logo" aria-hidden="true">agriculture</mat-icon>
          <h1 class="confirm-brand">RationProfit</h1>
          <p class="confirm-brand-sub">Dairy Ration &amp; Margin Balancer</p>
        </div>

        <mat-card appearance="outlined" class="confirm-card">
          <mat-card-content>
            @if (loading()) {
              <div class="center" aria-live="polite">
                <mat-spinner diameter="36"></mat-spinner>
                <p class="loading-text">{{ 'CONFIRM_OWNERSHIP.LOADING' | translate }}</p>
              </div>
            } @else if (loadError()) {
              <div class="center error-state" role="alert">
                <mat-icon class="error-icon" aria-hidden="true">link_off</mat-icon>
                <h2>{{ 'CONFIRM_OWNERSHIP.CANNOT_OPEN' | translate }}</h2>
                <p>{{ loadError() }}</p>
                @if (token) {
                  <button mat-stroked-button type="button" (click)="refresh()">
                    {{ 'CONFIRM_OWNERSHIP.TRY_AGAIN' | translate }}
                  </button>
                }
              </div>
            } @else {
              @if (preview(); as transfer) {
                @if (completed(); as result) {
                  <p class="eyebrow">{{ 'CONFIRM_OWNERSHIP.EYEBROW' | translate }}</p>
                  <h2>{{ 'CONFIRM_OWNERSHIP.DONE_TITLE' | translate }}</h2>
                  <p class="lede">
                    {{ 'CONFIRM_OWNERSHIP.DONE_TEXT' | translate: { farm: transfer.farmName, from: transfer.fromOwnerName || 'The current owner' } }}
                  </p>
                  @if (result.warning) {
                    <div class="billing-warning" role="alert">
                      <strong>{{ 'CONFIRM_OWNERSHIP.BILLING_WARNING_TITLE' | translate }}</strong>
                      <p>{{ 'CONFIRM_OWNERSHIP.BILLING_WARNING' | translate }}</p>
                    </div>
                  }
                  <button
                    mat-flat-button
                    color="primary"
                    type="button"
                    class="primary-action"
                    (click)="continueToDashboard()"
                  >
                    {{ 'CONFIRM_OWNERSHIP.CONTINUE' | translate }}
                  </button>
                } @else {
                  <p class="eyebrow">{{ 'CONFIRM_OWNERSHIP.EYEBROW' | translate }}</p>
                  <h2>{{ 'CONFIRM_OWNERSHIP.HEADING' | translate: { farm: transfer.farmName } }}</h2>
                  <p class="lede">
                    {{ 'CONFIRM_OWNERSHIP.SUBTITLE' | translate: { from: transfer.fromOwnerName || 'The current owner' } }}
                  </p>

                  <div class="transfer-details">
                    <div class="detail">
                      <span class="detail-label">{{ 'CONFIRM_OWNERSHIP.FARM_LABEL' | translate }}</span>
                      <span class="detail-value">{{ transfer.farmName }}</span>
                    </div>
                    <div class="detail">
                      <span class="detail-label">{{ 'CONFIRM_OWNERSHIP.FROM_LABEL' | translate }}</span>
                      <span class="detail-value">{{ transfer.fromOwnerName || '—' }}</span>
                    </div>
                    <div class="detail">
                      <span class="detail-label">{{ 'CONFIRM_OWNERSHIP.TO_LABEL' | translate }}</span>
                      <span class="detail-value">{{ transfer.toName || '—' }}</span>
                    </div>
                    <div class="detail">
                      <span class="detail-label">{{ 'CONFIRM_OWNERSHIP.EMAIL_LABEL' | translate }}</span>
                      <span class="detail-value">{{ transfer.toEmail }}</span>
                    </div>
                  </div>
                  @if (transfer.expiresAt) {
                    <p class="meta">
                      {{ 'CONFIRM_OWNERSHIP.EXPIRES_ON' | translate: { date: (transfer.expiresAt | date: 'mediumDate') } }}
                    </p>
                  }

                  <div class="warning-box">
                    <strong>{{ 'CONFIRM_OWNERSHIP.WARNING_TITLE' | translate }}</strong>
                    <ul>
                      <li>{{ 'CONFIRM_OWNERSHIP.BULLET_ONE' | translate: { from: transfer.fromOwnerName || 'The current owner' } }}</li>
                      <li>{{ 'CONFIRM_OWNERSHIP.BULLET_TWO' | translate }}</li>
                      <li>{{ 'CONFIRM_OWNERSHIP.BULLET_THREE' | translate }}</li>
                    </ul>
                    <p>{{ 'CONFIRM_OWNERSHIP.IF_NOT_YOU' | translate }}</p>
                  </div>

                  @if (error()) {
                    <div class="error-message" role="alert">
                      <mat-icon aria-hidden="true">error_outline</mat-icon>
                      <span>{{ error() }}</span>
                    </div>
                  }

                  @if (!auth.isAuthenticated()) {
                    <div class="signin-box">
                      <strong>{{ 'CONFIRM_OWNERSHIP.SIGN_IN_TITLE' | translate }}</strong>
                      <p>{{ 'CONFIRM_OWNERSHIP.SIGN_IN_HELP' | translate: { email: transfer.toEmail } }}</p>
                      <button
                        mat-flat-button
                        color="primary"
                        type="button"
                        class="primary-action"
                        (click)="goToSignIn()"
                        [disabled]="busy()"
                      >
                        {{ 'CONFIRM_OWNERSHIP.SIGN_IN' | translate }}
                      </button>
                    </div>
                  } @else if (!emailMatches()) {
                    <div class="mismatch" role="alert">
                      <strong>{{ 'CONFIRM_OWNERSHIP.WRONG_ACCOUNT_TITLE' | translate: { email: transfer.toEmail } }}</strong>
                      <p>{{ 'CONFIRM_OWNERSHIP.WRONG_ACCOUNT_HELP' | translate: { current: activeEmail(), email: transfer.toEmail } }}</p>
                      <button
                        mat-flat-button
                        color="primary"
                        type="button"
                        (click)="switchAccount()"
                        [disabled]="busy()"
                      >
                        {{ 'CONFIRM_OWNERSHIP.SWITCH_ACCOUNT' | translate }}
                      </button>
                    </div>
                  } @else {
                    <p class="signed-in">{{ 'CONFIRM_OWNERSHIP.SIGNED_IN_AS' | translate: { email: activeEmail() } }}</p>
                    <button
                      mat-flat-button
                      color="primary"
                      type="button"
                      class="primary-action"
                      (click)="confirm()"
                      [disabled]="busy()"
                    >
                      {{ (busy() ? 'CONFIRM_OWNERSHIP.CONFIRMING' : 'CONFIRM_OWNERSHIP.CONFIRM') | translate }}
                    </button>
                    <button
                      mat-button
                      type="button"
                      class="text-button"
                      (click)="switchAccount()"
                      [disabled]="busy()"
                    >
                      {{ 'CONFIRM_OWNERSHIP.NOT_YOU' | translate }}
                    </button>
                  }
                }
              }
            }
          </mat-card-content>
        </mat-card>

        <div class="legal-links">
          <a routerLink="/privacy">Privacy Policy</a>
          <span>&middot;</span>
          <a routerLink="/terms">Terms of Service</a>
        </div>
      </div>
    </div>
  `,
  styles: `
    .confirm-container {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%);
      padding: 24px 16px;
    }
    .confirm-card-wrapper { width: 100%; max-width: 560px; }
    .confirm-branding { margin-bottom: 24px; text-align: center; }
    .confirm-logo { width: 48px; height: 48px; font-size: 48px; color: #4ecca3; }
    .confirm-brand { margin: 8px 0 0; color: #ffffff; font-size: 28px; font-weight: 700; letter-spacing: -0.5px; }
    .confirm-brand-sub { margin: 2px 0 0; color: rgba(255,255,255,0.6); font-size: 13px; }
    .confirm-card { border-radius: 16px !important; }
    .eyebrow { margin: 0 0 6px; color: #146c5a; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
    .confirm-card h2 { margin: 0 0 8px; color: #102a2a; font-size: 24px; line-height: 1.2; }
    .lede { margin: 0 0 18px; color: rgba(0,0,0,0.6); font-size: 14px; line-height: 1.45; }
    .transfer-details { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; }
    .detail { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid #e6eaf0; border-radius: 10px; min-width: 0; }
    .detail-label { color: #6b7a90; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
    .detail-value { color: #1a1a2e; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
    .meta { margin: 0 0 10px; color: rgba(0,0,0,0.55); font-size: 12px; }
    .warning-box { margin: 14px 0; padding: 13px 15px; border-radius: 10px; background: #fff8e1; color: #6b4d00; font-size: 13px; line-height: 1.45; }
    .warning-box strong { display: block; margin-bottom: 4px; }
    .warning-box ul { margin: 6px 0 8px; padding-left: 18px; }
    .warning-box li { margin-bottom: 4px; }
    .warning-box p { margin: 0; }
    .billing-warning { margin: 14px 0; padding: 13px 15px; border-radius: 10px; background: #fdecea; color: #8b1e17; font-size: 13px; line-height: 1.45; }
    .billing-warning strong { display: block; margin-bottom: 4px; }
    .billing-warning p { margin: 0; }
    .signin-box { margin-top: 16px; padding: 14px 16px; border-radius: 11px; background: #eef3f8; color: #29435c; font-size: 14px; line-height: 1.45; }
    .signin-box strong { display: block; margin-bottom: 4px; }
    .signin-box p { margin: 0 0 12px; }
    .mismatch { margin-top: 16px; padding: 14px 16px; border-radius: 11px; background: #eef3f8; color: #29435c; font-size: 14px; line-height: 1.45; }
    .mismatch p { margin: 6px 0 12px; overflow-wrap: anywhere; }
    .primary-action { width: 100%; height: 46px; border-radius: 12px !important; font-size: 15px; margin-top: 4px; }
    .text-button { display: block; margin: 8px auto 0; color: #146c5a; font-size: 13px; }
    .signed-in { margin: 14px 0; color: rgba(0,0,0,0.65); font-size: 14px; overflow-wrap: anywhere; }
    .error-message { display: flex; align-items: flex-start; gap: 8px; margin: 10px 0 12px; padding: 11px 13px; border-radius: 9px; background: #fdecea; color: #b3261e; font-size: 13px; line-height: 1.4; }
    .error-message mat-icon { flex: 0 0 auto; width: 20px; height: 20px; font-size: 20px; }
    .center { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 24px 0; text-align: center; color: rgba(0,0,0,0.65); }
    .loading-text { margin: 0; font-size: 14px; }
    .error-state h2 { margin: 4px 0 0; font-size: 20px; }
    .error-state p { margin: 0 0 8px; font-size: 14px; line-height: 1.45; }
    .error-icon { width: 40px; height: 40px; font-size: 40px; color: #b3261e; }
    .legal-links { display: flex; justify-content: center; gap: 6px; margin-top: 16px; color: rgba(255,255,255,0.7); font-size: 13px; }
    .legal-links a { color: rgba(255,255,255,0.9); text-decoration: none; }
    .legal-links a:hover { text-decoration: underline; }
    @media (max-width: 420px) {
      .transfer-details { grid-template-columns: 1fr; }
      .confirm-container { padding: 18px 12px; }
    }
  `,
})
export class ConfirmOwnershipComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly auth = inject(AuthService);
  private teamService = inject(TeamService);
  private translate = inject(TranslateService);

  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly preview = signal<OwnershipTransferPreview | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly completed = signal<OwnershipTransferConfirmResult | null>(null);

  token = '';

  readonly activeEmail = computed(() =>
    (this.auth.currentUser()?.email ?? '').trim().toLowerCase(),
  );

  readonly emailMatches = computed(() => {
    const transfer = this.preview();
    return (
      !!transfer &&
      this.activeEmail() === transfer.toEmail.trim().toLowerCase()
    );
  });

  ngOnInit(): void {
    this.token = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    void this.loadTransfer();
  }

  private async loadTransfer(): Promise<void> {
    if (!this.token) {
      this.preview.set(null);
      this.loading.set(false);
      this.loadError.set(
        this.translate.instant('CONFIRM_OWNERSHIP.INVALID_LINK'),
      );
      return;
    }
    this.loading.set(true);
    this.loadError.set('');
    this.error.set('');
    this.preview.set(null);
    try {
      this.preview.set(await this.teamService.getOwnershipTransfer(this.token));
    } catch (error) {
      this.loadError.set(
        teamErrorMessage(
          error,
          this.translate.instant('CONFIRM_OWNERSHIP.LOAD_FAILED'),
        ),
      );
    } finally {
      this.loading.set(false);
    }
  }

  async refresh(): Promise<void> {
    await this.loadTransfer();
  }

  goToSignIn(): void {
    void this.router.navigate(['/login'], {
      queryParams: {
        returnUrl: `/confirm-ownership?token=${encodeURIComponent(this.token)}`,
      },
    });
  }

  async switchAccount(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.signOutForInvitation();
    } catch (error) {
      this.error.set(
        teamErrorMessage(
          error,
          this.translate.instant('CONFIRM_OWNERSHIP.SWITCH_FAILED'),
        ),
      );
    } finally {
      this.busy.set(false);
    }
  }

  async confirm(): Promise<void> {
    if (this.busy() || !this.preview()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await this.teamService.confirmOwnershipTransfer(this.token);
      await this.auth.refreshProfile();
      this.completed.set(result);
      if (!result.warning) {
        await this.router.navigate(['/dashboard'], { replaceUrl: true });
      }
    } catch (error) {
      this.error.set(
        teamErrorMessage(
          error,
          this.translate.instant('CONFIRM_OWNERSHIP.CONFIRM_FAILED'),
        ),
      );
    } finally {
      this.busy.set(false);
    }
  }

  continueToDashboard(): void {
    void this.router.navigate(['/dashboard'], { replaceUrl: true });
  }
}
