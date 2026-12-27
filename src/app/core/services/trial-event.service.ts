import { Injectable, inject } from '@angular/core';
import { Functions, httpsCallable } from '@angular/fire/functions';

/**
 * Phase 1B measurement. Fire-and-forget emitter for analytics events; failures
 * are swallowed so analytics never blocks a user action.
 */
@Injectable({ providedIn: 'root' })
export class TrialEventService {
  private functions = inject(Functions);

  record(type: string, farmId: string, data?: Record<string, unknown>): void {
    const callable = httpsCallable<{ type: string; farmId: string; data?: Record<string, unknown> }, { eventId: string }>(
      this.functions,
      'record_trial_event',
    );
    callable({ type, farmId, data }).catch(() => undefined);
  }

  firstOwnRecipeSaved(farmId: string, recipeId: string): void {
    const callable = httpsCallable<{ farmId: string; recipeId: string }, { firstValue: boolean }>(
      this.functions,
      'record_first_own_recipe_saved',
    );
    callable({ farmId, recipeId }).catch(() => undefined);
  }
}
