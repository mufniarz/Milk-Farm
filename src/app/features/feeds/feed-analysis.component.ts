import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Feed } from '../../core/models/feed.model';
import {
  buildFeedNutrientRows,
  FeedNutrientField,
  feedNutrientLabel,
} from '../../core/utils/feed-nutrients';

import { FarmContextService } from '../../core/services/farm-context.service';

@Component({
  selector: 'mf-feed-analysis',
  standalone: true,
  imports: [
    CommonModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatChipsModule,
    TranslatePipe,
  ],
  template: `
    <h2 mat-dialog-title class="analysis-title">
      <mat-icon>biotech</mat-icon>
      {{ 'FEEDS.NUTRIENT_ANALYSIS' | translate }}
    </h2>

    <mat-dialog-content class="analysis-content">
      <div class="feed-header">
        <div>
          <h3>{{ feed.name }}</h3>
          <p class="subtitle">
            {{ feed.category === 'forage'
              ? ('FEEDS.FORAGE' | translate)
              : ('FEEDS.CONCENTRATE' | translate) }}
            · {{ currencySymbol() }}{{ feed.pricePerKg | number: '1.3-3' }}/kg t.q.
          </p>
        </div>
        <mat-chip-set>
          <mat-chip>
            {{ 'FEEDS.MOISTURE_AS_FED' | translate }}:
            {{ feed.moisturePct | number: '1.1-1' }}%
          </mat-chip>
          <mat-chip [class.unavailable]="!feed.isAvailable">
            {{ (feed.isAvailable ? 'FEEDS.AVAILABLE' : 'FEEDS.UNAVAILABLE') | translate }}
          </mat-chip>
        </mat-chip-set>
      </div>

      <p class="notation">{{ 'FEEDS.ANALYSIS_NOTE' | translate }}</p>

      <table class="nutrient-table">
        <thead>
          <tr>
            <th>{{ 'FEEDS.NUTRIENT' | translate }}</th>
            <th class="value">{{ 'FEEDS.VALUE' | translate }}</th>
            <th>{{ 'FEEDS.UNIT' | translate }}</th>
            <th>{{ 'FEEDS.TYPE' | translate }}</th>
          </tr>
        </thead>
        <tbody>
          @for (row of rows; track row.code) {
            <tr [class.derived]="row.derived">
              <td>{{ label(row) }}</td>
              <td class="value">
                {{ row.value === null ? '—' : (row.value | number: '1.2-2') }}
              </td>
              <td>{{ row.unit }}</td>
              <td>
                <span class="type-pill">
                  {{ (row.derived ? 'FEEDS.DERIVED' : 'FEEDS.MEASURED') | translate }}
                </span>
              </td>
            </tr>
          }
        </tbody>
      </table>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-flat-button color="primary" mat-dialog-close>
        {{ 'COMMON.CLOSE' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .analysis-content {
        min-width: 560px;
        max-width: 720px;
      }
      .analysis-title {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .feed-header {
        display: flex;
        justify-content: space-between;
        gap: 16px;
        align-items: flex-start;
        margin-bottom: 8px;
      }
      .feed-header h3 {
        margin: 0 0 4px;
        color: #2e5b3e;
      }
      .subtitle {
        margin: 0;
        color: #666;
        font-size: 13px;
      }
      .notation {
        font-size: 12px;
        color: #666;
        margin: 4px 0 12px;
      }
      .nutrient-table {
        width: 100%;
        border-collapse: collapse;
      }
      .nutrient-table th,
      .nutrient-table td {
        text-align: left;
        padding: 6px 8px;
        border-bottom: 1px solid #e0e0e0;
        font-size: 13px;
      }
      .nutrient-table th {
        background: #eef2ec;
        color: #2e5b3e;
        font-weight: 600;
      }
      .nutrient-table tr.derived td {
        background: #faf7ee;
      }
      .nutrient-table .value {
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      .type-pill {
        font-size: 11px;
        color: #666;
      }
      .unavailable {
        opacity: 0.6;
      }
      @media (max-width: 600px) {
        .analysis-content {
          min-width: unset;
        }
        .feed-header {
          flex-direction: column;
        }
      }
    `,
  ],
})
export class FeedAnalysisComponent {
  private translate = inject(TranslateService);
  readonly farmContext = inject(FarmContextService);
  readonly currencySymbol = this.farmContext.currencySymbol;
  private dialogRef = inject(MatDialogRef<FeedAnalysisComponent>);
  feed = inject<Feed>(MAT_DIALOG_DATA);
  rows = buildFeedNutrientRows(this.feed);

  label(row: FeedNutrientField): string {
    return feedNutrientLabel(row, this.translate.currentLang() || 'it');
  }
}
