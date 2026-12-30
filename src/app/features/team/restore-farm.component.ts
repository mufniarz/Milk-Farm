import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { FarmRestorePreview } from '../../core/models/team.model';
import { AuthService } from '../../core/services/auth.service';
import { TeamService, teamErrorMessage } from '../../core/services/team.service';

/**
 * Owner-facing restore page for a farm scheduled for deletion. The link is
 * delivered only to the owner's account email; the server also requires the
 * signed-in UID to match the farm owner.
 */
@Component({
  selector: 'mf-restore-farm',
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
    <div class="restore-container">
      <div class="restore-card-wrapper">
        <div class="restore-branding">
          <mat-icon class="restore-logo" aria-hidden="true">agriculture</mat-icon>
          <h1 class="restore-brand">RationProfit</h1>
          <p class="restore-brand-sub">Dairy Ration &amp; Margin Balancer</p>
        </div>

        <mat-card appearance="outlined" class="restore-card">
          <mat-card-content>
            @if (loading()) {
              <div class="center" aria-live="polite">
                <mat-spinner diameter="36"></mat-spinner>
                <p class="loading-text">{{ 'RESTORE_FARM.LOADING' | translate }}</p>
              </div>
            } @else if (loadError()) {
              <div class="center error-state" role="alert">
                <mat-icon class="error-icon" aria-hidden="true">link_off</mat-icon>
                <h2>{{ 'RESTORE_FARM.CANNOT_OPEN' | translate }}</h2>
                <p>{{ loadError() }}</p>
                @if (farmId && token) {
                  <button mat-stroked-button type="button" (click)="refresh()">
                    {{ 'RESTORE_FARM.TRY_AGAIN' | translate }}
                  </button>
                }
              </div>
            } @else {
              @if (preview(); as farm) {
                <p class="eyebrow">{{ 'RESTORE_FARM.EYEBROW' | translate }}</p>
                <h2>{{ 'RESTORE_FARM.HEADING' | translate: { farm: farm.farmName } }}</h2>
                <p class="lede">
                  {{ 'RESTORE_FARM.SUBTITLE' | translate: { date: (farm.scheduledDeletionAt | date: 'longDate') } }}
                </p>

                <div class="restore-details">
                  <div class="detail">
                    <span class="detail-label">{{ 'RESTORE_FARM.FARM_LABEL' | translate }}</span>
                    <span class="detail-value">{{ farm.farmName }}</span>
                  </div>
                  <div class="detail">
                    <span class="detail-label">{{ 'RESTORE_FARM.OWNER_LABEL' | translate }}</span>
                    <span class="detail-value">{{ farm.ownerName || farm.ownerEmail }}</span>
                  </div>
                  <div class="detail full">
                    <span class="detail-label">{{ 'RESTORE_FARM.DELETE_DATE_LABEL' | translate }}</span>
                    <span class="detail-value">{{ farm.scheduledDeletionAt | date: 'longDate' }}</span>
                  </div>
                </div>

                <div class="restore-info">
                  <strong>{{ 'RESTORE_FARM.WARNING_TITLE' | translate }}</strong>
                  <p>{{ 'RESTORE_FARM.WARNING_RESTORE' | translate }}</p>
                </div>

                @if (farm.subscriptionCanceled) {
                  <div class="billing-warning" role="alert">
                    <strong>{{ 'RESTORE_FARM.BILLING_TITLE' | translate }}</strong>
                    <p>{{ 'RESTORE_FARM.BILLING_WARNING' | translate }}</p>
                  </div>
                }

                @if (error()) {
                  <div class="error-message" role="alert">
                    <mat-icon aria-hidden="true">error_outline</mat-icon>
                    <span>{{ error() }}</span>
                  </div>
                }

                @if (!auth.isAuthenticated()) {
                  <div class="signin-box">
                    <strong>{{ 'RESTORE_FARM.SIGN_IN_TITLE' | translate }}</strong>
                    <p>{{ 'RESTORE_FARM.SIGN_IN_HELP' | translate: { email: farm.ownerEmail } }}</p>
                    <button
                      mat-flat-button
                      color="primary"
                      type="button"
                      class="primary-action"
                      (click)="goToSignIn()"
                      [disabled]="busy()"
                    >
                      {{ 'RESTORE_FARM.SIGN_IN' | translate }}
                    </button>
                  </div>
                } @else if (!emailMatches()) {
                  <div class="mismatch" role="alert">
                    <strong>{{ 'RESTORE_FARM.WRONG_ACCOUNT_TITLE' | translate: { email: farm.ownerEmail } }}</strong>
                    <p>{{ 'RESTORE_FARM.WRONG_ACCOUNT_HELP' | translate: { current: activeEmail(), email: farm.ownerEmail } }}</p>
                    <button
                      mat-flat-button
                      color="primary"
                      type="button"
                      (click)="switchAccount()"
                      [disabled]="busy()"
                    >
                      {{ 'RESTORE_FARM.SWITCH_ACCOUNT' | translate }}
                    </button>
                  </div>
                } @else {
                  <p class="signed-in">{{ 'RESTORE_FARM.SIGNED_IN_AS' | translate: { email: activeEmail() } }}</p>
                  <button
                    mat-flat-button
                    color="primary"
                    type="button"
                    class="primary-action"
                    id="restore-farm-submit"
                    (click)="restore()"
                    [disabled]="busy()"
                  >
                    {{ (busy() ? 'RESTORE_FARM.RESTORING' : 'RESTORE_FARM.RESTORE') | translate }}
                  </button>
                  <button
                    mat-button
                    type="button"
                    class="text-button"
                    (click)="switchAccount()"
                    [disabled]="busy()"
                  >
                    {{ 'RESTORE_FARM.NOT_YOU' | translate }}
                  </button>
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
    .restore-container {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%);
      padding: 24px 16px;
    }
    .restore-card-wrapper { width: 100%; max-width: 540px; }
    .restore-branding { margin-bottom: 24px; text-align: center; }
    .restore-logo { width: 48px; height: 48px; font-size: 48px; color: #4ecca3; }
    .restore-brand { margin: 8px 0 0; color: #ffffff; font-size: 28px; font-weight: 700; letter-spacing: -0.5px; }
    .restore-brand-sub { margin: 2px 0 0; color: rgba(255,255,255,0.6); font-size: 13px; }
    .restore-card { border-radius: 16px !important; }
    .eyebrow { margin: 0 0 6px; color: #146c5a; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
    .restore-card h2 { margin: 0 0 8px; color: #102a2a; font-size: 24px; line-height: 1.2; }
    .lede { margin: 0 0 18px; color: rgba(0,0,0,0.6); font-size: 14px; line-height: 1.45; }
    .restore-details { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
    .detail { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid #e6eaf0; border-radius: 10px; min-width: 0; }
    .detail.full { grid-column: 1 / -1; }
    .detail-label { color: #6b7a90; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
    .detail-value { color: #1a1a2e; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
    .restore-info { margin: 14px 0; padding: 13px 15px; border-radius: 10px; background: #eef3f8; color: #29435c; font-size: 13px; line-height: 1.45; }
    .restore-info strong, .billing-warning strong { display: block; margin-bottom: 4px; }
    .restore-info p, .billing-warning p { margin: 0; }
    .billing-warning { margin: 14px 0; padding: 13px 15px; border-radius: 10px; background: #fff8e1; color: #6b4d00; font-size: 13px; line-height: 1.45; }
    .signin-box, .mismatch { margin-top: 16px; padding: 14px 16px; border-radius: 11px; background: #eef3f8; color: #29435c; font-size: 14px; line-height: 1.45; }
    .signin-box strong { display: block; margin-bottom: 4px; }
    .signin-box p, .mismatch p { margin: 0 0 12px; overflow-wrap: anywhere; }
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
      .restore-details { grid-template-columns: 1fr; }
      .restore-container { padding: 18px 12px; }
    }
  `,
})
export class RestoreFarmComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly auth = inject(AuthService);
  private teamService = inject(TeamService);
  private translate = inject(TranslateService);

  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly preview = signal<FarmRestorePreview | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');

  farmId = '';
  token = '';

  readonly activeEmail = computed(() =>
    (this.auth.currentUser()?.email ?? '').trim().toLowerCase(),
  );

  readonly emailMatches = computed(() => {
    const farm = this.preview();
    return !!farm && this.activeEmail() === farm.ownerEmail.trim().toLowerCase();
  });

  ngOnInit(): void {
    this.farmId = this.route.snapshot.queryParamMap.get('farm')?.trim() ?? '';
    this.token = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    void this.loadRestore();
  }

  private async loadRestore(): Promise<void> {
    if (!this.farmId || !this.token) {
      this.preview.set(null);
      this.loading.set(false);
      this.loadError.set(
        this.translate.instant('RESTORE_FARM.INVALID_LINK'),
      );
      return;
    }
    this.loading.set(true);
    this.loadError.set('');
    this.error.set('');
    this.preview.set(null);
    try {
      this.preview.set(
        await this.teamService.getFarmRestore(this.farmId, this.token),
      );
    } catch (error) {
      this.loadError.set(
        teamErrorMessage(
          error,
          this.translate.instant('RESTORE_FARM.LOAD_FAILED'),
        ),
      );
    } finally {
      this.loading.set(false);
    }
  }

  async refresh(): Promise<void> {
    await this.loadRestore();
  }

  private restorePath(): string {
    return `/restore-farm?farm=${encodeURIComponent(this.farmId)}&token=${encodeURIComponent(this.token)}`;
  }

  goToSignIn(): void {
    void this.router.navigate(['/login'], {
      queryParams: { returnUrl: this.restorePath() },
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
          this.translate.instant('RESTORE_FARM.SWITCH_FAILED'),
        ),
      );
    } finally {
      this.busy.set(false);
    }
  }

  async restore(): Promise<void> {
    if (this.busy() || !this.preview()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.teamService.restoreFarm(this.farmId, this.token);
      await this.auth.refreshProfile();
      await this.router.navigate(['/dashboard'], { replaceUrl: true });
    } catch (error) {
      this.error.set(
        teamErrorMessage(
          error,
          this.translate.instant('RESTORE_FARM.RESTORE_FAILED'),
        ),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
