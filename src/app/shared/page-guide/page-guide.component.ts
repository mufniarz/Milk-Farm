import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

/** Page ids accepted by the guide and their translation key prefixes. */
export const GUIDE_PAGES = {
  dashboard: 'GUIDE.DASHBOARD',
  feeds: 'GUIDE.FEEDS',
  recipes: 'GUIDE.RECIPES',
  'recipe-builder': 'GUIDE.RECIPE_BUILDER',
  scenarios: 'GUIDE.SCENARIOS',
  iofc: 'GUIDE.IOFC',
  accuracy: 'GUIDE.ACCURACY',
  loading: 'GUIDE.LOADING',
  groups: 'GUIDE.GROUPS',
  inventory: 'GUIDE.INVENTORY',
  targets: 'GUIDE.TARGETS',
} as const;

export type GuidePageId = keyof typeof GUIDE_PAGES;

@Component({
  selector: 'mf-page-guide',
  standalone: true,
  imports: [MatButtonModule, MatCardModule, MatIconModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-guide" data-testid="page-guide">
      <div class="guide-trigger">
        <button
          mat-stroked-button
          type="button"
          [attr.aria-expanded]="isOpen()"
          [attr.aria-controls]="isOpen() ? cardId() : null"
          (click)="toggle()"
        >
          <mat-icon aria-hidden="true">menu_book</mat-icon>
          {{ 'GUIDE.BUTTON' | translate }}
          <mat-icon class="state-icon" aria-hidden="true">{{
            isOpen() ? 'expand_less' : 'expand_more'
          }}</mat-icon>
        </button>
      </div>

      @if (isOpen()) {
        <mat-card
          appearance="outlined"
          class="guide-card"
          role="region"
          [attr.id]="cardId()"
          [attr.aria-labelledby]="headingId()"
        >
          <mat-card-content>
            <h2 class="guide-title" [attr.id]="headingId()">
              {{ keyPrefix() + '.TITLE' | translate }}
            </h2>
            <p class="guide-intro">
              {{ keyPrefix() + '.INTRO' | translate }}
            </p>

            <h3 class="guide-section-title">
              {{ 'GUIDE.FIELDS_TITLE' | translate }}
            </h3>
            <ul class="guide-tips">
              @for (field of (keyPrefix() + '.FIELDS' | translate); track $index) {
                <li>{{ field }}</li>
              }
            </ul>

            <h3 class="guide-section-title">
              {{ 'GUIDE.ROLES_TITLE' | translate }}
            </h3>
            <ul class="guide-tips">
              @for (role of (keyPrefix() + '.ROLES' | translate); track $index) {
                <li>{{ role }}</li>
              }
            </ul>

            <h3 class="guide-section-title">
              {{ 'GUIDE.DATA_TITLE' | translate }}
            </h3>
            <ul class="guide-tips">
              @for (item of (keyPrefix() + '.DATA' | translate); track $index) {
                <li>{{ item }}</li>
              }
            </ul>

            <h3 class="guide-section-title">
              {{ 'GUIDE.STEPS_TITLE' | translate }}
            </h3>
            <ol class="guide-steps">
              @for (step of (keyPrefix() + '.STEPS' | translate); track $index) {
                <li>{{ step }}</li>
              }
            </ol>

            <h3 class="guide-section-title">
              {{ 'GUIDE.TIPS_TITLE' | translate }}
            </h3>
            <ul class="guide-tips">
              @for (tip of (keyPrefix() + '.TIPS' | translate); track $index) {
                <li>{{ tip }}</li>
              }
            </ul>
          </mat-card-content>
        </mat-card>
      }
    </div>
  `,
  styles: `
    .page-guide {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 12px;
      width: 100%;
      box-sizing: border-box;
      margin-bottom: 20px;
    }

    .guide-trigger {
      display: flex;
      justify-content: flex-end;
    }

    .guide-trigger .state-icon {
      margin-left: 4px;
    }

    .guide-trigger mat-icon {
      width: 20px;
      height: 20px;
      font-size: 20px;
    }

    .guide-card {
      width: 100%;
      max-width: 100%;
      box-sizing: border-box;
      text-align: left;
      overflow-wrap: anywhere;
    }

    .guide-card mat-card-content {
      padding: 20px 24px 22px;
    }

    .guide-title {
      margin: 0 0 8px;
      font-size: 20px;
      font-weight: 600;
      line-height: 1.3;
    }

    .guide-intro {
      margin: 0 0 16px;
      color: rgba(0, 0, 0, 0.65);
      line-height: 1.55;
    }

    .guide-section-title {
      margin: 16px 0 8px;
      font-size: 15px;
      font-weight: 600;
    }

    .guide-steps,
    .guide-tips {
      margin: 0;
      padding-left: 1.4rem;
      line-height: 1.55;
    }

    .guide-steps li + li,
    .guide-tips li + li {
      margin-top: 6px;
    }

    @media (max-width: 600px) {
      .guide-card mat-card-content {
        padding: 16px;
      }
    }
  `,
})
export class PageGuideComponent {
  readonly page = input.required<GuidePageId>();

  protected readonly isOpen = signal(false);
  protected readonly keyPrefix = computed(() => GUIDE_PAGES[this.page()]);
  protected readonly cardId = computed(
    () => `page-guide-${this.page()}-card`,
  );
  protected readonly headingId = computed(
    () => `page-guide-${this.page()}-heading`,
  );

  toggle(): void {
    this.isOpen.update((open) => !open);
  }
}
