import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../services/auth.service';
import { LanguageService } from '../services/language.service';

@Component({
  selector: 'mf-setup',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatProgressSpinnerModule, TranslatePipe],
  template: `
    <div class="setup-page">
      <mat-card appearance="outlined" class="setup-card">
        <mat-card-content>
          <h1>{{ 'SETUP.TITLE' | translate }}</h1>
          <p>{{ 'SETUP.BODY' | translate }}</p>
          <label class="attest-row">
            <input type="checkbox" [(ngModel)]="usAttestation" name="usAttestation" id="setup-us-attestation" />
            <span>{{ 'AUTH.US_ATTESTATION' | translate }}</span>
          </label>
          @if (failed()) {
            <p class="error">{{ 'SETUP.FAILED' | translate }}</p>
          }
          @if (attempts() >= 3) {
            <p class="support">{{ 'SETUP.SUPPORT' | translate }}</p>
          } @else {
            <button mat-flat-button color="primary" [disabled]="loading() || !usAttestation" (click)="retry()">
              @if (loading()) { <mat-spinner diameter="20"></mat-spinner> }
              @else { {{ (failed() ? 'SETUP.RETRY' : 'SETUP.START') | translate }} }
            </button>
          }
        </mat-card-content>
      </mat-card>
    </div>
  `,
  styles: `
    .setup-page { display: flex; justify-content: center; padding: 64px 16px; }
    .setup-card { max-width: 480px; width: 100%; }
    .error { color: #c62828; }
    .support { color: rgba(0, 0, 0, 0.6); }
    .attest-row { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; margin: 8px 0 16px; }
  `,
})
export class SetupComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  private language = inject(LanguageService);
  usAttestation = false;
  loading = signal(false);
  failed = signal(false);
  attempts = signal(0);

  async retry(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    this.attempts.update((n) => n + 1);
    try {
      await this.auth.startTrial(false, undefined, 'USD', this.language.current(), this.usAttestation);
      this.router.navigate(['/dashboard']);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }
}
