import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { MatTableModule } from '@angular/material/table';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ScenarioService } from '../../core/services/scenario.service';
import { FeedService } from '../../core/services/feed.service';
import { TargetService } from '../../core/services/target.service';
import { RationCalculatorService } from '../../core/services/ration-calculator.service';
import { applyScenarioToFeedEntries, applyScenarioToTargets } from '../../core/utils/scenario-apply';
import { firstValueFrom } from 'rxjs';
import { AnimalGroupId } from '../../core/models/recipe.model';
import { ScenarioRow } from '../../core/models/scenario-row.model';
import { FarmContextService } from '../../core/services/farm-context.service';
import { PageGuideComponent } from '../../shared/page-guide/page-guide.component';

const MAX_SELECTION = 20;

@Component({
  selector: 'mf-scenarios',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    DecimalPipe,
    MatTableModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
    TranslatePipe,
    PageGuideComponent,
  ],
  template: `
    <div class="page">
      <div class="page-header">
        <h1>{{ 'SCENARIOS.TITLE' | translate }}</h1>
        <button mat-stroked-button (click)="load()" [disabled]="loading()">
          <mat-icon>refresh</mat-icon>
          {{ 'SCENARIOS.REFRESH' | translate }}
        </button>
      </div>

      <mf-page-guide page="scenarios" />

      @if (loading()) {
        <mat-spinner diameter="32" />
      } @else if (rows().length === 0) {
        <p class="empty">{{ 'SCENARIOS.EMPTY' | translate }}</p>
      } @else {
        <table mat-table [dataSource]="rows()" class="scenario-table">
          <ng-container matColumnDef="select">
            <th mat-header-cell *matHeaderCellDef></th>
            <td mat-cell *matCellDef="let row">
              <mat-checkbox
                [checked]="selected().has(row.id)"
                (change)="toggle(row.id, $event.checked)"
              />
            </td>
          </ng-container>
          <ng-container matColumnDef="name">
            <th mat-header-cell *matHeaderCellDef>
              {{ 'SCENARIOS.NAME' | translate }}
            </th>
            <td mat-cell *matCellDef="let row">{{ row.name }}</td>
          </ng-container>
          <ng-container matColumnDef="base">
            <th mat-header-cell *matHeaderCellDef>
              {{ 'SCENARIOS.BASE' | translate }}
            </th>
            <td mat-cell *matCellDef="let row">{{ row.baseRecipeId ?? ('SCENARIOS.BUILDER' | translate) }}</td>
          </ng-container>
          <ng-container matColumnDef="savedAt">
            <th mat-header-cell *matHeaderCellDef>
              {{ 'SCENARIOS.SAVED_AT' | translate }}
            </th>
            <td mat-cell *matCellDef="let row">
              {{ row.savedAt ? (row.savedAt | date: 'short') : '—' }}
            </td>
          </ng-container>
          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>
              {{ 'SCENARIOS.STATUS' | translate }}
            </th>
            <td mat-cell *matCellDef="let row">{{ row.snapshot.status }}</td>
          </ng-container>
          <ng-container matColumnDef="cost">
            <th mat-header-cell *matHeaderCellDef>
              {{ 'SCENARIOS.COST' | translate }}
            </th>
            <td mat-cell *matCellDef="let row">
              {{ row.snapshot.totalCost | number: '1.3-3' }}
            </td>
          </ng-container>
          <ng-container matColumnDef="diverged">
            <th mat-header-cell *matHeaderCellDef>
              {{ 'SCENARIOS.DIVERGED' | translate }}
            </th>
            <td mat-cell *matCellDef="let row">
              {{ row.diverged === null ? '—' : (row.diverged ? 'Sì' : 'No') }}
            </td>
          </ng-container>
          <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef></th>
            <td mat-cell *matCellDef="let row">
              <button mat-icon-button (click)="loadIntoBuilder(row)" [disabled]="!row.baseRecipeId && !row.baseLines?.length">
                <mat-icon>open_in_new</mat-icon>
              </button>
              <button mat-icon-button (click)="remove(row)">
                <mat-icon>delete</mat-icon>
              </button>
            </td>
          </ng-container>

          <tr mat-header-row *matHeaderRowDef="columns"></tr>
          <tr mat-row *matRowDef="let row; columns: columns"></tr>
        </table>
      }

      <p class="selection">
        {{ selected().size }} / {{ maxSelection }}
        {{ 'SCENARIOS.SELECTED' | translate }}
      </p>
    </div>
  `,
  styles: [
    `
      .page {
        padding: 24px;
      }
      .page-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 16px;
      }
      .scenario-table {
        width: 100%;
      }
      .empty,
      .selection {
        color: #666;
      }
    `,
  ],
})
export class ScenariosComponent implements OnInit {
  private scenarioService = inject(ScenarioService);
  private farmContext = inject(FarmContextService);
  private snackBar = inject(MatSnackBar);
  private feedService = inject(FeedService);
  private targetService = inject(TargetService);
  private calculator = inject(RationCalculatorService);
  private translate = inject(TranslateService);
  private router = inject(Router);

  readonly rows = signal<ScenarioRow[]>([]);
  readonly loading = signal(false);
  readonly selected = signal(new Set<string>());
  readonly maxSelection = MAX_SELECTION;
  readonly columns = [
    'select',
    'name',
    'base',
    'savedAt',
    'status',
    'cost',
    'diverged',
    'actions',
  ];

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) return;
    this.loading.set(true);
    try {
      const rows = await this.scenarioService.list(farmId);
      await this.computeDivergence(farmId, rows);
      this.rows.set(rows);
    } finally {
      this.loading.set(false);
    }
  }

  private async computeDivergence(farmId: string, rows: ScenarioRow[]): Promise<void> {
    let feeds: any[] = [];
    try {
      feeds = await firstValueFrom(this.feedService.getFeeds());
    } catch {
      return;
    }
    const targetCache = new Map<string, any[]>();
    for (const row of rows) {
      row.diverged = null;
      if (row.baseSource !== 'builder' || !row.animalGroupId || !row.baseLines?.length) continue;
      const entries = row.baseLines
        .map((line) => {
          const feed = feeds.find((f) => f.id === line.feedId);
          return feed ? { feed, kgAsFed: line.kgAsFed } : null;
        })
        .filter((entry): entry is { feed: any; kgAsFed: number } => entry !== null);
      if (entries.length !== row.baseLines.length) continue;
      const group = row.animalGroupId as AnimalGroupId;
      let targets = targetCache.get(group);
      if (!targets) {
        targets = await this.targetService.getEffectiveTargets(farmId, group);
        targetCache.set(group, targets);
      }
      const applied = applyScenarioToFeedEntries(entries, row.changes);
      const effectiveTargets = applyScenarioToTargets(targets, row.changes);
      const result = this.calculator.calculateRation(
        applied.map((entry) => entry.feed),
        applied.map((entry) => entry.kgAsFed),
      );
      const snapshotCost = Number(row.snapshot?.totalCost ?? 0);
      const snapshot: any = row.snapshot ?? {};
      const nutrientDiff = Object.entries(snapshot.nutrients ?? {}).some(
        ([code, value]) =>
          Math.abs(
            Number((result.nutrients as any)?.[code] ?? 0) - Number(value ?? 0),
          ) > 0.0005,
      );
      const snapshotTargets = snapshot.targets ?? [];
      const targetDiff = effectiveTargets.some((target) => {
        const saved = snapshotTargets.find(
          (entry: any) => entry.nutrientCode === target.nutrientCode,
        );
        if (!saved) return false;
        return (
          Math.abs(Number(target.minValue ?? 0) - Number(saved.minValue ?? 0)) > 1e-6 ||
          Math.abs(Number(target.maxValue ?? 0) - Number(saved.maxValue ?? 0)) > 1e-6
        );
      });
      row.diverged =
        Math.abs((result.totalCost ?? 0) - snapshotCost) > 0.0005 ||
        Math.abs((result.totalDM ?? 0) - Number(snapshot.totalDM ?? 0)) > 0.0005 ||
        Math.abs((result.totalAsFed ?? 0) - Number(snapshot.totalAsFed ?? 0)) > 0.0005 ||
        nutrientDiff ||
        targetDiff;
    }
  }

  toggle(id: string, checked: boolean): void {
    const next = new Set(this.selected());
    if (checked && next.size >= MAX_SELECTION) {
      this.snackBar.open(
        this.translate.instant('SCENARIOS.CAP'),
        undefined,
        { duration: 4000 },
      );
      return;
    }
    if (checked) next.add(id);
    else next.delete(id);
    this.selected.set(next);
  }

  loadIntoBuilder(row: ScenarioRow): void {
    void this.router.navigate(['/recipes/new'], {
      queryParams: { scenario: row.id },
    });
  }

  async remove(row: ScenarioRow): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) return;
    if (!confirm(this.translate.instant('SCENARIOS.DELETE_CONFIRM'))) {
      return;
    }
    await this.scenarioService.remove(farmId, row.id);
    this.selected.update((current) => {
      const next = new Set(current);
      next.delete(row.id);
      return next;
    });
    await this.load();
    // Soft-delete can lag the list query briefly; keep the row out immediately.
    this.rows.update((rows) => rows.filter((entry) => entry.id !== row.id));
  }
}
