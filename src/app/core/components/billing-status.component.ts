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

type PaidPlan = 'starter' | 'professional';
type Cycle = 'monthly' | 'annual';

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
        @if (isOwner() && canCheckout()) {
          <div class="plan-picker">
            <div class="picker-row" role="group" aria-label="Plan">
              <button type="button" class="choice" [class.active]="selectedPlan() === 'starter'" (click)="selectedPlan.set('starter')">Starter</button>
              <button type="button" class="choice" [class.active]="selectedPlan() === 'professional'" (click)="selectedPlan.set('professional')">Professional</button>
            </div>
            <div class="picker-row" role="group" aria-label="Billing cycle">
              <button type="button" class="choice" [class.active]="selectedCycle() === 'monthly'" (click)="selectedCycle.set('monthly')">Monthly</button>
              <button type="button" class="choice" [class.active]="selectedCycle() === 'annual'" (click)="selectedCycle.set('annual')">Annual</button>
            </div>
            <button mat-flat-button color="primary" [disabled]="upgrading()" (click)="upgrade()">
              Upgrade — {{ selectedPlan() === 'starter' ? 'Starter' : 'Professional' }} {{ currencySymbol() }}{{ selectedPrice() }}/{{ selectedCycle() === 'monthly' ? 'mo' : 'yr' }}
            </button>
          </div>
        }
        @if (isOwner() && hasBillingPortal()) {
          <button mat-stroked-button class="portal-btn" [disabled]="portalLoading()" (click)="manageBilling()">
            Manage billing
          </button>
        }
        @if (checkoutNote()) {
          <p class="note">{{ checkoutNote() }}</p>
        }
        @if (portalNote()) {
          <p class="note">{{ portalNote() }}</p>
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
    .portal-btn { margin-top: 8px; }
    .plan-picker { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
    .picker-row { display: flex; gap: 8px; }
    .choice { border: 1px solid rgba(0,0,0,0.25); background: transparent; color: rgba(0,0,0,0.75); padding: 5px 12px; border-radius: 999px; font-size: 13px; cursor: pointer; }
    .choice.active { background: #1a1a3e; border-color: #1a1a3e; color: #fff; font-weight: 600; }
  `,
})
export class BillingStatusComponent {
  private functions = inject(Functions);
  private farmContext = inject(FarmContextService);

  readonly currencySymbol = this.farmContext.currencySymbol;
  readonly status = signal<BillingStatus | null>(null);
  readonly upgrading = signal(false);
  readonly checkoutNote = signal('');
  readonly portalLoading = signal(false);
  readonly portalNote = signal('');
  readonly selectedPlan = signal<PaidPlan>('starter');
  readonly selectedCycle = signal<Cycle>('monthly');
  private statusRequest = 0;

  constructor() {
    effect(() => {
      const farmId = this.farmContext.activeFarmId();
      this.farmContext.farmRevision();
      if (!farmId) {
        this.status.set(null);
        return;
      }
      const request = ++this.statusRequest;
      const callable = httpsCallable<{ farmId: string }, BillingStatus>(this.functions, 'get_billing_status');
      callable({ farmId })
        .then((r) => {
          if (request !== this.statusRequest) return;
          this.status.set(r.data);
          if (r.data.plan === 'professional' || r.data.plan === 'starter') {
            this.selectedPlan.set(r.data.plan);
          }
        })
        .catch(() => {
          if (request === this.statusRequest) this.status.set(null);
        });
    });
  }

  isOwner(): boolean {
    return this.farmContext.activeRole() === 'owner';
  }

  planLabel(): string {
    return PLAN_LABELS[this.status()?.plan ?? ''] ?? this.status()?.plan ?? 'No plan';
  }

  planPrice(plan: PaidPlan, cycle: Cycle): number {
    if (plan === 'professional') return cycle === 'annual' ? 890 : 89;
    return cycle === 'annual' ? 390 : 39;
  }

  selectedPrice(): number {
    return this.planPrice(this.selectedPlan(), this.selectedCycle());
  }

  canCheckout(): boolean {
    const s = this.status();
    if (!s || (s.plan ?? '') === 'enterprise') return false;
    return s.planStatus === 'trial' || s.planStatus === 'grace' || s.planStatus === 'dormant';
  }

  hasBillingPortal(): boolean {
    const s = this.status();
    return !!s && !s.manualBilling && (s.plan === 'starter' || s.plan === 'professional');
  }

  async manageBilling(): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) return;
    this.portalLoading.set(true);
    this.portalNote.set('');
    try {
      const callable = httpsCallable<{ farmId: string }, { available: boolean; url: string | null }>(
        this.functions,
        'create_portal_session',
      );
      const result = await callable({ farmId });
      if (!result.data.available) {
        this.portalNote.set('Billing portal is not available yet.');
      } else if (result.data.url) {
        window.location.href = result.data.url;
      }
    } catch {
      this.portalNote.set('Could not open the billing portal. Please try again.');
    } finally {
      this.portalLoading.set(false);
    }
  }

  async upgrade(): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) return;
    this.upgrading.set(true);
    this.checkoutNote.set('');
    try {
      const callable = httpsCallable<{ farmId: string; plan: PaidPlan; cycle: Cycle }, { available: boolean; url: string | null }>(
        this.functions,
        'create_checkout_session',
      );
      const result = await callable({ farmId, plan: this.selectedPlan(), cycle: this.selectedCycle() });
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
