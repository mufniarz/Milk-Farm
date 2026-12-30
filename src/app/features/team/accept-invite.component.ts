import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { InvitationPreview, teamRoleKey } from '../../core/models/team.model';
import { AuthService } from '../../core/services/auth.service';
import { LanguageService } from '../../core/services/language.service';
import { TeamService, teamErrorMessage } from '../../core/services/team.service';

/**
 * Invitation destination. Works for a brand-new account or an existing account.
 * New accounts are created without a trial farm/attestation; the server-side
 * acceptance creates the membership and switches the active farm.
 */
@Component({
  selector: 'mf-accept-invite',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    DatePipe,
    MatButtonModule,
    MatCardModule,
    MatDividerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    TranslatePipe,
  ],
  template: `
    <div class="invite-container">
      <div class="invite-card-wrapper">
        <div class="invite-branding">
          <mat-icon class="invite-logo" aria-hidden="true">agriculture</mat-icon>
          <h1 class="invite-brand">RationProfit</h1>
          <p class="invite-brand-sub">Dairy Ration &amp; Margin Balancer</p>
        </div>

        <mat-card appearance="outlined" class="invite-card">
          <mat-card-content>
            @if (loading()) {
              <div class="center" aria-live="polite">
                <mat-spinner diameter="36"></mat-spinner>
                <p class="loading-text">{{ 'ACCEPT_INVITE.LOADING' | translate }}</p>
              </div>
            } @else if (loadError()) {
              <div class="center error-state" role="alert">
                <mat-icon class="error-icon" aria-hidden="true">link_off</mat-icon>
                <h2>{{ 'ACCEPT_INVITE.CANNOT_OPEN' | translate }}</h2>
                <p>{{ loadError() }}</p>
                @if (token) {
                  <button mat-stroked-button type="button" (click)="refresh()">
                    {{ 'ACCEPT_INVITE.TRY_AGAIN' | translate }}
                  </button>
                }
              </div>
            } @else {
              @if (invitation(); as inv) {
              <p class="eyebrow">{{ 'ACCEPT_INVITE.EYEBROW' | translate }}</p>
              <h2>{{ 'ACCEPT_INVITE.HEADING' | translate: { farm: inv.farmName } }}</h2>
              <p class="lede">{{ 'ACCEPT_INVITE.SUBTITLE' | translate }}</p>

              <div class="invite-details">
                <div class="detail">
                  <span class="detail-label">{{ 'ACCEPT_INVITE.FARM_LABEL' | translate }}</span>
                  <span class="detail-value">{{ inv.farmName }}</span>
                </div>
                <div class="detail">
                  <span class="detail-label">{{ 'ACCEPT_INVITE.ROLE_LABEL' | translate }}</span>
                  <span class="detail-value">{{ roleKey(inv.role) | translate }}</span>
                </div>
                <div class="detail full">
                  <span class="detail-label">{{ 'ACCEPT_INVITE.EMAIL_LABEL' | translate }}</span>
                  <span class="detail-value">{{ inv.email }}</span>
                </div>
              </div>

              <p class="meta">
                @if (inv.inviterName) {
                  <span>{{ 'ACCEPT_INVITE.INVITED_BY' | translate: { name: inv.inviterName } }}</span>
                }
                @if (inv.expiresAt) {
                  <span>{{ 'ACCEPT_INVITE.EXPIRES_ON' | translate: { date: (inv.expiresAt | date: 'mediumDate') } }}</span>
                }
              </p>

              @if (error()) {
                <div class="error-message" role="alert">
                  <mat-icon aria-hidden="true">error_outline</mat-icon>
                  <span>{{ error() }}</span>
                </div>
              }

              @if (!inv.acceptAvailable) {
                <div class="blocked" role="alert">
                  <strong>{{ 'ACCEPT_INVITE.BLOCKED_TITLE' | translate }}</strong>
                  <p>
                    {{ (inv.blockedReason === 'seat_limit' ? 'ACCEPT_INVITE.BLOCKED_SEAT' : 'ACCEPT_INVITE.BLOCKED_READ_ONLY') | translate }}
                  </p>
                  <button mat-stroked-button type="button" (click)="refresh()" [disabled]="loading()">
                    {{ 'ACCEPT_INVITE.CHECK_AGAIN' | translate }}
                  </button>
                </div>
              } @else if (!auth.isAuthenticated()) {
                <div class="mode-switch" role="tablist" [attr.aria-label]="'ACCEPT_INVITE.CHOOSE_MODE' | translate">
                  <button
                    type="button"
                    role="tab"
                    [attr.aria-selected]="mode() === 'signin'"
                    [class.active]="mode() === 'signin'"
                    (click)="selectMode('signin')"
                    [disabled]="busy()"
                  >
                    {{ 'ACCEPT_INVITE.EXISTING_ACCOUNT' | translate }}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    [attr.aria-selected]="mode() === 'create'"
                    [class.active]="mode() === 'create'"
                    (click)="selectMode('create')"
                    [disabled]="busy()"
                  >
                    {{ 'ACCEPT_INVITE.NEW_ACCOUNT' | translate }}
                  </button>
                </div>

                @if (mode() === 'signin') {
                  <p class="form-help">{{ 'ACCEPT_INVITE.SIGNIN_HELP' | translate }}</p>
                  <form class="invite-form" (ngSubmit)="signIn()" novalidate>
                    <mat-form-field appearance="outline" class="full-width">
                      <mat-label>{{ 'ACCEPT_INVITE.EMAIL_LABEL' | translate }}</mat-label>
                      <input matInput type="email" [ngModel]="inv.email" name="signinEmail" [disabled]="true" />
                    </mat-form-field>
                    <mat-form-field appearance="outline" class="full-width">
                      <mat-label>{{ 'ACCEPT_INVITE.PASSWORD_LABEL' | translate }}</mat-label>
                      <input
                        matInput
                        [type]="hidePassword() ? 'password' : 'text'"
                        name="signinPassword"
                        autocomplete="current-password"
                        [(ngModel)]="password"
                      />
                      <button
                        mat-icon-button
                        matSuffix
                        type="button"
                        (click)="hidePassword.set(!hidePassword())"
                        [attr.aria-label]="(hidePassword() ? 'ACCEPT_INVITE.SHOW_PASSWORD' : 'ACCEPT_INVITE.HIDE_PASSWORD') | translate"
                      >
                        <mat-icon>{{ hidePassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
                      </button>
                    </mat-form-field>
                    <button
                      mat-flat-button
                      color="primary"
                      type="submit"
                      class="primary-action"
                      [disabled]="busy() || !password"
                    >
                      {{ (busy() ? 'ACCEPT_INVITE.SIGNING_IN' : 'ACCEPT_INVITE.SIGN_IN') | translate }}
                    </button>
                  </form>
                  <mat-divider class="divider"></mat-divider>
                  <button
                    mat-stroked-button
                    type="button"
                    class="google-btn"
                    (click)="signInWithGoogle()"
                    [disabled]="busy()"
                  >
                    <mat-icon aria-hidden="true">login</mat-icon>
                    {{ 'ACCEPT_INVITE.GOOGLE' | translate }}
                  </button>
                  <a routerLink="/reset-password" class="text-link">{{ 'ACCEPT_INVITE.FORGOT_PASSWORD' | translate }}</a>
                } @else {
                  <p class="form-help">{{ 'ACCEPT_INVITE.SIGNUP_HELP' | translate: { farm: inv.farmName } }}</p>
                  <form class="invite-form" (ngSubmit)="createAccount()" novalidate>
                    <mat-form-field appearance="outline" class="full-width">
                      <mat-label>{{ 'ACCEPT_INVITE.EMAIL_LABEL' | translate }}</mat-label>
                      <input matInput type="email" [ngModel]="inv.email" name="createEmail" [disabled]="true" />
                    </mat-form-field>
                    <mat-form-field appearance="outline" class="full-width">
                      <mat-label>{{ 'ACCEPT_INVITE.FULL_NAME_LABEL' | translate }}</mat-label>
                      <input matInput type="text" name="displayName" autocomplete="name" maxlength="100" [(ngModel)]="displayName" />
                    </mat-form-field>
                    <mat-form-field appearance="outline" class="full-width">
                      <mat-label>{{ 'ACCEPT_INVITE.PASSWORD_LABEL' | translate }}</mat-label>
                      <input
                        matInput
                        [type]="hidePassword() ? 'password' : 'text'"
                        name="newPassword"
                        autocomplete="new-password"
                        [(ngModel)]="newPassword"
                      />
                      <button
                        mat-icon-button
                        matSuffix
                        type="button"
                        (click)="hidePassword.set(!hidePassword())"
                        [attr.aria-label]="(hidePassword() ? 'ACCEPT_INVITE.SHOW_PASSWORD' : 'ACCEPT_INVITE.HIDE_PASSWORD') | translate"
                      >
                        <mat-icon>{{ hidePassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
                      </button>
                    </mat-form-field>
                    <mat-form-field appearance="outline" class="full-width">
                      <mat-label>{{ 'ACCEPT_INVITE.CONFIRM_PASSWORD_LABEL' | translate }}</mat-label>
                      <input matInput type="password" name="confirmPassword" autocomplete="new-password" [(ngModel)]="confirmPassword" />
                    </mat-form-field>
                    <button
                      mat-flat-button
                      color="primary"
                      type="submit"
                      class="primary-action"
                      [disabled]="busy() || !displayName.trim() || !newPassword || !confirmPassword"
                    >
                      {{ (busy() ? 'ACCEPT_INVITE.CREATING' : 'ACCEPT_INVITE.CREATE_AND_ACCEPT') | translate }}
                    </button>
                  </form>
                }
              } @else if (!emailMatches()) {
                <div class="mismatch" role="alert">
                  <strong>{{ 'ACCEPT_INVITE.WRONG_ACCOUNT_TITLE' | translate: { email: inv.email } }}</strong>
                  <p>{{ 'ACCEPT_INVITE.WRONG_ACCOUNT_HELP' | translate: { current: activeEmail(), email: inv.email } }}</p>
                  <button
                    mat-flat-button
                    color="primary"
                    type="button"
                    (click)="switchAccount()"
                    [disabled]="busy()"
                  >
                    {{ 'ACCEPT_INVITE.SWITCH_ACCOUNT' | translate }}
                  </button>
                </div>
              } @else {
                <p class="signed-in">{{ 'ACCEPT_INVITE.SIGNED_IN_AS' | translate: { email: activeEmail() } }}</p>
                <button
                  mat-flat-button
                  color="primary"
                  type="button"
                  class="primary-action"
                  (click)="accept()"
                  [disabled]="busy()"
                >
                  {{ (busy() ? 'ACCEPT_INVITE.ACCEPTING' : 'ACCEPT_INVITE.ACCEPT') | translate }}
                </button>
                <button
                  mat-button
                  type="button"
                  class="text-button"
                  (click)="switchAccount()"
                  [disabled]="busy()"
                >
                  {{ 'ACCEPT_INVITE.NOT_YOU' | translate }}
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
    .invite-container {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%);
      padding: 24px 16px;
    }
    .invite-card-wrapper { width: 100%; max-width: 520px; }
    .invite-branding { margin-bottom: 24px; text-align: center; }
    .invite-logo { width: 48px; height: 48px; font-size: 48px; color: #4ecca3; }
    .invite-brand { margin: 8px 0 0; color: #ffffff; font-size: 28px; font-weight: 700; letter-spacing: -0.5px; }
    .invite-brand-sub { margin: 2px 0 0; color: rgba(255,255,255,0.6); font-size: 13px; }
    .invite-card { border-radius: 16px !important; }
    .eyebrow { margin: 0 0 6px; color: #146c5a; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
    .invite-card h2 { margin: 0 0 8px; color: #102a2a; font-size: 24px; line-height: 1.2; }
    .lede { margin: 0 0 18px; color: rgba(0,0,0,0.6); font-size: 14px; line-height: 1.45; }
    .invite-details { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
    .detail { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid #e6eaf0; border-radius: 10px; min-width: 0; }
    .detail.full { grid-column: 1 / -1; }
    .detail-label { color: #6b7a90; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
    .detail-value { color: #1a1a2e; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
    .meta { display: flex; flex-wrap: wrap; gap: 6px 12px; margin: 0 0 10px; color: rgba(0,0,0,0.55); font-size: 12px; }
    .mode-switch { display: flex; gap: 6px; margin: 16px 0 0; padding: 4px; border-radius: 12px; background: #f1f4f8; }
    .mode-switch button { flex: 1 1 50%; border: 0; border-radius: 9px; background: transparent; color: #52606d; padding: 9px 8px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
    .mode-switch button.active { background: #ffffff; color: #102a2a; box-shadow: 0 1px 4px rgba(16,42,42,0.12); }
    .mode-switch button:disabled { cursor: default; opacity: 0.7; }
    .form-help { margin: 14px 0 4px; color: rgba(0,0,0,0.6); font-size: 13px; line-height: 1.45; }
    .invite-form { display: flex; flex-direction: column; gap: 2px; margin-top: 10px; }
    .full-width { width: 100%; }
    .primary-action { width: 100%; height: 46px; border-radius: 12px !important; font-size: 15px; margin-top: 4px; }
    .divider { margin: 20px 0 14px; }
    .google-btn { width: 100%; height: 44px; border-radius: 12px !important; gap: 8px; }
    .text-link { display: inline-block; margin-top: 12px; color: #146c5a; font-size: 13px; font-weight: 500; text-decoration: none; }
    .text-link:hover { text-decoration: underline; }
    .text-button { display: block; margin: 8px auto 0; color: #146c5a; font-size: 13px; }
    .signed-in { margin: 14px 0; color: rgba(0,0,0,0.65); font-size: 14px; overflow-wrap: anywhere; }
    .error-message { display: flex; align-items: flex-start; gap: 8px; margin: 10px 0 12px; padding: 11px 13px; border-radius: 9px; background: #fdecea; color: #b3261e; font-size: 13px; line-height: 1.4; }
    .error-message mat-icon { flex: 0 0 auto; width: 20px; height: 20px; font-size: 20px; }
    .blocked, .mismatch { margin-top: 16px; padding: 14px 16px; border-radius: 11px; background: #fff8e1; color: #6b4d00; font-size: 14px; line-height: 1.45; }
    .mismatch { background: #eef3f8; color: #29435c; }
    .blocked p, .mismatch p { margin: 6px 0 12px; }
    .center { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 24px 0; text-align: center; color: rgba(0,0,0,0.65); }
    .loading-text { margin: 0; font-size: 14px; }
    .error-state h2 { margin: 4px 0 0; font-size: 20px; }
    .error-state p { margin: 0 0 8px; font-size: 14px; line-height: 1.45; }
    .error-icon { width: 40px; height: 40px; font-size: 40px; color: #b3261e; }
    .legal-links { display: flex; justify-content: center; gap: 6px; margin-top: 16px; color: rgba(255,255,255,0.7); font-size: 13px; }
    .legal-links a { color: rgba(255,255,255,0.9); text-decoration: none; }
    .legal-links a:hover { text-decoration: underline; }
    @media (max-width: 420px) {
      .invite-details { grid-template-columns: 1fr; }
      .invite-container { padding: 18px 12px; }
    }
  `,
})
export class AcceptInviteComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly auth = inject(AuthService);
  private teamService = inject(TeamService);
  private language = inject(LanguageService);
  private translate = inject(TranslateService);

  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly invitation = signal<InvitationPreview | null>(null);
  readonly mode = signal<'signin' | 'create'>('signin');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly hidePassword = signal(true);
  readonly signedInEmail = signal('');
  readonly roleKey = teamRoleKey;

  token = '';
  password = '';
  displayName = '';
  newPassword = '';
  confirmPassword = '';

  readonly activeEmail = computed(() => {
    const live = this.auth.currentUser()?.email ?? '';
    return (live || this.signedInEmail()).trim().toLowerCase();
  });

  readonly emailMatches = computed(() => {
    const invite = this.invitation();
    return !!invite && this.activeEmail() === invite.email.trim().toLowerCase();
  });

  ngOnInit(): void {
    this.token = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    void this.loadInvitation();
  }

  private async loadInvitation(): Promise<void> {
    if (!this.token) {
      this.invitation.set(null);
      this.loading.set(false);
      this.loadError.set(this.translate.instant('ACCEPT_INVITE.INVALID_LINK'));
      return;
    }
    this.loading.set(true);
    this.loadError.set('');
    this.error.set('');
    this.invitation.set(null);
    try {
      this.invitation.set(await this.teamService.getInvitation(this.token));
    } catch (error) {
      this.loadError.set(
        teamErrorMessage(error, this.translate.instant('ACCEPT_INVITE.LOAD_FAILED')),
      );
    } finally {
      this.loading.set(false);
    }
  }

  async refresh(): Promise<void> {
    await this.loadInvitation();
  }

  selectMode(mode: 'signin' | 'create'): void {
    this.mode.set(mode);
    this.error.set('');
  }

  async signIn(): Promise<void> {
    const invite = this.invitation();
    if (!invite || this.busy() || !this.password) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.signedInEmail.set(
        await this.auth.signInForInvitationWithEmail(invite.email, this.password),
      );
      this.password = '';
    } catch (error) {
      this.error.set(
        teamErrorMessage(error, this.translate.instant('ACCEPT_INVITE.SIGNIN_FAILED')),
      );
    } finally {
      this.busy.set(false);
    }
  }

  async signInWithGoogle(): Promise<void> {
    const invite = this.invitation();
    if (!invite || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.signedInEmail.set(await this.auth.signInForInvitationWithGoogle());
    } catch (error) {
      this.error.set(
        teamErrorMessage(error, this.translate.instant('ACCEPT_INVITE.GOOGLE_FAILED')),
      );
    } finally {
      this.busy.set(false);
    }
  }

  async createAccount(): Promise<void> {
    const invite = this.invitation();
    if (!invite || this.busy()) return;
    const name = this.displayName.trim();
    if (!name) {
      this.error.set(this.translate.instant('ACCEPT_INVITE.NAME_REQUIRED'));
      return;
    }
    if (this.newPassword.length < 6) {
      this.error.set(this.translate.instant('ACCEPT_INVITE.PASSWORD_MIN'));
      return;
    }
    if (this.newPassword !== this.confirmPassword) {
      this.error.set(this.translate.instant('ACCEPT_INVITE.MISMATCH'));
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const email = await this.auth.createAccountForInvitation(
        invite.email,
        this.newPassword,
        name,
      );
      this.signedInEmail.set(email);
      await this.performAccept(name);
    } catch (error) {
      this.error.set(
        teamErrorMessage(error, this.translate.instant('ACCEPT_INVITE.CREATE_FAILED')),
      );
    } finally {
      this.busy.set(false);
    }
  }

  async accept(): Promise<void> {
    const invite = this.invitation();
    if (!invite || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.performAccept();
    } catch (error) {
      this.error.set(
        teamErrorMessage(error, this.translate.instant('ACCEPT_INVITE.ACCEPT_FAILED')),
      );
    } finally {
      this.busy.set(false);
    }
  }

  async switchAccount(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.signOutForInvitation();
      this.signedInEmail.set('');
      this.password = '';
      this.newPassword = '';
      this.confirmPassword = '';
      this.displayName = '';
      this.mode.set('signin');
    } catch (error) {
      this.error.set(
        teamErrorMessage(error, this.translate.instant('ACCEPT_INVITE.SWITCH_FAILED')),
      );
    } finally {
      this.busy.set(false);
    }
  }

  private async performAccept(displayName?: string): Promise<void> {
    await this.teamService.acceptInvitation({
      token: this.token,
      ...(displayName ? { displayName } : {}),
      language: this.language.current(),
    });
    await this.auth.refreshProfile();
    await this.router.navigate(['/dashboard'], { replaceUrl: true });
  }
}
