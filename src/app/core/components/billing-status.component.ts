import { Component, inject, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { FarmContextService } from '../services/farm-context.service';

interface BillingStatus {
  plan: string | null;
  planStatus: string | null;
  seatLimit: number | null;
  activeSeats: number;
  seatLimitExceeded: boolean;
  manualBilling: boolean;
}

const PLAN_LABELS: Record<string, string> = {
  trial: 'Free trial',
  starter: 'Starter',
  professional: 'Professional',
  enterprise: 'Enterprise',
  legacy: 'Legacy',
};

@Component({
  selector: 'mf-billing-status',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatCardModule, MatIconModule],
  template: `
    <mat-card appearance="outlined" class="billing-card">
      <mat-card-content>
        <h2>Plan</h2>
        <p class="plan-line">
          <strong>{{ planLabel() }}</strong>
          <span class="status">{{ status()?.planStatus ?? '' }}</span>
        </p>
        @if (status()?.seatLimit != null) {
          <p class="seats">{{ status()?.activeSeats }} / {{ status()?.seatLimit }} seats</p>
        }
        @if (status()?.seatLimitExceeded) {
          <p class="warning">Seat limit exceeded — upgrade or remove members.</p>
        }
        @if (isOwner() && (status()?.plan ?? '') !== 'enterprise') {
          <button mat-flat-button color="primary" [disabled]="upgrading()" (click)="upgrade()">
            {{ 'Upgrade' }}
          </button>
        }
        @if (checkoutNote()) {
          <p class="note">{{ checkoutNote() }}</p>
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    .billing-card { margin: 16px 0; }
    .billing-card h2 { margin: 0 0 8px; font-size: 16px; }
    .plan-line { display: flex; gap: 10px; align-items: baseline; margin: 0 0 6px; }
    .status { color: rgba(0,0,0,0.55); font-size: 13px; text-transform: capitalize; }
    .seats { margin: 0 0 6px; color: rgba(0,0,0,0.7); font-size: 14px; }
    .warning { color: #c62828; font-size: 13px; }
    .note { color: rgba(0,0,0,0.55); font-size: 13px; margin-top: 8px; }
  `,
})
export class BillingStatusComponent {
  private functions = inject(Functions);
  private farmContext = inject(FarmContextService);

  readonly status = signal<BillingStatus | null>(null);
  readonly upgrading = signal(false);
  readonly checkoutNote = signal('');

  constructor() {
    effect(() => {
      const farmId = this.farmContext.activeFarmId();
      if (!farmId) {
        this.status.set(null);
        return;
      }
      const callable = httpsCallable<{ farmId: string }, BillingStatus>(this.functions, 'get_billing_status');
      callable({ farmId })
        .then((r) => this.status.set(r.data))
        .catch(() => this.status.set(null));
    });
  }

  isOwner(): boolean {
    return this.farmContext.activeRole() === 'owner';
  }

  planLabel(): string {
    return PLAN_LABELS[this.status()?.plan ?? ''] ?? this.status()?.plan ?? 'No plan';
  }

  async upgrade(): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) return;
    this.upgrading.set(true);
    this.checkoutNote.set('');
    try {
      const callable = httpsCallable<{ farmId: string }, { available: boolean; url: string | null }>(
        this.functions,
        'create_checkout_session',
      );
      const result = await callable({ farmId });
      if (!result.data.available) {
        this.checkoutNote.set('Billing is not available yet — checkout is being set up.');
      } else if (result.data.url) {
        window.location.href = result.data.url;
      }
    } catch {
      this.checkoutNote.set('Could not start checkout. Please try again.');
    } finally {
      this.upgrading.set(false);
    }
  }
}
