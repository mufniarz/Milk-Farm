import { Routes } from '@angular/router';
import { authGuard, featureGuard, guestGuard, loadingGuard, operatorGuard, pricingGuard, setupGuard, trialSignupGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'dashboard',
    pathMatch: 'full',
  },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'accept-invite',
    loadComponent: () =>
      import('./features/team/accept-invite.component').then(
        (m) => m.AcceptInviteComponent,
      ),
  },
  {
    path: 'confirm-ownership',
    loadComponent: () =>
      import('./features/team/confirm-ownership.component').then(
        (m) => m.ConfirmOwnershipComponent,
      ),
  },
  {
    path: 'restore-farm',
    loadComponent: () =>
      import('./features/team/restore-farm.component').then(
        (m) => m.RestoreFarmComponent,
      ),
  },
  {
    path: 'register',
    canActivate: [guestGuard, trialSignupGuard],
    loadComponent: () =>
      import('./features/auth/register.component').then(
        (m) => m.RegisterComponent
      ),
  },
  {
    path: 'pricing',
    canActivate: [pricingGuard],
    loadComponent: () =>
      import('./features/pricing/pricing.component').then(
        (m) => m.PricingComponent
      ),
  },
  {
    path: 'privacy',
    loadComponent: () =>
      import('./core/legal/legal.component').then((m) => m.LegalComponent),
  },
  {
    path: 'terms',
    loadComponent: () =>
      import('./core/legal/legal.component').then((m) => m.LegalComponent),
  },
  {
    path: 'dpa',
    loadComponent: () =>
      import('./core/legal/legal.component').then((m) => m.LegalComponent),
  },
  {
    path: 'retention',
    loadComponent: () =>
      import('./core/legal/legal.component').then((m) => m.LegalComponent),
  },
  {
    path: 'reset-password',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/reset-password.component').then(
        (m) => m.ResetPasswordComponent
      ),
  },
  {
    path: 'setup',
    canActivate: [authGuard, setupGuard],
    loadComponent: () =>
      import('./core/components/setup.component').then((m) => m.SetupComponent),
  },
  {
    path: 'dashboard',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then(
        (m) => m.DashboardComponent
      ),
  },
  {
    path: 'settings',
    canActivate: [authGuard, operatorGuard],
    loadComponent: () =>
      import('./features/settings/farm-settings.component').then(
        (m) => m.FarmSettingsComponent
      ),
  },
  {
    path: 'feeds',
    canActivate: [authGuard, operatorGuard],
    loadComponent: () =>
      import('./features/feeds/feed-list.component').then(
        (m) => m.FeedListComponent
      ),
  },
  {
    path: 'recipes',
    canActivate: [authGuard, operatorGuard],
    loadComponent: () =>
      import('./features/recipes/recipe-list.component').then(
        (m) => m.RecipeListComponent
      ),
  },
  {
    path: 'recipes/new',
    canActivate: [authGuard, operatorGuard],
    loadComponent: () =>
      import('./features/recipes/recipe-builder.component').then(
        (m) => m.RecipeBuilderComponent
      ),
  },
  {
    path: 'scenarios',
    canActivate: [authGuard, featureGuard('scenarios'), operatorGuard],
    loadComponent: () =>
      import('./features/scenarios/scenarios.component').then(
        (m) => m.ScenariosComponent
      ),
  },
  {
    path: 'iofc',
    canActivate: [authGuard, operatorGuard],
    loadComponent: () =>
      import('./features/iofc/iofc.component').then(
        (m) => m.IofcComponent
      ),
  },
  {
    path: 'accuracy',
    canActivate: [authGuard, featureGuard('accuracy'), operatorGuard],
    loadComponent: () =>
      import('./features/accuracy/accuracy.component').then(
        (m) => m.AccuracyComponent
      ),
  },
  {
    path: 'loading',
    canActivate: [authGuard, loadingGuard],
    loadComponent: () =>
      import('./features/loading/loading.component').then(
        (m) => m.LoadingComponent
      ),
  },
  {
    path: 'groups',
    canActivate: [authGuard, operatorGuard],
    loadComponent: () =>
      import('./features/groups/groups.component').then(
        (m) => m.GroupsComponent
      ),
  },
  {
    path: 'inventory',
    canActivate: [authGuard, operatorGuard],
    loadComponent: () =>
      import('./features/inventory/inventory.component').then(
        (m) => m.InventoryComponent
      ),
  },
  {
    path: 'targets',
    canActivate: [authGuard, operatorGuard],
    loadComponent: () =>
      import('./features/targets/targets.component').then(
        (m) => m.TargetsComponent
      ),
  },
  {
    path: 'recipes/:id',
    canActivate: [authGuard, operatorGuard],
    loadComponent: () =>
      import('./features/recipes/recipe-builder.component').then(
        (m) => m.RecipeBuilderComponent
      ),
  },
  {
    path: '**',
    redirectTo: 'dashboard',
  },
];
