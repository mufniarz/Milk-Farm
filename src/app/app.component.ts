import { Component, computed, inject, signal } from '@angular/core';
import {
  NavigationEnd,
  Router,
  RouterOutlet,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { CommonModule } from '@angular/common';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from './core/services/auth.service';
import { FarmContextService } from './core/services/farm-context.service';
import { LanguageService } from './core/services/language.service';
import { TrialBannerComponent } from './core/components/trial-banner.component';

@Component({
  selector: 'mf-root',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatSidenavModule,
    MatToolbarModule,
    MatListModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    TranslatePipe,
    TrialBannerComponent,
  ],
  template: `
    @if (authService.isAuthenticated() && !standaloneRoute()) {
      <mat-sidenav-container class="app-container">
        <mat-sidenav
          #sidenav
          [mode]="isMobile() ? 'over' : 'side'"
          [opened]="!isMobile()"
          class="app-sidenav"
        >
          <div class="sidenav-header">
            <div class="logo-container">
              <mat-icon class="logo-icon">agriculture</mat-icon>
              <span class="logo-text">RationProfit</span>
            </div>
            @if (activeFarmName()) {
              @if (memberships().length > 1) {
                <button
                  type="button"
                  class="sidenav-farm-switch"
                  [matMenuTriggerFor]="farmMenu"
                  [attr.aria-label]="('NAV.SWITCH_FARM' | translate) + ': ' + activeFarmName()"
                  [attr.title]="activeFarmName()"
                >
                  <span class="sidenav-farm-name">{{ activeFarmName() }}</span>
                  <mat-icon aria-hidden="true">expand_more</mat-icon>
                </button>
                <mat-menu #farmMenu="matMenu">
                  @for (farm of memberships(); track farm.farmId) {
                    <button
                      mat-menu-item
                      type="button"
                      (click)="switchFarm(farm.farmId)"
                      [disabled]="farm.farmId === activeFarmId()"
                    >
                      <mat-icon>{{ farm.farmId === activeFarmId() ? 'check' : 'agriculture' }}</mat-icon>
                      <span>{{ farm.farmName }}</span>
                    </button>
                  }
                </mat-menu>
              } @else {
                <div class="sidenav-farm" [attr.title]="activeFarmName()">{{ activeFarmName() }}</div>
              }
            }
          </div>

          <mat-nav-list>
            <a
              mat-list-item
              routerLink="/dashboard"
              routerLinkActive="active-link"
            >
              <mat-icon matListItemIcon>dashboard</mat-icon>
              <span matListItemTitle>{{ 'NAV.DASHBOARD' | translate }}</span>
            </a>
            @if (canOperate()) {
            <a mat-list-item routerLink="/feeds" routerLinkActive="active-link">
              <mat-icon matListItemIcon>grass</mat-icon>
              <span matListItemTitle>{{ 'NAV.FEEDS' | translate }}</span>
            </a>
            <a
              mat-list-item
              routerLink="/recipes"
              routerLinkActive="active-link"
            >
              <mat-icon matListItemIcon>science</mat-icon>
              <span matListItemTitle>{{ 'NAV.RECIPES' | translate }}</span>
            </a>
            @if (hasFeature('scenarios')) {
            <a
              mat-list-item
              routerLink="/scenarios"
              routerLinkActive="active-link"
            >
              <mat-icon matListItemIcon>compare_arrows</mat-icon>
              <span matListItemTitle>{{ 'NAV.SCENARIOS' | translate }}</span>
            </a>
            }
            <a
              mat-list-item
              routerLink="/iofc"
              routerLinkActive="active-link"
            >
              <mat-icon matListItemIcon>trending_up</mat-icon>
              <span matListItemTitle>{{ 'NAV.IOFC' | translate }}</span>
            </a>
            @if (hasFeature('accuracy')) {
            <a
              mat-list-item
              routerLink="/accuracy"
              routerLinkActive="active-link"
            >
              <mat-icon matListItemIcon>insights</mat-icon>
              <span matListItemTitle>{{ 'NAV.ACCURACY' | translate }}</span>
            </a>
            }
            }
            @if (canLoad()) {
            <a
              mat-list-item
              routerLink="/loading"
              routerLinkActive="active-link"
            >
              <mat-icon matListItemIcon>scale</mat-icon>
              <span matListItemTitle>{{ 'NAV.LOADING' | translate }}</span>
            </a>
            }
            @if (canOperate()) {
            <a
              mat-list-item
              routerLink="/groups"
              routerLinkActive="active-link"
            >
              <mat-icon matListItemIcon>pets</mat-icon>
              <span matListItemTitle>{{ 'NAV.GROUPS' | translate }}</span>
            </a>
            <a
              mat-list-item
              routerLink="/inventory"
              routerLinkActive="active-link"
            >
              <mat-icon matListItemIcon>inventory_2</mat-icon>
              <span matListItemTitle>{{ 'NAV.INVENTORY' | translate }}</span>
            </a>
            <a
              mat-list-item
              routerLink="/targets"
              routerLinkActive="active-link"
            >
              <mat-icon matListItemIcon>track_changes</mat-icon>
              <span matListItemTitle>{{ 'NAV.TARGETS' | translate }}</span>
            </a>
            }
            @if (canViewPricing()) {
              <a mat-list-item routerLink="/pricing" routerLinkActive="active-link">
                <mat-icon matListItemIcon>payments</mat-icon>
                <span matListItemTitle>{{ 'NAV.PRICING' | translate }}</span>
              </a>
            }
            @if (canManageFarm()) {
              <a mat-list-item routerLink="/settings" routerLinkActive="active-link">
                <mat-icon matListItemIcon>settings</mat-icon>
                <span matListItemTitle>{{ 'NAV.SETTINGS' | translate }}</span>
              </a>
            }
          </mat-nav-list>

          <div class="sidenav-footer">
            <mat-nav-list>
              <a mat-list-item (click)="authService.logout()">
                <mat-icon matListItemIcon>logout</mat-icon>
                <span matListItemTitle>{{ 'NAV.LOGOUT' | translate }}</span>
              </a>
            </mat-nav-list>
            <div class="sidenav-legal">
              <a routerLink="/privacy">Privacy</a>
              <a routerLink="/terms">Terms</a>
              <a routerLink="/dpa">DPA</a>
              <a routerLink="/retention">Retention</a>
            </div>
          </div>
        </mat-sidenav>

        <mat-sidenav-content class="app-content">
          <mat-toolbar class="app-toolbar">
            <button
              mat-icon-button
              (click)="sidenav.toggle()"
              class="menu-toggle"
            >
              <mat-icon>menu</mat-icon>
            </button>

            <span class="toolbar-spacer"></span>

            <!-- Language Toggle -->
            <button mat-icon-button [matMenuTriggerFor]="langMenu">
              <mat-icon>language</mat-icon>
            </button>
            <mat-menu #langMenu="matMenu">
              <button mat-menu-item (click)="switchLanguage('it')">
                🇮🇹 Italiano
              </button>
              <button mat-menu-item (click)="switchLanguage('en')">
                🇬🇧 English
              </button>
            </mat-menu>

            <!-- User Menu -->
            <button mat-icon-button [matMenuTriggerFor]="userMenu">
              <mat-icon>account_circle</mat-icon>
            </button>
            <mat-menu #userMenu="matMenu">
              <div class="user-menu-header" mat-menu-item disabled>
                <strong>{{ authService.displayName() }}</strong>
              </div>
              <button mat-menu-item (click)="authService.logout()">
                <mat-icon>logout</mat-icon>
                {{ 'NAV.LOGOUT' | translate }}
              </button>
            </mat-menu>
          </mat-toolbar>

          <main class="main-content">
            @if (noFarmNotice()) {
              <div class="no-farm-notice" role="status">
                <mat-icon aria-hidden="true">info</mat-icon>
                <span>{{ 'SETTINGS.NO_FARM' | translate }} {{ 'SETTINGS.NO_FARM_HELP' | translate }}</span>
                <a href="mailto:marcin.ufniarz@savvyworker.com">{{ 'SETTINGS.CONTACT_SUPPORT' | translate }}</a>
              </div>
            }
            <mf-trial-banner />
            <router-outlet />
          </main>
        </mat-sidenav-content>
      </mat-sidenav-container>
    } @else {
      <router-outlet />
    }
  `,
  styles: `
    .app-container {
      height: 100vh;
    }

    .app-sidenav {
      width: 260px;
      background: linear-gradient(180deg, #0f0c29 0%, #1a1a3e 100%);
      color: #ffffff;
      border-right: none;
      display: flex;
      flex-direction: column;
    }

    .sidenav-header {
      padding: 24px 16px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }
    .no-farm-notice {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 16px;
      padding: 12px 16px;
      border: 1px solid #f3e1a8;
      border-radius: 12px;
      background: #fff8e1;
      color: #6b4d00;
      font-size: 14px;
      line-height: 1.4;
    }
    .no-farm-notice mat-icon {
      width: 20px;
      height: 20px;
      font-size: 20px;
      flex: 0 0 auto;
    }
    .no-farm-notice a {
      color: #6b4d00;
      font-weight: 600;
    }
    .sidenav-farm {
      margin-top: 6px;
      padding-left: 44px;
      color: rgba(255, 255, 255, 0.58);
      font-size: 12px;
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sidenav-farm-switch {
      display: flex;
      align-items: center;
      gap: 2px;
      margin: 6px 0 0 44px;
      padding: 0;
      border: 0;
      background: transparent;
      color: rgba(255, 255, 255, 0.72);
      font: inherit;
      font-size: 12px;
      line-height: 1.3;
      cursor: pointer;
      max-width: calc(100% - 52px);
    }
    .sidenav-farm-switch:hover,
    .sidenav-farm-switch:focus-visible {
      color: #ffffff;
      outline: none;
    }
    .sidenav-farm-switch:focus-visible {
      text-decoration: underline;
    }
    .sidenav-farm-switch mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
      flex: 0 0 auto;
    }
    .sidenav-farm-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .logo-container {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .logo-icon {
      font-size: 32px;
      width: 32px;
      height: 32px;
      color: #4ecca3;
    }

    .logo-text {
      font-size: 22px;
      font-weight: 700;
      color: #ffffff;
      letter-spacing: -0.5px;
    }

    .app-sidenav mat-nav-list a {
      color: rgba(255, 255, 255, 0.78) !important;
    }

    .app-sidenav mat-nav-list a span[matListItemTitle] {
      color: rgba(255, 255, 255, 0.78) !important;
    }

    .app-sidenav mat-nav-list a.active-link span[matListItemTitle] {
      color: #ffffff !important;
    }

    .app-sidenav mat-nav-list a.active-link {
      background: rgba(78, 204, 163, 0.22) !important;
      color: #ffffff !important;
    }

    .sidenav-legal { display: flex; flex-wrap: wrap; gap: 10px; padding: 12px 16px; border-top: 1px solid rgba(255,255,255,0.08); }
    .sidenav-legal a { color: rgba(255,255,255,0.7); font-size: 12px; text-decoration: none; }
    .sidenav-legal a:hover { text-decoration: underline; }
    .sidenav-footer {
      margin-top: auto;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
    }

    .app-toolbar {
      background: transparent;
      color: inherit;
      box-shadow: none;
      border-bottom: 1px solid rgba(0, 0, 0, 0.08);
    }

    .menu-toggle {
      display: none;
    }

    @media (max-width: 800px) {
      .menu-toggle {
        display: inline-flex;
      }
      .main-content {
        padding: 16px;
      }
      .app-sidenav {
        width: 260px;
      }
    }

    .toolbar-spacer {
      flex: 1;
    }

    .main-content {
      padding: 24px;
      max-width: 1400px;
      margin: 0 auto;
    }

    .active-link {
      background: rgba(78, 204, 163, 0.12) !important;
    }

    .user-menu-header {
      padding: 8px 16px;
      opacity: 1 !important;
    }

    @media (max-width: 768px) {
      .menu-toggle {
        display: inline-flex;
      }

      .app-sidenav {
        width: 240px;
      }
    }
  `,
})
export class AppComponent {
  private translate = inject(TranslateService);
  authService = inject(AuthService);
  private farmContext = inject(FarmContextService);
  private language = inject(LanguageService);
  private router = inject(Router);
  readonly canOperate = computed(() => this.farmContext.canOperate());
  readonly canLoad = computed(() => this.farmContext.canLoad());
  readonly canViewPricing = computed(() => this.farmContext.canViewPricing());
  readonly activeFarmName = this.farmContext.activeFarmName;
  readonly memberships = this.farmContext.memberships;
  readonly activeFarmId = this.farmContext.activeFarmId;
  readonly noFarmNotice = computed(
    () =>
      !this.farmContext.loading() &&
      !this.farmContext.activeFarmId() &&
      !!this.authService.userProfile(),
  );
  readonly canManageFarm = computed(() => {
    const role = this.farmContext.activeRole();
    return role === 'owner' || role === 'farmAdmin';
  });
  readonly standaloneRoute = signal(false);

  hasFeature(feature: string): boolean {
    return this.farmContext.hasFeature(feature);
  }
  readonly isMobile = signal(false);

  constructor() {
    this.translate.addLangs(['it', 'en']);
    this.language.init();
    const isStandalone = (url: string) =>
      url.startsWith('/accept-invite') ||
      url.startsWith('/confirm-ownership') ||
      url.startsWith('/restore-farm');
    this.standaloneRoute.set(isStandalone(this.router.url));
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.standaloneRoute.set(isStandalone(event.urlAfterRedirects));
      }
    });
    const media = window.matchMedia('(max-width: 800px)');
    this.isMobile.set(media.matches);
    media.addEventListener('change', (event) =>
      this.isMobile.set(event.matches),
    );
  }

  switchLanguage(lang: string): void {
    this.language.use(lang);
  }

  async switchFarm(farmId: string): Promise<void> {
    if (farmId === this.farmContext.activeFarmId()) return;
    try {
      await this.farmContext.switchFarm(farmId);
      await this.router.navigate(['/dashboard']);
    } catch (error) {
      console.error('Failed to switch farm', error);
    }
  }
}
