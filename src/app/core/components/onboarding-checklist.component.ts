import { Component, inject, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { Firestore, doc, docData, updateDoc } from '@angular/fire/firestore';
import { Subscription } from 'rxjs';
import { FarmContextService } from '../services/farm-context.service';

interface ChecklistState {
  visible: boolean;
  dismissed: boolean;
  steps: { key: string; label: string; done: boolean; link: string }[];
}

@Component({
  selector: 'mf-onboarding-checklist',
  standalone: true,
  imports: [CommonModule, RouterLink, MatButtonModule, MatIconModule, MatCardModule],
  template: `
    @if (state().visible && !state().dismissed) {
      <mat-card appearance="outlined" class="onboarding-card">
        <mat-card-content>
          <div class="onboarding-header">
            <h2>Get started</h2>
            <button mat-icon-button aria-label="Dismiss" (click)="dismiss()">
              <mat-icon>close</mat-icon>
            </button>
          </div>
          @for (step of state().steps; track step.key) {
            <a class="onboarding-step" [class.done]="step.done" [routerLink]="step.link">
              <mat-icon>{{ step.done ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon>
              <span>{{ step.label }}</span>
            </a>
          }
        </mat-card-content>
      </mat-card>
    }
  `,
  styles: `
    .onboarding-card { margin: 16px 0; }
    .onboarding-header { display: flex; align-items: center; justify-content: space-between; }
    .onboarding-header h2 { margin: 0; font-size: 16px; }
    .onboarding-step { display: flex; align-items: center; gap: 10px; padding: 8px 0; text-decoration: none; color: rgba(0,0,0,0.75); font-size: 14px; }
    .onboarding-step.done { color: #2e7d32; }
    .onboarding-step mat-icon { font-size: 20px; width: 20px; height: 20px; }
  `,
})
export class OnboardingChecklistComponent {
  private firestore = inject(Firestore);
  private farmContext = inject(FarmContextService);
  private sub?: Subscription;

  readonly state = signal<ChecklistState>({
    visible: false,
    dismissed: false,
    steps: [],
  });

  constructor() {
    effect(() => {
      this.sub?.unsubscribe();
      const farmId = this.farmContext.activeFarmId();
      if (!farmId) {
        this.state.set({ visible: false, dismissed: false, steps: [] });
        return;
      }
      this.sub = docData(doc(this.firestore, `farms/${farmId}`)).subscribe({
        next: (data: any) => this.state.set(this.toState(data)),
        error: () => this.state.set({ visible: false, dismissed: false, steps: [] }),
      });
    });
  }

  private toState(data: any): ChecklistState {
    if (!data || data.planStatus !== 'trial') {
      return { visible: false, dismissed: false, steps: [] };
    }
    const onboarding = data.onboarding || {};
    const steps = [
      {
        key: 'feeds',
        label: 'Import your feeds',
        done: Boolean(onboarding.feedsImportedAt),
        link: '/feeds',
      },
      {
        key: 'targets',
        label: 'Review your targets',
        done: Boolean(onboarding.targetsViewedAt),
        link: '/targets',
      },
      {
        key: 'recipe',
        label: 'Save your first recipe',
        done: Boolean(data.firstOwnRecipeSavedAt),
        link: '/recipes/new',
      },
    ];
    return {
      visible: true,
      dismissed: Boolean(onboarding.dismissedAt),
      steps,
    };
  }

  async dismiss(): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) return;
    try {
      await updateDoc(doc(this.firestore, `farms/${farmId}`), {
        'onboarding.dismissedAt': new Date(),
      });
    } catch {
      // non-critical
    }
  }
}
