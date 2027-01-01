import { Component, computed, inject, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { Firestore, doc, docData } from '@angular/fire/firestore';
import { Subscription } from 'rxjs';
import { FarmContextService } from '../services/farm-context.service';

type BannerState = {
  kind: 'none' | 'trial' | 'grace' | 'dormant';
  daysLeft: number;
};

@Component({
  selector: 'mf-trial-banner',
  standalone: true,
  imports: [CommonModule, RouterLink, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    @if (state().kind !== 'none') {
      <div class="trial-banner" [class]="state().kind">
        <mat-icon>{{
          state().kind === 'trial' ? 'hourglass_top' : 'lock'
        }}</mat-icon>
        <span class="trial-banner-text">
          @if (state().kind === 'trial') {
            @if (state().daysLeft > 0) {
              {{ 'TRIAL_BANNER.DAYS_LEFT' | translate: { days: state().daysLeft } }}
            } @else {
              {{ 'TRIAL_BANNER.ENDS_TODAY' | translate }}
            }
          } @else if (state().kind === 'grace') {
            {{ 'TRIAL_BANNER.GRACE' | translate }}
          } @else {
            {{ 'TRIAL_BANNER.DORMANT' | translate }}
          }
        </span>
        @if (canUpgrade()) {
          <a mat-button color="accent" routerLink="/pricing">
            {{ 'TRIAL_BANNER.UPGRADE' | translate }}
          </a>
        }
      </div>
    }
  `,
  styles: `
    .trial-banner {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 16px;
      border-radius: 10px;
      margin: 8px 16px 0;
      font-size: 14px;
    }
    .trial-banner.trial { background: rgba(46, 125, 50, 0.12); color: #2e7d32; }
    .trial-banner.grace, .trial-banner.dormant { background: rgba(230, 81, 0, 0.12); color: #e65100; }
    .trial-banner-text { flex: 1; }
  `,
})
export class TrialBannerComponent {
  private firestore = inject(Firestore);
  private farmContext = inject(FarmContextService);
  private sub?: Subscription;
  readonly state = signal<BannerState>({ kind: 'none', daysLeft: 0 });
  readonly canUpgrade = computed(() => this.farmContext.canViewPricing());

  constructor() {
    effect(() => {
      this.sub?.unsubscribe();
      const farmId = this.farmContext.activeFarmId();
      if (!farmId) {
        this.state.set({ kind: 'none', daysLeft: 0 });
        return;
      }
      this.sub = docData(doc(this.firestore, `farms/${farmId}`)).subscribe({
        next: (data) => this.state.set(this.toState(data)),
        error: () => this.state.set({ kind: 'none', daysLeft: 0 }),
      });
    });
  }

  private toState(data: any): BannerState {
    const status = data?.planStatus;
    if (status === 'trial') {
      const ends = data?.trialEndsAt;
      const ms = ends?.toMillis ? ends.toMillis() : Date.parse(ends ?? '');
      const daysLeft = Number.isFinite(ms) ? Math.ceil((ms - Date.now()) / 86_400_000) : 0;
      return { kind: 'trial', daysLeft };
    }
    if (status === 'grace') return { kind: 'grace', daysLeft: 0 };
    if (status === 'dormant') return { kind: 'dormant', daysLeft: 0 };
    return { kind: 'none', daysLeft: 0 };
  }
}
