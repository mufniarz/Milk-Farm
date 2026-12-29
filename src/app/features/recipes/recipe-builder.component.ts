import {
  Component,
  effect,
  inject,
  OnInit,
  signal,
  computed,
  AfterViewInit,
  ViewChild,
  NgZone,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatTableModule } from '@angular/material/table';
import { MatDividerModule } from '@angular/material/divider';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BaseChartDirective } from 'ng2-charts';
import { take } from 'rxjs/operators';
import { FeedService } from '../../core/services/feed.service';
import { RecipeService } from '../../core/services/recipe.service';
import {
  OptimizationService,
  OptimizationConstraints,
  OptimizationWarning,
} from '../../core/services/optimization.service';
import {
  warningIssueKey,
  warningLimit,
  warningReferenceLimit,
} from '../../core/utils/recipe-warning';
import {
  RationCalculatorService,
  RationResult,
} from '../../core/services/ration-calculator.service';
import { Feed } from '../../core/models/feed.model';
import { AnimalGroupId } from '../../core/models/recipe.model';
import {
  EffectiveNutrientTarget,
  NutrientTarget,
} from '../../core/models/nutrient.model';
import { TargetService } from '../../core/services/target.service';
import { FarmContextService } from '../../core/services/farm-context.service';
import { ScenarioService } from '../../core/services/scenario.service';
import { buildBuilderScenarioPayload } from '../../core/utils/scenario-payload';
import { applyScenarioToFeedEntries, applyScenarioToTargets } from '../../core/utils/scenario-apply';
import { loadScenarioFlow } from '../../core/utils/scenario-load-flow';
import { ScenarioDraftController } from '../../core/services/scenario-draft-controller';
import { TARGET_RANGES } from '../../core/data/initial-data';
import { ChartData, ChartType } from 'chart.js';
import { PageGuideComponent } from '../../shared/page-guide/page-guide.component';

interface RecipeFeedEntry {
  feed: Feed;
  kgAsFed: number;
  selected: boolean;
}

/** Nutrient targets are loaded per animal group from the Excel-derived TARGET_RANGES. */
@Component({
  selector: 'mf-recipe-builder',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatTableModule,
    MatDividerModule,
    MatProgressSpinnerModule,
    MatProgressBarModule,
    MatSnackBarModule,
    MatExpansionModule,
    MatTooltipModule,
    BaseChartDirective,
    TranslatePipe,
    PageGuideComponent,
  ],
  template: `
    <div class="recipe-builder">
      <div class="page-header">
        <h1 class="page-title">{{ 'RECIPES.BUILDER_TITLE' | translate }}</h1>
        <p class="page-subtitle">{{ 'RECIPES.BUILDER_SUBTITLE' | translate }}</p>
      </div>

      <mf-page-guide page="recipe-builder" />

      <div class="builder-grid">
        <!-- Left Panel: Feed Selection & Quantities -->
        <div class="left-panel">
          <mat-card appearance="outlined" class="panel-card">
            <mat-card-header>
              <mat-card-title>
                <mat-icon>settings</mat-icon>
                {{ 'RECIPES.RECIPE' | translate }}
              </mat-card-title>
            </mat-card-header>
            <mat-card-content>
              <div class="config-row">
                <mat-form-field appearance="outline" subscriptSizing="dynamic" class="flex-1">
                  <mat-label>{{ 'RECIPES.NAME' | translate }}</mat-label>
                  <input matInput [(ngModel)]="recipeName" id="recipe-name" />
                </mat-form-field>

                <mat-form-field appearance="outline" subscriptSizing="dynamic" class="flex-1">
                  <mat-label>{{
                    'RECIPES.ANIMAL_GROUP' | translate
                  }}</mat-label>
                  <mat-select
                    [(ngModel)]="animalGroupId"
                    (selectionChange)="onAnimalGroupChange()"
                    id="animal-group-select"
                  >
                    <mat-option value="lactating">{{
                      'RECIPES.LACTATING' | translate
                    }}</mat-option>
                    <mat-option value="dry">{{
                      'RECIPES.DRY' | translate
                    }}</mat-option>
                    <mat-option value="heifer">{{
                      'RECIPES.HEIFER' | translate
                    }}</mat-option>
                  </mat-select>
                </mat-form-field>

                <mat-form-field appearance="outline" subscriptSizing="dynamic" class="flex-1">
                  <mat-label>{{ 'RECIPES.NUM_ANIMALS' | translate }}</mat-label>
                  <input
                    matInput
                    type="number"
                    [(ngModel)]="animalCount"
                    min="1"
                    step="1"
                    id="animal-count"
                  />
                </mat-form-field>
              </div>

              <div class="chosen-feeds">
                <div class="chosen-feeds-title">
                  {{ 'RECIPES.CHOSEN_FEEDS' | translate }}
                  <span class="chosen-feeds-count">{{ chosenFeeds().length }}</span>
                </div>
                @if (chosenFeeds().length === 0) {
                  <p class="chosen-feeds-empty">{{ 'RECIPES.NO_CHOSEN_FEEDS' | translate }}</p>
                } @else {
                  <div class="chosen-feeds-list">
                    @for (entry of chosenFeeds(); track entry.feed.id) {
                      <div class="chosen-feed">
                        <span class="chosen-feed-name">{{ entry.feed.name }}</span>
                        <span class="chosen-feed-kg">{{ entry.kgAsFed | number: '1.2-2' }} kg</span>
                        <span class="chosen-feed-cost">{{ currencySymbol() }}{{ entry.kgAsFed * entry.feed.pricePerKg | number: '1.2-2' }}</span>
                      </div>
                    }
                  </div>
                }
              </div>
            </mat-card-content>
          </mat-card>

          <mat-card appearance="outlined" class="panel-card">
            <mat-card-header>
              <mat-card-title>
                <mat-icon>grass</mat-icon>
                {{ 'RECIPES.SELECT_FEEDS' | translate }}
              </mat-card-title>
            </mat-card-header>
            <mat-card-content>
              @if (feedEntries().length === 0) {
                <p class="muted-text">{{ 'FEEDS.NO_FEEDS' | translate }}</p>
              } @else {
                <table
                  mat-table
                  [dataSource]="feedEntries()"
                  class="feeds-table"
                >
                  <!-- Checkbox -->
                  <ng-container matColumnDef="select">
                    <th mat-header-cell *matHeaderCellDef></th>
                    <td mat-cell *matCellDef="let entry">
                      <mat-checkbox
                        [(ngModel)]="entry.selected"
                        (ngModelChange)="recalculate()"
                        color="primary"
                      ></mat-checkbox>
                    </td>
                  </ng-container>

                  <!-- Name -->
                  <ng-container matColumnDef="name">
                    <th mat-header-cell *matHeaderCellDef>
                      {{ 'RECIPES.FEED_NAME' | translate }}
                    </th>
                    <td mat-cell *matCellDef="let entry">
                      <span class="feed-name">{{ entry.feed.name }}</span>
                      <span
                        class="category-badge"
                        [class]="entry.feed.category"
                      >
                        {{ entry.feed.category === 'forage' ? 'F' : 'C' }}
                      </span>
                    </td>
                  </ng-container>

                  <!-- Quantity -->
                  <ng-container matColumnDef="quantity">
                    <th mat-header-cell *matHeaderCellDef>
                      {{ 'RECIPES.QUANTITY_KG' | translate }}
                    </th>
                    <td mat-cell *matCellDef="let entry">
                      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="qty-field">
                        <input
                          matInput
                          type="number"
                          [(ngModel)]="entry.kgAsFed"
                          (ngModelChange)="recalculate()"
                          [disabled]="!entry.selected"
                          step="0.1"
                          min="0"
                        />
                      </mat-form-field>
                    </td>
                  </ng-container>

                  <!-- Price -->
                  <ng-container matColumnDef="price">
                    <th mat-header-cell *matHeaderCellDef>{{ currencySymbol() }}/kg</th>
                    <td mat-cell *matCellDef="let entry">
                      {{ entry.feed.pricePerKg | number: '1.3-3' }}
                    </td>
                  </ng-container>

                  <tr mat-header-row *matHeaderRowDef="feedColumns"></tr>
                  <tr mat-row *matRowDef="let row; columns: feedColumns"></tr>
                </table>
              }
            </mat-card-content>

            <mat-card-actions class="optimize-actions">
              <mat-form-field appearance="outline" subscriptSizing="dynamic" class="dm-constraint">
                <mat-label>{{ 'RECIPES.TOTAL_DM_CONSTRAINT' | translate }}</mat-label>
                <input
                  matInput
                  type="number"
                  [(ngModel)]="constraints.totalDM"
                  step="0.1"
                  min="0"
                  id="total-dm-constraint"
                />
                <span matSuffix>kg</span>
                <mat-hint>{{ 'RECIPES.DM_HINT' | translate }}</mat-hint>
              </mat-form-field>
              <button
                mat-button
                type="button"
                (click)="showAdvancedConstraints.set(!showAdvancedConstraints())"
              >
                <mat-icon>tune</mat-icon>
                {{ 'RECIPES.ADVANCED' | translate }}
              </button>
              <button
                mat-flat-button
                color="primary"
                (click)="optimize()"
                [disabled]="optimizing() || selectedFeeds().length < 2"
                class="optimize-btn"
                id="optimize-btn"
              >
                @if (optimizing()) {
                  <mat-spinner diameter="20"></mat-spinner>
                  {{ 'RECIPES.OPTIMIZING' | translate }}
                } @else {
                  <span>
                    <mat-icon>auto_fix_high</mat-icon>
                    {{ 'RECIPES.OPTIMIZE' | translate }}
                  </span>
                }
              </button>
            </mat-card-actions>

            @if (showAdvancedConstraints()) {
              <div class="advanced-constraints">
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>{{ 'RECIPES.MIN_FORAGE_RATIO' | translate }}</mat-label>
                  <input
                    matInput
                    type="number"
                    [(ngModel)]="constraints.minForageRatio"
                    step="0.01"
                    min="0"
                    max="1"
                  />
                </mat-form-field>
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>{{ 'RECIPES.MAX_FORAGE_RATIO' | translate }}</mat-label>
                  <input
                    matInput
                    type="number"
                    [(ngModel)]="constraints.maxForageRatio"
                    step="0.01"
                    min="0"
                    max="1"
                  />
                </mat-form-field>
              </div>
            }
          </mat-card>
        </div>

        <!-- Right Panel: Results -->
        <div class="right-panel">
          @if (rationResult()) {
            <!-- Summary Stats -->
            <mat-card appearance="outlined" class="panel-card results-card">
              <mat-card-header>
                <mat-card-title>
                  <mat-icon>analytics</mat-icon>
                  {{ 'RECIPES.RESULTS' | translate }}
                </mat-card-title>
              </mat-card-header>
              <mat-card-content>
                @if (optimizationMessage()) {
                  <div
                    class="optimization-message"
                    [class]="optimizationStatus()"
                  >
                    <mat-icon>{{
                      optimizationStatus() === 'optimal'
                        ? 'check_circle'
                        : 'warning'
                    }}</mat-icon>
                    {{ optimizationMessage() }}
                  </div>
                }

                @if (optimizationWarnings().length) {
                  <div class="missed-targets">
                    <div class="missed-targets-head">
                      <span class="missed-targets-title">
                        <mat-icon>error_outline</mat-icon>
                        {{ 'RECIPES.TARGETS_NOT_MET' | translate }}
                        <strong>{{ optimizationWarnings().length }}</strong>
                      </span>
                      <span class="missed-targets-unit">{{ 'RECIPES.NUTRIENT_VALUES_UNIT' | translate }}</span>
                    </div>
                    @if (optimizationStatus() === 'infeasible') {
                      <p class="optimization-hint">
                        {{ 'RECIPES.UNREACHABLE_HINT' | translate }}
                      </p>
                    }
                    <details class="missed-targets-details">
                      <summary>{{ 'RECIPES.SHOW_UNMET_TARGETS' | translate }}</summary>
                      <div class="missed-targets-table">
                        <div class="missed-targets-row missed-targets-header">
                          <span>{{ 'RECIPES.NUTRIENT' | translate }}</span>
                          <span>{{ 'RECIPES.YOUR_RATION' | translate }}</span>
                          <span>{{ 'RECIPES.TARGET_RANGE' | translate }}</span>
                          <span>{{ 'RECIPES.STATUS' | translate }}</span>
                        </div>
                        @for (warning of optimizationWarnings(); track warning.code) {
                          <div
                            class="missed-targets-row"
                            [class.below_min]="warning.issue === 'below_min'"
                            [class.above_max]="warning.issue === 'above_max'"
                            [class.at_boundary]="warning.issue === 'at_boundary'"
                          >
                            <span class="missed-code">{{ warning.code }}</span>
                            <span class="missed-value">{{ warning.value | number: '1.2-2' }}<small>% DM</small></span>
                            <span class="missed-range">
                              {{ warning.min !== null ? warning.min : '—' }}–{{ warning.max !== null ? warning.max : '—' }}
                            </span>
                            <span class="missed-issue">
                              {{ warningLabel(warning) | translate }} {{ warningLimitValue(warning) }}
                              @if (warningReferenceValue(warning); as reference) {
                                <small>({{ 'RECIPES.REFERENCE_SHORT' | translate }} {{ reference }})</small>
                              }
                            </span>
                          </div>
                        }
                      </div>
                    </details>
                  </div>
                }

                <div class="results-summary">
                  <div class="result-item">
                    <span class="result-label">{{
                      'RECIPES.TOTAL_DM' | translate
                    }}</span>
                    <span class="result-value"
                      >{{ rationResult()!.totalDM | number: '1.2-2' }} kg</span
                    >
                  </div>
                  <div class="result-item">
                    <span class="result-label">{{
                      'RECIPES.TOTAL_AS_FED' | translate
                    }}</span>
                    <span class="result-value"
                      >{{
                        rationResult()!.totalAsFed | number: '1.2-2'
                      }}
                      kg</span
                    >
                  </div>
                  <div class="result-item">
                    <span class="result-label">{{
                      'RECIPES.TOTAL_COST' | translate: { currency: currencySymbol() }
                    }}</span>
                    <span class="result-value highlight"
                      >{{ currencySymbol() }}{{ rationResult()!.totalCost | number: '1.2-4' }}</span
                    >
                  </div>
                  <div class="result-item">
                    <span class="result-label">{{
                      'RECIPES.COST_PER_KG' | translate
                    }}</span>
                    <span class="result-value"
                      >{{ currencySymbol() }}{{ costPerKg | number: '1.3-3' }}/kg</span
                    >
                  </div>
                  <div class="result-item">
                    <span class="result-label">{{
                      'RECIPES.FORAGE_RATIO' | translate
                    }}</span>
                    <span class="result-value">{{
                      rationResult()!.forageRatio | percent: '1.1-1'
                    }}</span>
                  </div>
                  <div class="result-item">
                    <span class="result-label">{{
                      'RECIPES.MOISTURE_PCT' | translate
                    }}</span>
                    <span class="result-value"
                      >{{
                        rationResult()!.moisturePct | number: '1.1-1'
                      }}%</span
                    >
                  </div>
                  <div class="result-item">
                    <span class="result-label">{{
                      'RECIPES.TOTAL_LOAD' | translate
                    }}</span>
                    <span class="result-value"
                      >{{ batchLoadAsFed | number: '1.0-1' }} kg</span
                    >
                  </div>
                  <div class="result-item">
                    <span class="result-label">{{
                      'RECIPES.LOAD_COST' | translate: { currency: currencySymbol() }
                    }}</span>
                    <span class="result-value"
                      >{{ currencySymbol() }}{{ batchLoadCost | number: '1.2-2' }}</span
                    >
                  </div>
                </div>
              </mat-card-content>
            </mat-card>

            <!-- Nutrient Profile -->
            <mat-card appearance="outlined" class="panel-card chart-card">
              <mat-card-header>
                <mat-card-title>
                  <mat-icon>scatter_plot</mat-icon>
                  {{ 'RECIPES.NUTRIENT_PROFILE' | translate }}
                </mat-card-title>
              </mat-card-header>
              <mat-card-content>
                <p class="section-hint">{{ 'RECIPES.NUTRIENT_PROFILE_HINT' | translate }}</p>
                <div class="profile-layout">
                  <div class="chart-container">
                    <canvas
                      baseChart
                      [type]="'radar'"
                      [data]="radarChartData"
                      [options]="radarChartOptions"
                    ></canvas>
                  </div>
                  <div class="profile-legend">
                    <div class="profile-legend-item good">
                      <mat-icon>check_circle</mat-icon>
                      <span>{{ 'RECIPES.IN_RANGE' | translate }}</span>
                      <strong>{{ nutrientStatusCount('good') }}</strong>
                    </div>
                    <div class="profile-legend-item warning">
                      <mat-icon>warning</mat-icon>
                      <span>{{ 'RECIPES.NEAR_LIMIT' | translate }}</span>
                      <strong>{{ nutrientStatusCount('warning') }}</strong>
                    </div>
                    <div class="profile-legend-item danger">
                      <mat-icon>error</mat-icon>
                      <span>{{ 'RECIPES.OUT_OF_RANGE' | translate }}</span>
                      <strong>{{ nutrientStatusCount('danger') }}</strong>
                    </div>
                  </div>
                </div>
              </mat-card-content>
            </mat-card>

            <!-- Nutrient Analysis with Traffic Lights -->
            <mat-card appearance="outlined" class="panel-card">
              <mat-card-header>
                <mat-card-title>
                  <mat-icon>science</mat-icon>
                  {{ 'RECIPES.NUTRIENT_ANALYSIS' | translate }}
                </mat-card-title>
              </mat-card-header>
              <mat-card-content>
                <p class="section-hint">{{ 'RECIPES.NUTRIENT_ANALYSIS_HINT' | translate }}</p>
                <div class="nutrient-table-head">
                  <span>{{ 'RECIPES.NUTRIENT' | translate }}</span>
                  <span>{{ 'RECIPES.YOUR_RATION' | translate }}</span>
                  <span>{{ 'RECIPES.TARGET_RANGE' | translate }}</span>
                  <span></span>
                </div>
                <div class="nutrient-bars">
                  @for (target of targets; track target.nutrientCode) {
                    @if (
                      rationResult()!.nutrients[target.nutrientCode] !==
                      undefined
                    ) {
                      <div class="nutrient-row">
                        <div class="nutrient-label">
                          <span class="nutrient-code">
                            {{ target.nutrientCode }}
                            @if (target.source === 'override') {
                              <mat-icon
                                class="override-badge"
                                [matTooltip]="target.reason ?? ''"
                                >edit</mat-icon
                              >
                            }
                          </span>
                          <span class="nutrient-value">
                            {{
                              rationResult()!.nutrients[target.nutrientCode]
                                | number: '1.2-2'
                            }}
                            <small class="unit">% DM</small>
                          </span>
                        </div>
                        <div class="nutrient-bar-container">
                          <mat-progress-bar
                            mode="determinate"
                            [value]="getNutrientBarValue(target)"
                            [class]="getNutrientStatus(target)"
                          ></mat-progress-bar>
                          <div class="target-range-label">
                            {{
                              target.minValue !== null ? target.minValue : '—'
                            }}
                            –
                            {{
                              target.maxValue !== null ? target.maxValue : '—'
                            }}
                            <span class="unit">% DM</span>
                          </div>
                        </div>
                        <mat-icon
                          class="status-icon"
                          [class]="getNutrientStatus(target)"
                          [matTooltip]="getNutrientStatus(target)"
                        >
                          {{
                            getNutrientStatus(target) === 'good'
                              ? 'check_circle'
                              : getNutrientStatus(target) === 'warning'
                                ? 'warning'
                                : 'error'
                          }}
                        </mat-icon>
                      </div>
                    }
                  }
                </div>
              </mat-card-content>
            </mat-card>

            <mat-accordion class="scenario-accordion">
              <mat-expansion-panel class="scenario-panel">
                <mat-expansion-panel-header>
                  <mat-panel-title>
                    <mat-icon>tune</mat-icon>
                    {{ 'RECIPES.SCENARIO_CHANGES' | translate }}
                  </mat-panel-title>
                  <mat-panel-description>{{ 'RECIPES.SCENARIO_HELP' | translate }}</mat-panel-description>
                </mat-expansion-panel-header>
                <div class="scenario-content">
                  <div class="scenario-grid">
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-label>{{ 'RECIPES.FEED' | translate }}</mat-label>
                      <mat-select [(ngModel)]="scenarioFeedId">
                        @for (entry of selectedFeeds(); track entry.feed.id) {
                          <mat-option [value]="entry.feed.id">{{ entry.feed.name }}</mat-option>
                        }
                      </mat-select>
                    </mat-form-field>
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-label>{{ 'RECIPES.NEW_PRICE' | translate: { currency: currencySymbol() } }}</mat-label>
                      <input matInput type="number" [(ngModel)]="scenarioPrice" />
                    </mat-form-field>
                    <button mat-stroked-button (click)="addPriceChange()">
                      {{ 'RECIPES.ADD_PRICE' | translate }}
                    </button>
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-label>{{ 'RECIPES.NEW_KG' | translate }}</mat-label>
                      <input matInput type="number" [(ngModel)]="scenarioKg" />
                    </mat-form-field>
                    <button mat-stroked-button (click)="addInclusionChange()">
                      {{ 'RECIPES.ADD_INCLUSION' | translate }}
                    </button>
                  </div>
                  <div class="scenario-grid scenario-grid-target">
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-label>{{ 'RECIPES.NUTRIENT' | translate }}</mat-label>
                      <mat-select [(ngModel)]="scenarioNutrient">
                        @for (target of targets; track target.nutrientCode) {
                          <mat-option [value]="target.nutrientCode">
                            {{ target.nutrientCode }}
                            @if (target.source === 'override') { ✓ }
                            @else { — {{ 'RECIPES.NEEDS_FARM_OVERRIDE' | translate }} }
                          </mat-option>
                        }
                      </mat-select>
                    </mat-form-field>
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-label>{{ 'RECIPES.MIN' | translate }}</mat-label>
                      <input matInput type="number" [(ngModel)]="scenarioMin" />
                    </mat-form-field>
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-label>{{ 'RECIPES.MAX' | translate }}</mat-label>
                      <input matInput type="number" [(ngModel)]="scenarioMax" />
                    </mat-form-field>
                    <button mat-stroked-button (click)="addOverrideChange()">
                      {{ 'RECIPES.ADD_OVERRIDE' | translate }}
                    </button>
                    <button mat-button (click)="clearScenarioChanges()">
                      {{ 'RECIPES.CLEAR_CHANGES' | translate }}
                    </button>
                  </div>
                  <div class="scenario-actions">
                    <button
                      mat-stroked-button
                      color="primary"
                      (click)="saveScenario()"
                      [disabled]="saving() || selectedFeeds().length === 0"
                      id="save-scenario-btn"
                    >
                      <mat-icon>bookmark_add</mat-icon>
                      {{ 'RECIPES.SAVE_SCENARIO' | translate }}
                    </button>
                  </div>
                </div>
              </mat-expansion-panel>
            </mat-accordion>

            <!-- Save Button -->
            <button
              mat-flat-button
              color="primary"
              class="save-btn"
              (click)="saveRecipe()"
              [disabled]="saving() || !recipeName"
              id="save-recipe-btn"
            >
              @if (saving()) {
                <mat-spinner diameter="20"></mat-spinner>
              } @else {
                <span>
                  <mat-icon>save</mat-icon>
                  {{ 'RECIPES.SAVE' | translate }}
                </span>
              }
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    .recipe-builder {
      animation: fadeIn 0.3s ease-out;
    }

    @keyframes fadeIn {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .page-header {
      margin-bottom: 24px;
    }

    .page-title {
      font-size: 28px;
      font-weight: 700;
      margin: 0 0 4px;
    }

    .page-subtitle {
      color: rgba(0, 0, 0, 0.55);
      margin: 0;
    }

    .builder-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
      align-items: start;
    }

    .panel-card {
      border-radius: 16px !important;
      margin-bottom: 20px;
    }

    .panel-card mat-card-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 18px;
    }

    .config-row {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      align-items: flex-start;
    }

    .chosen-feeds {
      margin-top: 16px;
      padding-top: 14px;
      border-top: 1px solid rgba(0, 0, 0, 0.08);
    }

    .chosen-feeds-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
      margin-bottom: 8px;
    }

    .chosen-feeds-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 22px;
      height: 22px;
      padding: 0 6px;
      border-radius: 999px;
      background: rgba(46, 125, 50, 0.12);
      color: #2e7d32;
      font-size: 12px;
    }

    .chosen-feeds-empty {
      margin: 0;
      color: rgba(0, 0, 0, 0.55);
      font-size: 13px;
    }

    .chosen-feeds-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .chosen-feed {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 90px 80px;
      gap: 12px;
      align-items: baseline;
      padding: 7px 10px;
      border-radius: 8px;
      background: rgba(46, 125, 50, 0.05);
      font-size: 13px;
    }

    .chosen-feed-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .chosen-feed-kg,
    .chosen-feed-cost {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .chosen-feed-cost {
      color: rgba(0, 0, 0, 0.6);
    }

    .flex-1 {
      flex: 1;
      min-width: 120px;
    }

    .constraints-panel {
      margin-top: 12px;
    }

    .feeds-table {
      width: 100%;
    }

    .feed-name {
      font-weight: 500;
      margin-right: 6px;
    }

    .category-badge {
      display: inline-block;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      font-size: 10px;
      font-weight: 700;
      text-align: center;
      line-height: 20px;
    }

    .category-badge.forage {
      background: rgba(76, 175, 80, 0.15);
      color: #2e7d32;
    }

    .category-badge.concentrate {
      background: rgba(255, 152, 0, 0.15);
      color: #e65100;
    }

    .qty-field {
      width: 100px;
    }

    .optimize-actions {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 8px 16px 16px;
      flex-wrap: wrap;
    }

    .dm-constraint {
      width: 220px;
    }

    .optimize-btn {
      flex: 1;
      min-width: 180px;
      height: 48px;
      font-size: 16px;
      border-radius: 12px !important;
      gap: 8px;
    }

    .advanced-constraints {
      display: flex;
      gap: 16px;
      padding: 0 16px 16px;
      flex-wrap: wrap;
    }

    .results-card mat-card-content {
      padding-top: 0;
    }

    .optimization-message {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      border-radius: 8px;
      font-size: 14px;
      margin-bottom: 16px;
    }

    .optimization-message.optimal {
      background: rgba(76, 175, 80, 0.1);
      color: #2e7d32;
    }

    .optimization-message.infeasible {
      background: rgba(244, 67, 54, 0.1);
      color: #c62828;
    }

    .optimization-message.relaxed {
      background: rgba(255, 152, 0, 0.12);
      color: #e65100;
    }

    .results-summary {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 16px;
    }

    .result-item {
      display: flex;
      flex-direction: column;
    }

    .result-label {
      font-size: 12px;
      color: rgba(0, 0, 0, 0.5);
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }

    .missed-targets {
      margin: 0 0 16px;
      padding: 14px;
      border-radius: 12px;
      background: rgba(198, 40, 40, 0.04);
      border: 1px solid rgba(198, 40, 40, 0.18);
    }

    .missed-targets-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .missed-targets-title {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: #b71c1c;
      font-size: 14px;
      font-weight: 600;
    }

    .missed-targets-title mat-icon {
      font-size: 19px;
      width: 19px;
      height: 19px;
    }

    .missed-targets-title strong {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 22px;
      height: 22px;
      padding: 0 5px;
      border-radius: 999px;
      background: rgba(198, 40, 40, 0.12);
      font-size: 12px;
    }

    .missed-targets-unit {
      font-size: 12px;
      color: rgba(0, 0, 0, 0.55);
    }

    .missed-targets-details {
      margin-top: 10px;
    }

    .missed-targets-details summary {
      cursor: pointer;
      color: #b71c1c;
      font-size: 13px;
      font-weight: 500;
      padding: 4px 0;
    }

    .missed-targets-table {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 8px;
    }

    .missed-targets-row {
      display: grid;
      grid-template-columns: minmax(110px, 1.2fr) 105px 105px minmax(150px, 1.6fr);
      gap: 12px;
      align-items: center;
      padding: 8px 10px;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.65);
      font-size: 13px;
    }

    .missed-targets-header {
      padding: 0 10px 2px;
      background: transparent;
      color: rgba(0, 0, 0, 0.5);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }

    .missed-code {
      font-weight: 600;
    }

    .missed-value {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .missed-value small {
      display: block;
      font-weight: 400;
      font-size: 10px;
      color: rgba(0, 0, 0, 0.5);
    }

    .missed-range {
      font-variant-numeric: tabular-nums;
      color: rgba(0, 0, 0, 0.65);
    }

    .missed-targets-row.below_min .missed-issue,
    .missed-targets-row.above_max .missed-issue {
      color: #c62828;
    }

    .missed-targets-row.at_boundary .missed-issue {
      color: #e65100;
    }

    .missed-issue small {
      color: rgba(0, 0, 0, 0.55);
    }

    .scenario-accordion {
      display: block;
      margin: 8px 0 20px;
    }

    .scenario-panel {
      border-radius: 16px !important;
      border: 1px solid rgba(0, 0, 0, 0.12);
      box-shadow: none !important;
    }

    .scenario-panel mat-panel-title {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
    }

    .scenario-panel mat-panel-description {
      font-size: 12px;
      text-align: right;
    }

    .scenario-content {
      padding: 4px 18px 18px;
    }

    .scenario-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(165px, 1fr));
      gap: 16px 14px;
      align-items: start;
      margin-bottom: 16px;
    }

    .scenario-grid-target {
      grid-template-columns: repeat(auto-fit, minmax(165px, 1fr));
    }

    .scenario-grid mat-form-field {
      margin-bottom: 0;
    }

    .scenario-grid button {
      margin-top: 6px;
      height: 56px;
    }

    .scenario-actions {
      display: flex;
      justify-content: flex-end;
      margin-top: 4px;
    }

    .result-value {
      font-size: 20px;
      font-weight: 600;
      margin-top: 2px;
    }

    .result-value.highlight {
      color: #4ecca3;
    }

    .section-hint {
      margin: 0 0 12px;
      color: rgba(0, 0, 0, 0.55);
      font-size: 13px;
      line-height: 1.45;
    }

    /* Radar chart and status split */
    .chart-card mat-card-content {
      padding: 16px !important;
    }

    .profile-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 190px;
      gap: 16px;
      align-items: center;
    }

    .chart-container {
      display: flex;
      justify-content: center;
      padding: 8px 0;
      min-height: 220px;
    }

    .profile-legend {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .profile-legend-item {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 8px 10px;
      border-radius: 8px;
      font-size: 13px;
      background: rgba(0, 0, 0, 0.03);
    }

    .profile-legend-item mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }

    .profile-legend-item span {
      flex: 1;
    }

    .profile-legend-item.good mat-icon { color: #2e7d32; }
    .profile-legend-item.warning mat-icon { color: #e65100; }
    .profile-legend-item.danger mat-icon { color: #c62828; }

    /* Nutrient traffic-light rows */
    .nutrient-table-head {
      display: grid;
      width: 100%;
      grid-template-columns: minmax(140px, 1fr) minmax(200px, 1.6fr) minmax(180px, 2fr) 28px;
      gap: 16px;
      padding: 0 0 6px;
      color: rgba(0, 0, 0, 0.5);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }

    .nutrient-bars {
      display: flex;
      flex-direction: column;
      gap: 14px;
      width: 100%;
    }

    .nutrient-row {
      display: grid;
      width: 100%;
      grid-template-columns: minmax(140px, 1fr) minmax(200px, 1.6fr) minmax(180px, 2fr) 28px;
      align-items: center;
      gap: 16px;
    }

    .nutrient-label {
      display: flex;
      flex-direction: column;
      font-size: 13px;
      min-width: 0;
    }

    .unit {
      font-weight: 400;
      font-size: 11px;
      color: rgba(0, 0, 0, 0.5);
    }

    .nutrient-code {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .override-badge {
      font-size: 14px;
      width: 14px;
      height: 14px;
      color: #b26a00;
    }

    .nutrient-value {
      font-weight: 600;
      font-size: 15px;
    }

    .nutrient-bar-container {
      min-width: 0;
    }

    .target-range-label {
      font-size: 11px;
      color: rgba(0, 0, 0, 0.4);
      margin-top: 2px;
    }

    mat-progress-bar.good ::ng-deep .mdc-linear-progress__bar-inner {
      border-color: #4caf50 !important;
    }

    mat-progress-bar.warning ::ng-deep .mdc-linear-progress__bar-inner {
      border-color: #ff9800 !important;
    }

    mat-progress-bar.danger ::ng-deep .mdc-linear-progress__bar-inner {
      border-color: #f44336 !important;
    }

    .status-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
    }

    .status-icon.good {
      color: #4caf50;
    }
    .status-icon.warning {
      color: #ff9800;
    }
    .status-icon.danger {
      color: #f44336;
    }

    .save-btn {
      width: 100%;
      height: 48px;
      font-size: 16px;
      border-radius: 12px !important;
      gap: 8px;
    }

    .muted-text {
      color: rgba(0, 0, 0, 0.4);
      text-align: center;
      padding: 24px;
    }

    @media (max-width: 960px) {
      .builder-grid {
        grid-template-columns: 1fr;
      }
    }

    @media (max-width: 720px) {
      .missed-targets-row {
        grid-template-columns: minmax(80px, 1fr) 80px;
      }
      .missed-targets-header {
        display: none;
      }
      .scenario-grid,
      .scenario-grid-target {
        grid-template-columns: 1fr;
      }
      .scenario-grid button {
        width: 100%;
        margin-top: 0;
      }
      .profile-layout {
        grid-template-columns: 1fr;
      }
      .nutrient-table-head {
        display: none;
      }
      .nutrient-row {
        grid-template-columns: 90px 80px minmax(0, 1fr) 24px;
        gap: 8px;
      }
    }
  `,
})
export class RecipeBuilderComponent implements OnInit, AfterViewInit {
  private feedService = inject(FeedService);
  private recipeService = inject(RecipeService);
  private optimizationService = inject(OptimizationService);
  private calculator = inject(RationCalculatorService);
  private targetService = inject(TargetService);
  private farmContext = inject(FarmContextService);
  readonly currencySymbol = this.farmContext.currencySymbol;
  private scenarioService = inject(ScenarioService);
  private scenarioDraftController = inject(ScenarioDraftController);
  private snackBar = inject(MatSnackBar);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private translate = inject(TranslateService);
  private ngZone = inject(NgZone);

  @ViewChild(BaseChartDirective) chart?: BaseChartDirective;

  feedColumns = ['select', 'name', 'quantity', 'price'];

  recipeName = '';
  /** Set when editing a saved recipe; null while creating a new one. */
  private recipeId: string | null = null;
  animalGroupId: AnimalGroupId = 'lactating';
  /** Herd size the ration is mixed for; 1 keeps per-head figures. */
  animalCount = 1;
  constraints: OptimizationConstraints = {};
  readonly showAdvancedConstraints = signal(false);
  targets: EffectiveNutrientTarget[] = this.referenceTargets('lactating');
  scenarioFeedId = '';
  scenarioPrice: number | null = null;
  scenarioKg: number | null = null;
  scenarioNutrient = '';
  scenarioMin: number | null = null;
  scenarioMax: number | null = null;

  feedEntries = signal<RecipeFeedEntry[]>([]);
  rationResult = signal<RationResult | null>(null);
  optimizing = signal(false);
  saving = signal(false);
  optimizationMessage = signal('');
  optimizationStatus = signal<'optimal' | 'relaxed' | 'infeasible' | ''>('');
  /** Targets the relaxed solution could not satisfy, shown to the user. */
  optimizationWarnings = signal<OptimizationWarning[]>([]);

  // Chart data
  radarChartType: ChartType = 'radar';
  radarChartData: ChartData<'radar'> = { labels: [], datasets: [] };
  radarChartOptions: any = {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      r: {
        min: 0,
        ticks: { display: false },
        grid: { color: 'rgba(0, 0, 0, 0.08)' },
        pointLabels: { font: { size: 12 } },
        angleLines: { color: 'rgba(0, 0, 0, 0.08)' },
      },
    },
    plugins: {
      legend: { display: false },
    },
  };

  selectedFeeds = computed(() =>
    this.feedEntries().filter((e) => e.selected && e.kgAsFed > 0),
  );

  chosenFeeds = computed(() =>
    this.feedEntries().filter((e) => e.selected),
  );

  /**
   * Cost of one kg of ration as fed (€/kg t.q.), matching the
   * "costo razione al Kg" row of the reference spreadsheet.
   */
  get costPerKg(): number {
    const result = this.rationResult();
    if (!result || result.totalAsFed <= 0) return 0;
    return result.totalCost / result.totalAsFed;
  }

  /**
   * Load to mix for the whole group ("Totale carico"): per-head kg as fed
   * multiplied by the number of animals.
   */
  get batchLoadAsFed(): number {
    return (this.rationResult()?.totalAsFed ?? 0) * (this.animalCount || 1);
  }

  /** Total feed cost for the whole group ("costo razione"). */
  get batchLoadCost(): number {
    return (this.rationResult()?.totalCost ?? 0) * (this.animalCount || 1);
  }

  constructor() {
    // Overrides can only be read once the active farm is known.
    effect(() => {
      if (this.farmContext.activeFarmId()) {
        void this.loadTargets();
      }
    });
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');

    // Wait for the first feed emission before restoring a saved recipe:
    // matching quantities against an empty list silently loses them.
    this.feedService
      .getAvailableFeeds()
      .pipe(take(1))
      .subscribe((feeds) => {
        this.feedEntries.set(
          feeds.map((f) => ({ feed: f, kgAsFed: 0, selected: false })),
        );
        if (this.route.snapshot.queryParamMap.get('scenario')) {
          void this.loadScenarioFromQuery();
        } else if (id) {
          this.loadRecipe(id);
        } else {
          void this.loadTargets();
        }
      });
  }

  ngAfterViewInit(): void {
    this.updateRadarChart();
  }

  /** Switch the active nutrient targets when the animal group changes. */
  onAnimalGroupChange(): void {
    this.targets = this.referenceTargets(this.animalGroupId);
    this.updateRadarChart();
    void this.loadTargets();
  }

  /** Reference ranges with the source flag the template renders. */
  private referenceTargets(groupId: AnimalGroupId): EffectiveNutrientTarget[] {
    return (TARGET_RANGES[groupId] ?? []).map((target) => ({
      ...target,
      source: 'reference' as const,
    }));
  }

  /**
   * Load the farm's effective targets. A request token prevents a slow
   * response for a previous animal group from overwriting the current one.
   */
  private targetLoadToken = 0;
  private async loadTargets(): Promise<void> {
    const token = ++this.targetLoadToken;
    const groupId = this.animalGroupId;
    const effective = await this.targetService.getEffectiveTargets(
      this.farmContext.activeFarmId(),
      groupId,
    );
    if (token !== this.targetLoadToken || groupId !== this.animalGroupId) {
      return;
    }
    this.targets = effective;
    this.updateRadarChart();
  }

  private updateRadarChart(): void {
    const result = this.rationResult();
    if (!result) return;

    const labels = this.targets.map((t) => t.nutrientCode);
    const values = labels.map((code) => result.nutrients[code] ?? 0);

    const maxRange = Math.max(
      ...this.targets.map(
        (t) => t.maxValue ?? (t.minValue ? t.minValue * 2 : 100),
      ),
      ...values,
    );

    const c = this.chart;
    if (!c) return;

    // Colour each radar point by its target status (green/amber/red).
    const statusColors = this.targets.map((target) => {
      const status = this.getNutrientStatus(target);
      return status === 'good' ? '#2e7d32' : status === 'warning' ? '#e65100' : '#c62828';
    });

    this.ngZone.runOutsideAngular(() => {
      c.chart!.data.labels = labels;
      const dataset: any = {
        label: this.translate.instant('RECIPES.CURRENT_RATION'),
        data: values,
        backgroundColor: 'rgba(78, 204, 163, 0.15)',
        borderColor: '#4ecca3',
        borderWidth: 2,
        pointBackgroundColor: statusColors,
        pointBorderColor: statusColors,
        pointRadius: 5,
        pointHoverRadius: 7,
        segment: {
          borderColor: (ctx: any) => statusColors[ctx.p1DataIndex] ?? '#4ecca3',
        },
      };
      c.chart!.data.datasets = [dataset];
      (c.chart!.options as any).scales.r.min = 0;
      (c.chart!.options as any).scales.r.max = Math.ceil(maxRange * 1.1);
      c.chart!.update();
    });
  }

  private async loadRecipe(id: string): Promise<void> {
    const recipe = await this.recipeService.getRecipeWithFeeds(id);
    if (recipe) {
      this.recipeId = id;
      this.recipeName = recipe.name;
      this.animalGroupId = recipe.animalGroupId;
      this.animalCount = recipe.animalCount ?? 1;
      this.targets = this.referenceTargets(this.animalGroupId);
      void this.loadTargets();

      // Match recipe feeds to available feeds
      if (recipe.feeds) {
        const entries = this.feedEntries();
        for (const rf of recipe.feeds) {
          const entry = entries.find((e) => e.feed.id === rf.feedId);
          if (entry) {
            entry.selected = true;
            entry.kgAsFed = rf.kgAsFed;
          }
        }
        this.feedEntries.set([...entries]);
        this.recalculate();
      }
    }
  }

  recalculate(): void {
    // ngModel mutates the entry objects in place. Re-emit the signal so
    // selectedFeeds() (and the Calculate button) sees checkbox/quantity edits.
    this.feedEntries.set([...this.feedEntries()]);
    const selected = this.feedEntries().filter(
      (e) => e.selected && e.kgAsFed > 0,
    );
    if (selected.length === 0) {
      this.rationResult.set(null);
      this.radarChartData = { labels: [], datasets: [] };
      return;
    }

    const feeds = selected.map((e) => e.feed);
    const quantities = selected.map((e) => e.kgAsFed);

    const result = this.calculator.calculateRation(feeds, quantities);
    this.rationResult.set(result);
    this.updateRadarChart();
  }

  warningLabel(warning: OptimizationWarning): string {
    const target = this.targets.find(
      (entry) => entry.nutrientCode === warning.code,
    );
    return warningIssueKey(
      warning.issue,
      target?.source === 'override',
    );
  }

  warningLimitValue(warning: OptimizationWarning): number | null {
    return warningLimit(warning);
  }

  warningReferenceValue(warning: OptimizationWarning): number | null {
    const target = this.targets.find(
      (entry) => entry.nutrientCode === warning.code,
    );
    return warningReferenceLimit(warning, target);
  }

  async optimize(): Promise<void> {
    const selected = this.feedEntries().filter((e) => e.selected);
    if (selected.length < 2) return;

    // The solver fixes total dry matter. Without a target, the cost-minimising
    // answer is the smallest possible ration (about 1 kg DM), which is useless.
    // Fall back to the dry matter of the ration already on screen.
    const totalDM =
      this.constraints.totalDM ?? this.rationResult()?.totalDM ?? null;
    if (!totalDM) {
      this.optimizationStatus.set('infeasible');
      this.optimizationMessage.set(
        this.translate.instant('RECIPES.NEED_TOTAL_DM'),
      );
      return;
    }
    const constraints: OptimizationConstraints = {
      ...this.constraints,
      totalDM,
    };

    this.optimizing.set(true);
    this.optimizationMessage.set('');
    this.optimizationWarnings.set([]);

    try {
      const feeds = selected.map((e) => e.feed);
      const result = await this.optimizationService.optimize(
        feeds,
        this.targets,
        constraints,
        'relaxed',
      );

      if (result.status === 'optimal' && result.feeds) {
        // Update quantities from optimizer result
        const entries = this.feedEntries();
        for (const rf of result.feeds) {
          const entry = entries.find((e) => e.feed.id === rf.feedId);
          if (entry) {
            entry.kgAsFed = rf.kgAsFed;
          }
        }
        // Deselect feeds with 0 quantity
        for (const entry of entries) {
          if (
            entry.selected &&
            !result.feeds.find((rf) => rf.feedId === entry.feed.id)
          ) {
            entry.kgAsFed = 0;
          }
        }
        this.feedEntries.set([...entries]);
        this.recalculate();

        this.optimizationStatus.set('optimal');
        this.optimizationMessage.set(this.translate.instant('RECIPES.OPTIMAL'));
      } else if (result.status === 'relaxed' && result.feeds) {
        // Apply the closest feasible ration and surface which targets are unmet.
        const entries = this.feedEntries();
        for (const entry of entries) {
          const rf = result.feeds.find((r) => r.feedId === entry.feed.id);
          entry.kgAsFed = rf ? rf.kgAsFed : 0;
        }
        this.feedEntries.set([...entries]);
        this.recalculate();

        this.optimizationStatus.set('relaxed');
        this.optimizationMessage.set(this.translate.instant('RECIPES.RELAXED'));
        this.optimizationWarnings.set(result.warnings ?? []);
      } else {
        this.optimizationStatus.set('infeasible');
        this.optimizationMessage.set(
          this.translate.instant('RECIPES.INFEASIBLE'),
        );
        this.optimizationWarnings.set(
          result.warnings ?? result.unreachableTargets ?? [],
        );
      }
    } catch (e: any) {
      this.optimizationStatus.set('infeasible');
      this.optimizationMessage.set(
        e.message || this.translate.instant('RECIPES.OPTIMIZE_FAILED'),
      );
    } finally {
      this.optimizing.set(false);
    }
  }

  async loadScenarioFromQuery(): Promise<void> {
    const id = this.route.snapshot.queryParamMap.get('scenario');
    const farmId = this.farmContext.activeFarmId();
    if (!id || !farmId) return;
    await loadScenarioFlow({
      isDirty: () => this.scenarioDraftController.dirty(),
      confirmDiscard: () =>
        confirm(this.translate.instant('RECIPES.DISCARD_CHANGES')),
      getScenario: () => this.scenarioService.get(farmId, id),
      applyBaseLines: (baseLines) => {
        const lines = new Map(baseLines.map((line) => [line.feedId, line.kgAsFed]));
        this.feedEntries.update((entries) =>
          entries.map((entry) => ({
            ...entry,
            selected: lines.has(entry.feed.id ?? ''),
            kgAsFed: lines.get(entry.feed.id ?? '') ?? entry.kgAsFed,
          })),
        );
      },
      loadChanges: (changes) => this.scenarioDraftController.load(changes),
    });
    // Apply the saved scenario replacements to the working formulator state.
    const loaded = await this.scenarioService.get(farmId, id);
    if (loaded) {
      this.feedEntries.update((entries) =>
        applyScenarioToFeedEntries(entries, loaded.changes),
      );
      this.targets = applyScenarioToTargets(this.targets, loaded.changes);
    }
    this.recalculate();
  }

  clearScenarioChanges(): void {
    this.scenarioDraftController.clear();
  }

  addPriceChange(): void {
    if (!this.scenarioFeedId || this.scenarioPrice === null) return;
    this.scenarioDraftController.setFeedPrice(
      this.scenarioFeedId,
      Number(this.scenarioPrice),
    );
  }

  addInclusionChange(): void {
    if (!this.scenarioFeedId || this.scenarioKg === null) return;
    this.scenarioDraftController.setInclusion(
      this.scenarioFeedId,
      Number(this.scenarioKg),
    );
  }

  addOverrideChange(): void {
    if (!this.scenarioNutrient) return;
    this.scenarioDraftController.setTargetOverride(this.scenarioNutrient, {
      min: this.scenarioMin === null ? null : Number(this.scenarioMin),
      max: this.scenarioMax === null ? null : Number(this.scenarioMax),
    });
  }

  async saveScenario(): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId || this.selectedFeeds().length === 0) return;
    const baseLines = this.selectedFeeds()
      .filter((entry) => entry.feed.id)
      .map((entry) => ({
        feedId: entry.feed.id as string,
        kgAsFed: entry.kgAsFed,
      }));
    const payload = buildBuilderScenarioPayload({
      farmId,
      recipeName: this.recipeName,
      animalGroupId: this.animalGroupId,
      baseLines,
      now: new Date(),
      scenarioId: crypto.randomUUID(),
    });
    const name = prompt(
      this.translate.instant('RECIPES.SCENARIO_NAME'),
      payload.name,
    );
    if (!name) return;
    try {
      await this.scenarioService.save({
        ...payload,
        name,
        changes: this.scenarioDraftController.toChanges(),
      });
      this.scenarioDraftController.saved();
      this.snackBar.open(
        this.translate.instant('RECIPES.SCENARIO_SAVED'),
        undefined,
        { duration: 4000 },
      );
    } catch {
      this.snackBar.open(
        this.translate.instant('RECIPES.SCENARIO_FAILED'),
        undefined,
        { duration: 5000 },
      );
    }
  }

  async saveRecipe(): Promise<void> {
    if (!this.recipeName) return;

    const result = this.rationResult();
    if (!result) return;

    this.saving.set(true);

    try {
      const selected = this.feedEntries().filter(
        (e) => e.selected && e.kgAsFed > 0,
      );
      const recipeFeeds = selected.map((e) => ({
        feedId: e.feed.id!,
        feedName: e.feed.name,
        feedCategory: e.feed.category,
        kgAsFed: e.kgAsFed,
        kgDM: e.kgAsFed * (1 - e.feed.moisturePct / 100),
        cost: e.kgAsFed * e.feed.pricePerKg,
      }));

      // Herd size is a batch multiplier: keep it a sane positive integer.
      const animalCount = Math.min(
        Math.max(Math.round(this.animalCount || 1), 1),
        100000,
      );
      this.animalCount = animalCount;

      const payload = {
        name: this.recipeName,
        animalGroupId: this.animalGroupId,
        totalAsFed: result.totalAsFed,
        totalDM: result.totalDM,
        cost: result.totalCost,
        animalCount,
        nutrientAnalysis: result.nutrients,
      };

      if (this.recipeId) {
        await this.recipeService.updateRecipe(this.recipeId, payload, recipeFeeds);
      } else {
        this.recipeId = await this.recipeService.saveRecipe(payload, recipeFeeds);
      }

      this.snackBar.open(this.translate.instant('RECIPES.SAVED'), '', {
        duration: 3000,
      });
      this.router.navigate(['/recipes']);
    } catch (e) {
      this.snackBar.open(this.translate.instant('RECIPES.SAVE_FAILED'), '', {
        duration: 3000,
      });
    } finally {
      this.saving.set(false);
    }
  }

  getNutrientBarValue(target: NutrientTarget): number {
    const value = this.rationResult()?.nutrients[target.nutrientCode] ?? 0;
    const max =
      target.maxValue ?? (target.minValue ? target.minValue * 2 : 100);
    return Math.min((value / max) * 100, 100);
  }

  nutrientStatusCount(status: 'good' | 'warning' | 'danger'): number {
    const result = this.rationResult();
    if (!result) return 0;
    return this.targets.filter(
      (target) =>
        result.nutrients[target.nutrientCode] !== undefined &&
        this.getNutrientStatus(target) === status,
    ).length;
  }

  getNutrientStatus(target: NutrientTarget): 'good' | 'warning' | 'danger' {
    const value = this.rationResult()?.nutrients[target.nutrientCode] ?? 0;
    return this.calculator.evaluateNutrientStatus(
      value,
      target.minValue,
      target.maxValue,
    );
  }
}
