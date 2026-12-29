import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialogModule, MatDialog } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { FeedService } from '../../core/services/feed.service';
import { Feed } from '../../core/models/feed.model';
import { FeedImportResult, parseFeedRows } from '../../core/utils/feed-import';
import { FeedFormComponent } from './feed-form.component';
import { FeedAnalysisComponent } from './feed-analysis.component';
import {
  MEASURED_FEED_NUTRIENTS,
  FeedNutrientField,
  buildFeedNutrientRows,
  feedNutrientLabel,
} from '../../core/utils/feed-nutrients';
import { PageGuideComponent } from '../../shared/page-guide/page-guide.component';

import { FarmContextService } from '../../core/services/farm-context.service';

@Component({
  selector: 'mf-feed-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatTableModule,
    MatSortModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatCheckboxModule,
    MatChipsModule,
    MatDialogModule,
    MatSnackBarModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    TranslatePipe,
    PageGuideComponent,
  ],
  template: `
    <div class="feed-list-page">
      <div class="page-header">
        <h1 class="page-title">{{ 'FEEDS.TITLE' | translate }}</h1>
        <div class="header-actions">
          <button
            mat-stroked-button
            (click)="importFeeds()"
            id="import-feeds-btn"
          >
            <mat-icon>upload_file</mat-icon>
            {{ 'FEEDS.IMPORT_CSV' | translate }}
          </button>
          <button
            mat-flat-button
            color="primary"
            (click)="openAddDialog()"
            id="add-feed-btn"
          >
            <mat-icon>add</mat-icon>
            {{ 'FEEDS.ADD' | translate }}
          </button>
        </div>
      </div>

      <mf-page-guide page="feeds" />

      <!-- Filters -->
      <div class="filters-row">
        <mat-form-field appearance="outline" class="search-field">
          <mat-label>{{ 'FEEDS.SEARCH' | translate }}</mat-label>
          <input
            matInput
            [(ngModel)]="searchQuery"
            (ngModelChange)="applyFilter()"
            id="feed-search"
          />
          <mat-icon matPrefix>search</mat-icon>
        </mat-form-field>

        <mat-form-field appearance="outline" class="category-filter">
          <mat-label>{{ 'FEEDS.CATEGORY' | translate }}</mat-label>
          <mat-select
            [(ngModel)]="categoryFilter"
            (ngModelChange)="applyFilter()"
            id="category-filter"
          >
            <mat-option value="all">{{ 'FEEDS.ALL' | translate }}</mat-option>
            <mat-option value="forage">{{
              'FEEDS.FORAGE' | translate
            }}</mat-option>
            <mat-option value="concentrate">{{
              'FEEDS.CONCENTRATE' | translate
            }}</mat-option>
          </mat-select>
        </mat-form-field>

        <button mat-stroked-button type="button" (click)="columnPanelOpen = !columnPanelOpen">
          <mat-icon>view_column</mat-icon>
          {{ 'FEEDS.COLUMNS' | translate }}
        </button>
      </div>

      @if (columnPanelOpen) {
        <div class="column-panel">
          <div class="column-panel-head">
            <div>
              <strong>{{ 'FEEDS.COLUMNS' | translate }}</strong>
              <p>{{ 'FEEDS.COLUMNS_HELP' | translate }}</p>
            </div>
            <button mat-button type="button" (click)="resetColumns()">{{ 'FEEDS.RESET_COLUMNS' | translate }}</button>
          </div>
          <div class="column-panel-grid">
            <div>
              <div class="column-list-title">{{ 'FEEDS.VISIBLE_COLUMNS' | translate }}</div>
              @for (column of displayedColumns; track column; let i = $index) {
                <div class="column-list-row">
                  <mat-checkbox [checked]="true" (change)="toggleColumn(column, $event.checked)">
                    {{ columnLabel(column) }}
                  </mat-checkbox>
                  <button mat-icon-button type="button" [disabled]="i === 0" (click)="moveColumn(i, -1)" [matTooltip]="'FEEDS.MOVE_UP' | translate">
                    <mat-icon>arrow_upward</mat-icon>
                  </button>
                  <button mat-icon-button type="button" [disabled]="i === displayedColumns.length - 1" (click)="moveColumn(i, 1)" [matTooltip]="'FEEDS.MOVE_DOWN' | translate">
                    <mat-icon>arrow_downward</mat-icon>
                  </button>
                </div>
              }
            </div>
            <div>
              <div class="column-list-title">{{ 'FEEDS.HIDDEN_COLUMNS' | translate }}</div>
              @if (hiddenColumns().length === 0) {
                <p class="column-empty">{{ 'FEEDS.ALL_COLUMNS_SHOWN' | translate }}</p>
              } @else {
                @for (column of hiddenColumns(); track column) {
                  <mat-checkbox [checked]="false" (change)="toggleColumn(column, $event.checked)">
                    {{ columnLabel(column) }}
                  </mat-checkbox>
                }
              }
            </div>
          </div>
        </div>
      }

      @if (loading()) {
        <div class="loading-container">
          <mat-spinner diameter="40"></mat-spinner>
        </div>
      } @else if (filteredFeeds().length === 0) {
        <div class="empty-state">
          <mat-icon class="empty-icon">grass</mat-icon>
          <p>{{ 'FEEDS.NO_FEEDS' | translate }}</p>
        </div>
      } @else {
        <div class="table-container">
          <table
            mat-table
            [dataSource]="filteredFeeds()"
            matSort
            (matSortChange)="sortData($event)"
          >
            <!-- Name Column -->
            <ng-container matColumnDef="name">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>
                {{ 'FEEDS.NAME' | translate }}
              </th>
              <td mat-cell *matCellDef="let feed">
                <span class="feed-name">{{ feed.name }}</span>
              </td>
            </ng-container>

            <!-- Category Column -->
            <ng-container matColumnDef="category">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>
                {{ 'FEEDS.CATEGORY' | translate }}
              </th>
              <td mat-cell *matCellDef="let feed">
                <span class="category-chip" [class]="feed.category">
                  {{
                    feed.category === 'forage'
                      ? ('FEEDS.FORAGE' | translate)
                      : ('FEEDS.CONCENTRATE' | translate)
                  }}
                </span>
              </td>
            </ng-container>

            @for (column of nutrientColumns; track column.code) {
              <ng-container [matColumnDef]="column.code">
                <th mat-header-cell *matHeaderCellDef mat-sort-header>
                  {{ columnLabel(column.code) }}
                </th>
                <td mat-cell *matCellDef="let feed">
                  @let value = nutrientValue(feed, column.code);
                  {{ value === null ? '—' : (value | number: '1.2-2') }}
                </td>
              </ng-container>
            }

            <!-- Price Column -->
            <ng-container matColumnDef="pricePerKg">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>
                {{ 'FEEDS.PRICE_PER_KG' | translate: { currency: currencySymbol() } }}
              </th>
              <td mat-cell *matCellDef="let feed">
                {{ currencySymbol() }}{{ feed.pricePerKg | number: '1.3-3' }}
              </td>
            </ng-container>

            <!-- Moisture Column -->
            <ng-container matColumnDef="moisturePct">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>
                {{ 'FEEDS.MOISTURE' | translate }}
              </th>
              <td mat-cell *matCellDef="let feed">
                {{ feed.moisturePct | number: '1.1-1' }}%
              </td>
            </ng-container>

            <!-- Available Column -->
            <ng-container matColumnDef="isAvailable">
              <th mat-header-cell *matHeaderCellDef>
                {{ 'FEEDS.AVAILABLE' | translate }}
              </th>
              <td mat-cell *matCellDef="let feed">
                <mat-slide-toggle
                  [checked]="feed.isAvailable"
                  (change)="toggleAvailability(feed)"
                  color="primary"
                ></mat-slide-toggle>
              </td>
            </ng-container>

            <!-- Actions Column -->
            <ng-container matColumnDef="actions">
              <th mat-header-cell *matHeaderCellDef>
                {{ 'COMMON.ACTIONS' | translate }}
              </th>
              <td mat-cell *matCellDef="let feed">
                <button
                  mat-icon-button
                  [matTooltip]="'FEEDS.VIEW_ANALYSIS' | translate"
                  (click)="openAnalysis(feed)"
                >
                  <mat-icon>biotech</mat-icon>
                </button>
                <button
                  mat-icon-button
                  matTooltip="Edit"
                  (click)="openEditDialog(feed)"
                >
                  <mat-icon>edit</mat-icon>
                </button>
                <button
                  mat-icon-button
                  matTooltip="Delete"
                  color="warn"
                  (click)="deleteFeed(feed)"
                >
                  <mat-icon>delete</mat-icon>
                </button>
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
            <tr
              mat-row
              *matRowDef="let row; columns: displayedColumns"
              class="feed-row"
            ></tr>
          </table>
        </div>
      }
    </div>
  `,
  styles: `
    .feed-list-page {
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
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 24px;
      flex-wrap: wrap;
      gap: 16px;
    }

    .page-title {
      font-size: 28px;
      font-weight: 700;
      margin: 0;
      letter-spacing: -0.5px;
    }

    .header-actions {
      display: flex;
      gap: 12px;
    }

    .filters-row {
      display: flex;
      gap: 16px;
      margin-bottom: 16px;
      flex-wrap: wrap;
    }

    .search-field {
      flex: 1;
      min-width: 200px;
    }

    .category-filter {
      min-width: 160px;
    }

    .column-panel {
      margin: -4px 0 16px;
      padding: 16px;
      border: 1px solid rgba(0, 0, 0, 0.1);
      border-radius: 12px;
      background: #fafafa;
    }

    .column-panel-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 12px;
    }

    .column-panel-head p {
      margin: 4px 0 0;
      color: rgba(0, 0, 0, 0.55);
      font-size: 12px;
    }

    .column-panel-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
    }

    .column-list-title {
      margin-bottom: 6px;
      color: rgba(0, 0, 0, 0.55);
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }

    .column-list-row {
      display: flex;
      align-items: center;
      gap: 2px;
      min-height: 40px;
    }

    .column-list-row mat-checkbox {
      flex: 1;
    }

    .column-empty {
      margin: 4px 0;
      color: rgba(0, 0, 0, 0.45);
      font-size: 12px;
    }

    @media (max-width: 720px) {
      .column-panel-grid {
        grid-template-columns: 1fr;
      }
    }

    .table-container {
      border-radius: 12px;
      overflow-x: auto;
      overflow-y: hidden;
      border: 1px solid rgba(0, 0, 0, 0.08);
    }

    table {
      width: 100%;
    }

    .feed-name {
      font-weight: 500;
    }

    .category-chip {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .category-chip.forage {
      background: rgba(76, 175, 80, 0.12);
      color: #2e7d32;
    }

    .category-chip.concentrate {
      background: rgba(255, 152, 0, 0.12);
      color: #e65100;
    }

    .feed-row {
      transition: background 0.15s ease;
    }

    .feed-row:hover {
      background: rgba(0, 0, 0, 0.02);
    }

    .loading-container {
      display: flex;
      justify-content: center;
      padding: 64px 0;
    }

    .empty-state {
      text-align: center;
      padding: 64px 16px;
      color: rgba(0, 0, 0, 0.4);
    }

    .empty-icon {
      font-size: 64px;
      width: 64px;
      height: 64px;
      margin-bottom: 16px;
    }
  `,
})
export class FeedListComponent implements OnInit {
  private feedService = inject(FeedService);
  readonly farmContext = inject(FarmContextService);
  readonly currencySymbol = this.farmContext.currencySymbol;
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private translate = inject(TranslateService);

  nutrientColumns: FeedNutrientField[] = [
    ...MEASURED_FEED_NUTRIENTS,
    { code: 'NFC', labelIt: 'NFC', labelEn: 'NFC', unit: '% SS' },
    { code: 'pectine', labelIt: 'Pectine', labelEn: 'Pectins', unit: '% SS' },
    { code: 'emicellulosa', labelIt: 'Emicellulosa', labelEn: 'Hemicellulose', unit: '% SS' },
    { code: 'ADF_aNDF', labelIt: 'ADF/aNDFom', labelEn: 'ADF/aNDFom', unit: '%' },
    { code: 'uNDF_aNDF', labelIt: 'uNDFom/aNDFom', labelEn: 'uNDFom/aNDFom', unit: '%' },
  ];

  private readonly displayableColumns: string[] = [
    'name',
    'category',
    'moisturePct',
    ...this.nutrientColumns.map((column) => column.code),
    'isAvailable',
    'pricePerKg',
    'actions',
  ];

  private readonly defaultColumns: string[] = [
    'name',
    'category',
    'moisturePct',
    'proteina',
    'amido',
    'aNDF',
    'ee',
    'isAvailable',
    'pricePerKg',
    'actions',
  ];

  private readonly columnStorageKey = 'mf.feedList.columns.v1';
  displayedColumns: string[] = [...this.defaultColumns];
  columnPanelOpen = false;

  feeds = signal<Feed[]>([]);
  filteredFeeds = signal<Feed[]>([]);
  loading = signal(true);

  searchQuery = '';
  categoryFilter = 'all';

  ngOnInit(): void {
    this.restoreColumns();
    this.feedService.getFeeds().subscribe((feeds) => {
      this.feeds.set(feeds);
      this.applyFilter();
      this.loading.set(false);
    });
  }

  applyFilter(): void {
    let result = this.feeds();

    if (this.searchQuery) {
      const q = this.searchQuery.toLowerCase();
      result = result.filter((f) => f.name.toLowerCase().includes(q));
    }

    if (this.categoryFilter !== 'all') {
      result = result.filter((f) => f.category === this.categoryFilter);
    }

    this.filteredFeeds.set(result);
  }

  hiddenColumns(): string[] {
    return this.displayableColumns.filter(
      (column) => !this.displayedColumns.includes(column),
    );
  }

  columnLabel(code: string): string {
    const keys: Record<string, string> = {
      name: 'FEEDS.NAME',
      category: 'FEEDS.CATEGORY',
      moisturePct: 'FEEDS.MOISTURE',
      pricePerKg: 'FEEDS.PRICE_PER_KG',
      isAvailable: 'FEEDS.AVAILABLE',
      actions: 'COMMON.ACTIONS',
    };
    if (keys[code]) return this.translate.instant(keys[code], { currency: this.currencySymbol() });
    const field = this.nutrientColumns.find((column) => column.code === code);
    return field
      ? feedNutrientLabel(field, this.translate.currentLang() || 'en')
      : code;
  }

  nutrientValue(feed: Feed, code: string): number | null {
    return buildFeedNutrientRows(feed).find((row) => row.code === code)?.value ?? null;
  }

  toggleColumn(code: string, checked: boolean): void {
    if (checked) {
      if (!this.displayedColumns.includes(code)) this.displayedColumns = [...this.displayedColumns, code];
    } else if (this.displayedColumns.length > 1) {
      this.displayedColumns = this.displayedColumns.filter((column) => column !== code);
    }
    this.saveColumns();
  }

  moveColumn(index: number, direction: -1 | 1): void {
    const target = index + direction;
    if (target < 0 || target >= this.displayedColumns.length) return;
    const columns = [...this.displayedColumns];
    [columns[index], columns[target]] = [columns[target], columns[index]];
    this.displayedColumns = columns;
    this.saveColumns();
  }

  resetColumns(): void {
    this.displayedColumns = [...this.defaultColumns];
    this.saveColumns();
  }

  private restoreColumns(): void {
    try {
      const saved = JSON.parse(localStorage.getItem(this.columnStorageKey) || 'null');
      if (Array.isArray(saved)) {
        const valid = saved.filter((column: unknown): column is string =>
          typeof column === 'string' && this.displayableColumns.includes(column),
        );
        if (valid.length) this.displayedColumns = valid;
      }
    } catch {
      // ignore malformed stored preferences
    }
  }

  private saveColumns(): void {
    try {
      localStorage.setItem(this.columnStorageKey, JSON.stringify(this.displayedColumns));
    } catch {
      // preferences are optional
    }
  }

  sortData(sort: Sort): void {
    const data = [...this.filteredFeeds()];
    if (!sort.active || sort.direction === '') {
      this.filteredFeeds.set(data);
      return;
    }

    data.sort((a, b) => {
      const isAsc = sort.direction === 'asc';
      const key = sort.active;
      const isNutrient = this.nutrientColumns.some((column) => column.code === key);
      const valA = isNutrient
        ? (this.nutrientValue(a, key) ?? -Infinity)
        : (a[key as keyof Feed] as any);
      const valB = isNutrient
        ? (this.nutrientValue(b, key) ?? -Infinity)
        : (b[key as keyof Feed] as any);
      return (valA < valB ? -1 : valA > valB ? 1 : 0) * (isAsc ? 1 : -1);
    });

    this.filteredFeeds.set(data);
  }

  openAnalysis(feed: Feed): void {
    this.dialog.open(FeedAnalysisComponent, {
      data: feed,
      width: '720px',
      maxWidth: '95vw',
    });
  }

  openAddDialog(): void {
    const dialogRef = this.dialog.open(FeedFormComponent, {
      width: '600px',
      data: { mode: 'add' },
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result) {
        this.snackBar.open(this.translate.instant('FEEDS.ADDED'), '', {
          duration: 3000,
        });
      }
    });
  }

  openEditDialog(feed: Feed): void {
    const dialogRef = this.dialog.open(FeedFormComponent, {
      width: '600px',
      data: { mode: 'edit', feed },
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result) {
        this.snackBar.open(this.translate.instant('FEEDS.UPDATED'), '', {
          duration: 3000,
        });
      }
    });
  }

  async toggleAvailability(feed: Feed): Promise<void> {
    await this.feedService.toggleAvailability(feed.id!, !feed.isAvailable);
  }

  async deleteFeed(feed: Feed): Promise<void> {
    const msg = this.translate.instant('FEEDS.DELETE_CONFIRM');
    if (confirm(msg)) {
      await this.feedService.deleteFeed(feed.id!);
      this.snackBar.open(this.translate.instant('FEEDS.DELETED'), '', {
        duration: 3000,
      });
    }
  }

  async importFeeds(): Promise<void> {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.xlsx,.xls';
    input.onchange = async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      try {
        const result = await this.parseImportFile(file);
        if (result.feeds.length === 0) {
          this.snackBar.open(
            this.translate.instant('FEEDS.IMPORT_NO_FEEDS'),
            '',
            { duration: 4000 },
          );
          return;
        }
        const count = await this.feedService.importFeeds(result.feeds);
        const note = result.scaledFromFractions
          ? ' ' + this.translate.instant('FEEDS.IMPORT_PERCENT_NOTE')
          : '';
        this.snackBar.open(
          this.translate.instant('FEEDS.IMPORTED_COUNT', { count }) + note,
          '',
          { duration: 6000 },
        );
      } catch (e: any) {
        this.snackBar.open(
          this.translate.instant('FEEDS.IMPORT_FAILED', {
            error: e.message || 'Unknown error',
          }),
          '',
          { duration: 4000 },
        );
      } finally {
        // Reset the file input so the same file can be re-imported
        (input as HTMLInputElement).value = '';
      }
    };
    input.click();
  }

  /**
   * Parse the uploaded file into feeds.
   *
   * The parser detects the layout, so both the app's flat template and the
   * farm's own workbook (FORAGGI / CONCENTRATI sections, Italian headers,
   * fractional percentages) import without preprocessing.
   */
  private async parseImportFile(file: File): Promise<FeedImportResult> {
    // Dynamically import xlsx to keep it out of the initial bundle
    const XLSX = await import('xlsx');
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });

    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      blankrows: false,
    });

    return parseFeedRows(rows);
  }
}
