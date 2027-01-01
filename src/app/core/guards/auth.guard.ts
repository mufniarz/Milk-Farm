import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth, user } from '@angular/fire/auth';
import { FarmContextService } from '../services/farm-context.service';
import { map, take } from 'rxjs/operators';
import { firstValueFrom } from 'rxjs';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

/**
 * Route guard that redirects unauthenticated users to /login.
 */
export const authGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  const router = inject(Router);

  return user(auth).pipe(
    take(1),
    map((firebaseUser) => {
      if (firebaseUser) {
        return true;
      }
      return router.createUrlTree(['/login']);
    })
  );
};

/**
 * Route guard that redirects authenticated users away from login/register.
 */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  const router = inject(Router);

  return user(auth).pipe(
    take(1),
    map((firebaseUser) => {
      if (!firebaseUser) {
        return true;
      }
      return router.createUrlTree(['/dashboard']);
    })
  );
};


/**
 * Operational pages (feeds, recipes, reports, groups, inventory, targets and
 * settings) are limited to owner, farm admin and consultant. Loading has its
 * own guard because a feeder account may record and confirm loads there.
 */
export const operatorGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  const farmContext = inject(FarmContextService);

  const firebaseUser = await firstValueFrom(user(auth).pipe(take(1)));
  if (!firebaseUser) {
    return router.createUrlTree(['/login']);
  }

  // Farm memberships load asynchronously after sign-in. Wait briefly so a
  // direct URL does not redirect an authorised operator before the role is known.
  const started = Date.now();
  while (farmContext.loading() && Date.now() - started < 5000) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  return farmContext.canOperate()
    ? true
    : router.createUrlTree(['/dashboard']);
};

/**
 * Loading is available to the operational roles and to the Loading-only
 * feeder role. Every other operational route still uses operatorGuard.
 */
export const loadingGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  const farmContext = inject(FarmContextService);

  const firebaseUser = await firstValueFrom(user(auth).pipe(take(1)));
  if (!firebaseUser) {
    return router.createUrlTree(['/login']);
  }

  const started = Date.now();
  while (farmContext.loading() && Date.now() - started < 5000) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  return farmContext.canLoad()
    ? true
    : router.createUrlTree(['/dashboard']);
};

/**
 * The pricing page is public marketing copy for signed-out visitors. A
 * signed-in feeder has no billing access and is redirected to Dashboard;
 * owner, farm admin and consultant may view plan information.
 */
export const pricingGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  const farmContext = inject(FarmContextService);

  const firebaseUser = await firstValueFrom(user(auth).pipe(take(1)));
  if (!firebaseUser) return true;

  const started = Date.now();
  while (farmContext.loading() && Date.now() - started < 5000) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  return farmContext.canViewPricing()
    ? true
    : router.createUrlTree(['/dashboard']);
};


/**
 * Public trial signup is gated by system/featureFlags.phase1Trial.
 * While that flag is false (Phase 0), /register is closed so no new farm can
 * be created without a plan before the trial signup flow ships.
 */
export const trialSignupGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const firestore = inject(Firestore);
  try {
    const snapshot = await getDoc(doc(firestore, 'system/featureFlags'));
    return snapshot.exists() && snapshot.data()?.['phase1Trial'] === true
      ? true
      : router.createUrlTree(['/login']);
  } catch {
    return router.createUrlTree(['/login']);
  }
};

/**
 * Route to /setup only when the user is authenticated and has no active
 * membership. Wait for memberships to finish loading before redirecting.
 */
export const setupGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  const farmContext = inject(FarmContextService);

  const firebaseUser = await firstValueFrom(user(auth).pipe(take(1)));
  if (!firebaseUser) {
    return router.createUrlTree(['/login']);
  }

  const started = Date.now();
  while (farmContext.loading() && Date.now() - started < 5000) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return farmContext.memberships().length === 0
    ? true
    : router.createUrlTree(['/dashboard']);
};

/**
 * Guard a route by a tier-gated feature. Redirects to the dashboard when the
 * active farm does not grant the feature. Waits for memberships and grants to
 * load before deciding (a not-yet-loaded grant is not a denied grant).
 */
export const featureGuard = (feature: string): CanActivateFn => async () => {
  const router = inject(Router);
  const farmContext = inject(FarmContextService);
  const started = Date.now();
  const sleep = () => new Promise((resolve) => setTimeout(resolve, 25));
  // Tolerate slow farm-doc loads (mobile/3G). A not-yet-loaded grant must not
  // be treated as a denied grant; on timeout we fall through to the check
  // rather than silently denying, and the page itself can keep rendering.
  while (farmContext.loading() && Date.now() - started < 15000) {
    await sleep();
  }
  while (!farmContext.grantsLoaded() && Date.now() - started < 15000) {
    await sleep();
  }
  return farmContext.hasFeature(feature)
    ? true
    : router.createUrlTree(['/dashboard']);
};
