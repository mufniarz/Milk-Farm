import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { FarmContextService } from '../../core/services/farm-context.service';
import { TeamService, teamErrorMessage } from '../../core/services/team.service';

/**
 * Owner-only Danger zone. The typed farm name is the confirmation; the callable
 * verifies the name and owner again. On success the owner lands on the restore
 * page while the emailed restore link remains the durable way back.
 */
@Component({
  selector: 'mf-farm-deletion',
  standalone: true,
  imports: [
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    TranslatePipe,
  ],
  template: `
    <mat-card
      appearance="outlined"
      class="settings-card deletion-card"
      id="farm-deletion-card"
    >
      <mat-card-content>
        <h2>{{ 'FARM_DELETION.TITLE' | translate }}</h2>
        <p class="help">{{ 'FARM_DELETION.HELP' | translate }}</p>
        <ul class="warnings">
          <li>{{ 'FARM_DELETION.WARNING_ACCESS' | translate }}</li>
          <li>{{ 'FARM_DELETION.WARNING_BILLING' | translate }}</li>
          <li>{{ 'FARM_DELETION.WARNING_EMAILS' | translate }}</li>
        </ul>

        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }

        <mat-form-field appearance="outline" class="confirm-field">
          <mat-label>{{ 'FARM_DELETION.CONFIRM_LABEL' | translate }}</mat-label>
          <input
            matInput
            id="delete-farm-confirmation"
            name="deleteFarmConfirmation"
            autocomplete="off"
            [value]="typedName()"
            [placeholder]="farmName()"
            (input)="onTypedName($any($event.target).value)"
          />
          <mat-hint>{{ 'FARM_DELETION.CONFIRM_HELPER' | translate: { farm: farmName() } }}</mat-hint>
        </mat-form-field>

        <label class="ack-row">
          <input
            type="checkbox"
            id="delete-farm-acknowledge"
            [checked]="acknowledged()"
            (change)="setAcknowledged($any($event.target).checked)"
          />
          <span>{{ 'FARM_DELETION.ACKNOWLEDGE' | translate }}</span>
        </label>

        <button
          mat-flat-button
          color="warn"
          type="button"
          id="delete-farm-submit"
          [disabled]="!canSubmit()"
          (click)="deleteFarm()"
        >
          {{ (busy() ? 'FARM_DELETION.DELETING' : 'FARM_DELETION.SUBMIT') | translate }}
        </button>
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; }
    .deletion-card { border-radius: 16px !important; margin-top: 16px; border-color: #f0c9c5 !important; }
    h2 { margin: 0 0 6px; color: #b3261e; font-size: 18px; }
    .help { margin: 6px 0 14px; color: rgba(0,0,0,0.6); font-size: 14px; line-height: 1.45; }
    .warnings { margin: 0 0 16px; padding-left: 18px; color: #6b3a37; font-size: 13px; line-height: 1.45; }
    .warnings li { margin-bottom: 4px; }
    .confirm-field { width: 100%; max-width: 480px; }
    .ack-row { display: flex; align-items: flex-start; gap: 10px; max-width: 600px; margin: 6px 0 16px; color: #3e2b2a; font-size: 13px; line-height: 1.45; }
    .ack-row input { flex: 0 0 auto; margin-top: 2px; }
    .error { margin: 8px 0 12px; color: #c62828; font-size: 14px; line-height: 1.4; }
  `,
})
export class FarmDeletionCardComponent {
  private farmContext = inject(FarmContextService);
  private teamService = inject(TeamService);
  private router = inject(Router);
  private translate = inject(TranslateService);

  readonly farmName = this.farmContext.activeFarmName;
  readonly typedName = signal('');
  readonly acknowledged = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');

  readonly canSubmit = computed(
    () =>
      !!this.farmContext.activeFarmId() &&
      !this.busy() &&
      this.acknowledged() &&
      this.typedName().trim() === this.farmName().trim() &&
      this.farmName().trim().length > 0,
  );

  onTypedName(value: string): void {
    this.typedName.set(value);
    this.error.set('');
  }

  setAcknowledged(value: boolean): void {
    this.acknowledged.set(value);
    this.error.set('');
  }

  async deleteFarm(): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    const name = this.farmName().trim();
    if (!farmId || !this.canSubmit()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await this.teamService.requestFarmDeletion(
        farmId,
        this.typedName().trim(),
      );
      await this.router.navigateByUrl(result.restorePath);
    } catch (error) {
      this.error.set(
        teamErrorMessage(
          error,
          this.translate.instant('FARM_DELETION.FAILED'),
        ),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
