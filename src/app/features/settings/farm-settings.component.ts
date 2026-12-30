import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { FarmContextService } from '../../core/services/farm-context.service';
import { FarmService } from '../../core/services/farm.service';
import { FarmDeletionCardComponent } from './farm-deletion-card.component';
import { TeamSettingsComponent } from './team-settings.component';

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
    FarmDeletionCardComponent,
    TeamSettingsComponent,
  ],
  template: `
    <div class="settings-page" id="farm-settings-page">
      <h1 class="page-title">{{ 'SETTINGS.TITLE' | translate }}</h1>
      <p class="page-subtitle">{{ 'SETTINGS.SUBTITLE' | translate }}</p>

      @if (farmContext.loading() || loading()) {
        <mat-card appearance="outlined" class="settings-card">
          <mat-card-content>
            <p class="loading">{{ 'COMMON.LOADING' | translate }}</p>
          </mat-card-content>
        </mat-card>
      } @else if (!farmContext.activeFarmId()) {
        <mat-card appearance="outlined" class="settings-card" id="no-farm-card">
          <mat-card-content>
            <p class="readonly-note">
              {{ 'SETTINGS.NO_FARM' | translate }} {{ 'SETTINGS.NO_FARM_HELP' | translate }}
              <a class="support-link" href="mailto:marcin.ufniarz@savvyworker.com">{{ 'SETTINGS.CONTACT_SUPPORT' | translate }}</a>
            </p>
          </mat-card-content>
        </mat-card>
      } @else if (loadFailed()) {
        <mat-card appearance="outlined" class="settings-card">
          <mat-card-content>
            <p class="error" role="alert">{{ 'SETTINGS.LOAD_FAILED' | translate }}</p>
          </mat-card-content>
        </mat-card>
      } @else {
        @if (!canEdit()) {
          <p class="readonly-banner">{{ 'SETTINGS.READ_ONLY' | translate }}</p>
        }

        <mat-card appearance="outlined" class="settings-card">
          <mat-card-content>
            <h2>{{ 'SETTINGS.FARM_NAME_TITLE' | translate }}</h2>
            <p class="help">{{ 'SETTINGS.FARM_NAME_HELP' | translate }}</p>

            @if (canEdit()) {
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
              <p class="value-display" id="farm-name-display">{{ farmName() }}</p>
            }
          </mat-card-content>
        </mat-card>

        <mat-card appearance="outlined" class="settings-card">
          <mat-card-content>
            <h2>{{ 'SETTINGS.MILK_PRICE_TITLE' | translate }}</h2>
            <p class="help">{{ 'SETTINGS.MILK_PRICE_HELP' | translate }}</p>

            @if (canEdit()) {
              <mat-form-field appearance="outline" class="name-field">
                <mat-label>{{ 'SETTINGS.MILK_PRICE_LABEL' | translate: { currency: currencySymbol() } }}</mat-label>
                <input
                  matInput
                  type="number"
                  id="milk-price-input"
                  name="milkPrice"
                  min="0"
                  max="100"
                  step="0.01"
                  [ngModel]="milkPrice()"
                  (ngModelChange)="onMilkPriceChange($event)"
                />
              </mat-form-field>

              @if (milkPriceSaveFailed()) {
                <p class="error" role="alert">{{ 'SETTINGS.MILK_PRICE_SAVE_FAILED' | translate }}</p>
              }
              @if (milkPriceSaved()) {
                <p class="success" role="status">{{ 'SETTINGS.MILK_PRICE_SAVED' | translate }}</p>
              }

              <button
                mat-flat-button
                color="primary"
                type="button"
                id="milk-price-save"
                [disabled]="milkPriceSaving() || !canSaveMilkPrice()"
                (click)="saveMilkPrice()"
              >
                {{ (milkPriceSaving() ? 'SETTINGS.MILK_PRICE_SAVING' : 'SETTINGS.MILK_PRICE_SAVE') | translate }}
              </button>
            } @else {
              @if (milkPrice() !== null) {
                <p class="value-display" id="milk-price-display">{{ milkPrice() }} {{ currencySymbol() }}/kg</p>
              } @else {
                <p class="readonly-note" id="milk-price-display">{{ 'SETTINGS.MILK_PRICE_NOT_SET' | translate }}</p>
              }
            }
          </mat-card-content>
        </mat-card>

        @if (canEdit()) {
          <mf-team-settings />
        }

        <mat-card appearance="outlined" class="settings-card" id="email-preferences-card">
          <mat-card-content>
            <h2>{{ 'SETTINGS.EMAIL_PREFS_TITLE' | translate }}</h2>
            <p class="help">{{ 'SETTINGS.EMAIL_PREFS_HELP' | translate }}</p>

            @if (!auth.userProfile()) {
              <p class="loading">{{ 'COMMON.LOADING' | translate }}</p>
            } @else if (emailOptedOut()) {
              <p class="readonly-note">
                {{ 'SETTINGS.EMAIL_GLOBAL_OPTOUT' | translate }}
                <a class="support-link" href="mailto:marcin.ufniarz@savvyworker.com">{{ 'SETTINGS.CONTACT_SUPPORT' | translate }}</a>
              </p>
            } @else {
              <label class="pref-toggle">
                <input
                  type="checkbox"
                  id="marketing-consent-input"
                  name="marketingConsent"
                  [ngModel]="marketingConsent()"
                  (ngModelChange)="onMarketingConsentChange($event)"
                />
                <span>{{ 'SETTINGS.MARKETING_CONSENT_LABEL' | translate }}</span>
              </label>
              <p class="pref-help">{{ 'SETTINGS.MARKETING_CONSENT_HELP' | translate }}</p>

              @if (emailPrefsSaveFailed()) {
                <p class="error" role="alert">{{ 'SETTINGS.EMAIL_PREFS_SAVE_FAILED' | translate }}</p>
              }
              @if (emailPrefsSaved()) {
                <p class="success" role="status">{{ 'SETTINGS.EMAIL_PREFS_SAVED' | translate }}</p>
              }

              <button
                mat-flat-button
                color="primary"
                type="button"
                id="email-preferences-save"
                [disabled]="emailPrefsSaving() || !canSaveEmailPreferences()"
                (click)="saveEmailPreferences()"
              >
                {{ (emailPrefsSaving() ? 'SETTINGS.EMAIL_PREFS_SAVING' : 'SETTINGS.EMAIL_PREFS_SAVE') | translate }}
              </button>
            }
          </mat-card-content>
        </mat-card>

        @if (farmContext.activeRole() === 'owner') {
          <mf-farm-deletion />
        }
      }
    </div>
  `,
  styles: `
    .settings-page { max-width: 720px; margin: 0 auto; }
    .page-title { margin: 0 0 8px; color: #1a1a2e; font-size: 28px; font-weight: 700; letter-spacing: -0.5px; }
    .page-subtitle { margin: 0 0 24px; color: rgba(0,0,0,0.6); font-size: 15px; }
    .settings-card { border-radius: 16px !important; }
    .settings-card + .settings-card { margin-top: 16px; }
    .readonly-banner { margin: 0 0 16px; padding: 10px 14px; border-radius: 10px; background: #e8f5ee; color: #1f5f45; font-size: 14px; }
    .settings-card h2 { margin: 0; color: #1a1a2e; font-size: 18px; }
    .help { margin: 6px 0 20px; color: rgba(0,0,0,0.6); font-size: 14px; line-height: 1.45; }
    .name-field { width: 100%; max-width: 460px; }
    .value-display { margin: 0; color: #1a1a2e; font-size: 20px; font-weight: 600; }
    .readonly-note, .loading { margin: 8px 0 0; color: rgba(0,0,0,0.6); font-size: 14px; }
    .error { margin: 8px 0; color: #c62828; font-size: 14px; }
    .success { margin: 8px 0; color: #2e7d32; font-size: 14px; }
    .pref-toggle { display: flex; align-items: flex-start; gap: 10px; margin: 0 0 8px; color: rgba(0,0,0,0.78); font-size: 14px; cursor: pointer; }
    .pref-toggle input { margin-top: 3px; }
    .pref-help { margin: 0 0 18px; color: rgba(0,0,0,0.55); font-size: 13px; line-height: 1.45; }
    .support-link { color: #1a1a3e; font-weight: 600; margin-left: 4px; }
  `,
})
export class FarmSettingsComponent {
  readonly auth = inject(AuthService);
  readonly farmContext = inject(FarmContextService);
  private farmService = inject(FarmService);

  readonly currencySymbol = this.farmContext.currencySymbol;
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly farmName = signal('');
  readonly originalName = signal('');
  readonly loadFailed = signal(false);
  readonly saveFailed = signal(false);
  readonly saved = signal(false);
  readonly milkPrice = signal<number | null>(null);
  readonly originalMilkPrice = signal<number | null>(null);
  readonly milkPriceSaving = signal(false);
  readonly milkPriceSaveFailed = signal(false);
  readonly milkPriceSaved = signal(false);
  readonly marketingConsent = signal(false);
  readonly originalMarketingConsent = signal(false);
  readonly emailPrefsSaving = signal(false);
  readonly emailPrefsSaveFailed = signal(false);
  readonly emailPrefsSaved = signal(false);
  readonly emailOptedOut = computed(() =>
    Boolean(this.auth.userProfile()?.trialEmailOptOutAt),
  );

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

  readonly canSaveMilkPrice = computed(() => {
    const value = this.milkPrice();
    return (
      this.canEdit() &&
      value !== null &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 100 &&
      value !== this.originalMilkPrice()
    );
  });

  readonly canSaveEmailPreferences = computed(
    () =>
      !this.emailOptedOut() &&
      this.marketingConsent() !== this.originalMarketingConsent(),
  );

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
    effect(() => {
      const consent = this.auth.userProfile()?.marketingConsent === true;
      this.marketingConsent.set(consent);
      this.originalMarketingConsent.set(consent);
    });
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.saveFailed.set(false);
    this.saved.set(false);
    this.milkPriceSaveFailed.set(false);
    this.milkPriceSaved.set(false);
    try {
      const [name, milkPrice] = await Promise.all([
        this.farmService.getFarmName(),
        this.farmService.getMilkPricePerKg(),
      ]);
      const value = name ?? '';
      this.farmName.set(value);
      this.originalName.set(value);
      this.milkPrice.set(milkPrice);
      this.originalMilkPrice.set(milkPrice);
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

  onMilkPriceChange(value: number | null): void {
    this.milkPrice.set(typeof value === 'number' && Number.isFinite(value) ? value : null);
    this.milkPriceSaveFailed.set(false);
    this.milkPriceSaved.set(false);
  }

  async saveMilkPrice(): Promise<void> {
    if (!this.canSaveMilkPrice()) return;
    const value = this.milkPrice();
    if (value === null) return;
    this.milkPriceSaving.set(true);
    this.milkPriceSaveFailed.set(false);
    this.milkPriceSaved.set(false);
    try {
      await this.farmService.setMilkPricePerKg(value);
      this.originalMilkPrice.set(value);
      this.milkPriceSaved.set(true);
    } catch {
      this.milkPriceSaveFailed.set(true);
    } finally {
      this.milkPriceSaving.set(false);
    }
  }

  onMarketingConsentChange(value: boolean): void {
    this.marketingConsent.set(value);
    this.emailPrefsSaveFailed.set(false);
    this.emailPrefsSaved.set(false);
  }

  async saveEmailPreferences(): Promise<void> {
    if (!this.canSaveEmailPreferences()) return;
    const consent = this.marketingConsent();
    this.emailPrefsSaving.set(true);
    this.emailPrefsSaveFailed.set(false);
    this.emailPrefsSaved.set(false);
    try {
      await this.auth.setEmailPreferences(consent);
      this.originalMarketingConsent.set(consent);
      this.emailPrefsSaved.set(true);
    } catch {
      this.emailPrefsSaveFailed.set(true);
    } finally {
      this.emailPrefsSaving.set(false);
    }
  }
}
