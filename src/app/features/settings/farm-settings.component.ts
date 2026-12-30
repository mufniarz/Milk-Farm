import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { FarmContextService } from '../../core/services/farm-context.service';
import { FarmService } from '../../core/services/farm.service';

@Component({
  selector: 'mf-farm-settings',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    TranslatePipe,
  ],
  template: `
    <div class="settings-page" id="farm-settings-page">
      <h1 class="page-title">{{ 'SETTINGS.TITLE' | translate }}</h1>
      <p class="page-subtitle">{{ 'SETTINGS.SUBTITLE' | translate }}</p>

      <mat-card appearance="outlined" class="settings-card">
        <mat-card-content>
          <h2>{{ 'SETTINGS.FARM_NAME_TITLE' | translate }}</h2>
          <p class="help">{{ 'SETTINGS.FARM_NAME_HELP' | translate }}</p>

          @if (farmContext.loading() || loading()) {
            <p class="loading">{{ 'COMMON.LOADING' | translate }}</p>
          } @else if (!farmContext.activeFarmId()) {
            <p class="readonly-note">{{ 'SETTINGS.NO_FARM' | translate }}</p>
          } @else if (loadFailed()) {
            <p class="error" role="alert">{{ 'SETTINGS.LOAD_FAILED' | translate }}</p>
          } @else if (canEdit()) {
            <mat-form-field appearance="outline" class="name-field">
              <mat-label>{{ 'SETTINGS.FARM_NAME_LABEL' | translate }}</mat-label>
              <input
                matInput
                id="farm-name-input"
                name="farmName"
                [ngModel]="farmName()"
                (ngModelChange)="onNameChange($event)"
                maxlength="100"
                autocomplete="organization"
              />
            </mat-form-field>

            @if (saveFailed()) {
              <p class="error" role="alert">{{ 'SETTINGS.SAVE_FAILED' | translate }}</p>
            }
            @if (saved()) {
              <p class="success" role="status">{{ 'SETTINGS.SAVED' | translate }}</p>
            }

            <button
              mat-flat-button
              color="primary"
              type="button"
              id="farm-name-save"
              [disabled]="saving() || !canSave()"
              (click)="save()"
            >
              {{ (saving() ? 'SETTINGS.SAVING' : 'SETTINGS.SAVE') | translate }}
            </button>
          } @else {
            <p class="farm-name-display" id="farm-name-display">{{ farmName() }}</p>
            <p class="readonly-note">{{ 'SETTINGS.READ_ONLY' | translate }}</p>
          }
        </mat-card-content>
      </mat-card>
    </div>
  `,
  styles: `
    .settings-page { max-width: 720px; margin: 0 auto; }
    .page-title { margin: 0 0 8px; color: #1a1a2e; font-size: 28px; font-weight: 700; letter-spacing: -0.5px; }
    .page-subtitle { margin: 0 0 24px; color: rgba(0,0,0,0.6); font-size: 15px; }
    .settings-card { border-radius: 16px !important; }
    .settings-card h2 { margin: 0; color: #1a1a2e; font-size: 18px; }
    .help { margin: 6px 0 20px; color: rgba(0,0,0,0.6); font-size: 14px; line-height: 1.45; }
    .name-field { width: 100%; max-width: 460px; }
    .farm-name-display { margin: 0 0 8px; color: #1a1a2e; font-size: 20px; font-weight: 600; }
    .readonly-note, .loading { margin: 8px 0 0; color: rgba(0,0,0,0.6); font-size: 14px; }
    .error { margin: 8px 0; color: #c62828; font-size: 14px; }
    .success { margin: 8px 0; color: #2e7d32; font-size: 14px; }
  `,
})
export class FarmSettingsComponent {
  readonly farmContext = inject(FarmContextService);
  private farmService = inject(FarmService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly farmName = signal('');
  readonly originalName = signal('');
  readonly loadFailed = signal(false);
  readonly saveFailed = signal(false);
  readonly saved = signal(false);

  readonly canEdit = computed(() => {
    const role = this.farmContext.activeRole();
    return role === 'owner' || role === 'farmAdmin';
  });

  readonly canSave = computed(() => {
    const name = this.farmName().trim();
    return (
      this.canEdit() &&
      name.length > 0 &&
      name.length <= 100 &&
      name !== this.originalName()
    );
  });

  private loadedFarmId = '';

  constructor() {
    effect(() => {
      const farmId = this.farmContext.activeFarmId();
      const contextLoading = this.farmContext.loading();
      if (!farmId) {
        this.loadedFarmId = '';
        if (!contextLoading) this.loading.set(false);
        return;
      }
      if (farmId !== this.loadedFarmId) {
        this.loadedFarmId = farmId;
        void this.load();
      }
    });
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.saveFailed.set(false);
    this.saved.set(false);
    try {
      const name = await this.farmService.getFarmName();
      const value = name ?? '';
      this.farmName.set(value);
      this.originalName.set(value);
    } catch {
      this.loadFailed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  onNameChange(value: string): void {
    this.farmName.set(value);
    this.saveFailed.set(false);
    this.saved.set(false);
  }

  async save(): Promise<void> {
    if (!this.canSave()) return;
    this.saving.set(true);
    this.saveFailed.set(false);
    this.saved.set(false);
    try {
      const name = await this.farmService.updateFarmName(this.farmName().trim());
      this.farmName.set(name);
      this.originalName.set(name);
      this.saved.set(true);
    } catch {
      this.saveFailed.set(true);
    } finally {
      this.saving.set(false);
    }
  }
}
