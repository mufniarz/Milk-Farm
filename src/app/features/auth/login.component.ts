import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDividerModule } from '@angular/material/divider';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { LanguageService } from '../../core/services/language.service';
import { FirebaseFirestorePort } from '../../core/services/firebase-ports';

@Component({
  selector: 'mf-login',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatDividerModule,
    MatProgressSpinnerModule,
    TranslatePipe,
  ],
  template: `
    <div class="auth-container">
      <div class="auth-card-wrapper">
        <div class="auth-branding">
          <mat-icon class="auth-logo">agriculture</mat-icon>
          <h1 class="auth-title">RationProfit</h1>
          <p class="auth-subtitle">Dairy Ration &amp; Margin Balancer</p>
          <div class="lang-switch" role="group" aria-label="Language">
            <button type="button" [class.active]="language.current() === 'en'" (click)="useLanguage('en')">English</button>
            <button type="button" [class.active]="language.current() === 'it'" (click)="useLanguage('it')">Italiano</button>
          </div>
        </div>

        <mat-card class="auth-card" appearance="outlined">
          <mat-card-header>
            <mat-card-title>{{ 'AUTH.LOGIN' | translate }}</mat-card-title>
          </mat-card-header>

          <mat-card-content>

            @if (error()) {
              <div class="error-message">
                <mat-icon>error_outline</mat-icon>
                {{ error() }}
              </div>
            }

            <form (ngSubmit)="login()" class="auth-form">
              <mat-form-field appearance="outline" class="full-width">
                <mat-label>{{ 'AUTH.EMAIL' | translate }}</mat-label>
                <input
                  matInput
                  type="email"
                  [(ngModel)]="email"
                  name="email"
                  required
                  id="login-email"
                />
                <mat-icon matPrefix>email</mat-icon>
              </mat-form-field>

              <mat-form-field appearance="outline" class="full-width">
                <mat-label>{{ 'AUTH.PASSWORD' | translate }}</mat-label>
                <input
                  matInput
                  [type]="hidePassword() ? 'password' : 'text'"
                  [(ngModel)]="password"
                  name="password"
                  required
                  id="login-password"
                />
                <mat-icon matPrefix>lock</mat-icon>
                <button
                  mat-icon-button
                  matSuffix
                  type="button"
                  (click)="hidePassword.set(!hidePassword())"
                >
                  <mat-icon>{{ hidePassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
                </button>
              </mat-form-field>

              <button
                mat-flat-button
                color="primary"
                type="submit"
                class="full-width auth-submit"
                [disabled]="loading()"
                id="login-submit"
              >
                @if (loading()) {
                  <mat-spinner diameter="20"></mat-spinner>
                } @else {
                  {{ 'AUTH.LOGIN' | translate }}
                }
              </button>

              <a routerLink="/reset-password" class="forgot-password-link" id="login-forgot-password">
                {{ 'AUTH.FORGOT_PASSWORD' | translate }}
              </a>
            </form>

            <mat-divider class="auth-divider"></mat-divider>

            <button
              mat-stroked-button
              class="full-width google-btn"
              (click)="loginWithGoogle()"
              [disabled]="loading()"
              id="login-google"
            >
              <mat-icon>login</mat-icon>
              {{ 'AUTH.LOGIN_WITH_GOOGLE' | translate }}
            </button>
          </mat-card-content>

          @if (signupEnabled()) {
          <mat-card-actions align="end">
            <span class="auth-link-text">
              {{ 'AUTH.NO_ACCOUNT' | translate }}
              <a routerLink="/register" class="auth-link">
                {{ 'AUTH.REGISTER_HERE' | translate }}
              </a>
            </span>
          </mat-card-actions>
          }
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
    .auth-container {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, #0f0c29 0%, #302b63 50%, #24243e 100%);
      padding: 16px;
    }

    .legal-links { margin-top: 16px; text-align: center; font-size: 13px; color: rgba(255,255,255,0.7); }
    .legal-links a { color: rgba(255,255,255,0.9); text-decoration: none; }
    .legal-links a:hover { text-decoration: underline; }
    .lang-switch { display: flex; gap: 8px; justify-content: center; margin-top: 10px; }
    .lang-switch button { border: 1px solid rgba(255,255,255,0.4); background: transparent; color: rgba(255,255,255,0.85); padding: 4px 10px; border-radius: 999px; font-size: 12px; cursor: pointer; }
    .lang-switch button.active { background: #4ecca3; border-color: #4ecca3; color: #0f0c29; font-weight: 600; }
    .auth-card-wrapper {
      width: 100%;
      max-width: 440px;
    }

    .auth-branding {
      text-align: center;
      margin-bottom: 32px;
    }

    .auth-logo {
      font-size: 56px;
      width: 56px;
      height: 56px;
      color: #4ecca3;
      margin-bottom: 12px;
    }

    .auth-title {
      color: #ffffff;
      font-size: 32px;
      font-weight: 700;
      margin: 0;
      letter-spacing: -1px;
    }

    .auth-subtitle {
      color: rgba(255, 255, 255, 0.6);
      font-size: 14px;
      margin: 4px 0 0;
    }

    .auth-card {
      border-radius: 16px !important;
      padding: 24px;
    }

    .auth-form {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 16px;
    }

    .full-width {
      width: 100%;
    }

    .auth-submit {
      height: 48px;
      font-size: 16px;
      border-radius: 12px !important;
      margin-top: 8px;
    }

    .auth-divider {
      margin: 24px 0;
    }

    .google-btn {
      height: 48px;
      border-radius: 12px !important;
      gap: 8px;
    }

    .error-message {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 12px 16px;
      background: rgba(244, 67, 54, 0.1);
      color: #f44336;
      border-radius: 8px;
      font-size: 14px;
      margin-bottom: 8px;
    }

    .auth-link-text {
      font-size: 14px;
      color: rgba(0, 0, 0, 0.6);
    }

    .auth-link {
      color: #4ecca3;
      text-decoration: none;
      font-weight: 500;
    }

    .auth-link:hover {
      text-decoration: underline;
    }

    .forgot-password-link {
      justify-content: flex-start;
      padding-left: 0;
      color: #4ecca3 !important;
      font-size: 13px;
      margin-top: 4px;
      height: auto;
      cursor: pointer;
    }
  `,
})
export class LoginComponent implements OnInit {
  private authService = inject(AuthService);
  readonly language = inject(LanguageService);
  private firestorePort = inject(FirebaseFirestorePort);
  private route = inject(ActivatedRoute);
  signupEnabled = signal(false);

  email = '';
  password = '';
  loading = signal(false);
  error = signal('');
  hidePassword = signal(true);

  useLanguage(lang: string): void {
    this.language.use(lang);
  }

  async login(): Promise<void> {
    if (!this.email || !this.password) return;

    this.loading.set(true);
    this.error.set('');

    try {
      await this.authService.loginWithEmail(
        this.email,
        this.password,
        this.returnUrl(),
      );
    } catch (e: any) {
      this.error.set(e.message || 'Login failed');
    } finally {
      this.loading.set(false);
    }
  }

  async ngOnInit(): Promise<void> {
    try {
      const flags = await this.firestorePort.getDoc(this.firestorePort.doc('system/featureFlags'));
      this.signupEnabled.set(flags.data()?.['phase1Trial'] === true);
    } catch {
      this.signupEnabled.set(false);
    }
  }

  async loginWithGoogle(): Promise<void> {
    this.loading.set(true);
    this.error.set('');

    try {
      await this.authService.loginWithGoogle(this.returnUrl());
    } catch (e: any) {
      this.error.set(e.message || 'Google login failed');
    } finally {
      this.loading.set(false);
    }
  }

  private returnUrl(): string | undefined {
    return this.route.snapshot.queryParamMap.get('returnUrl') ?? undefined;
  }

}
