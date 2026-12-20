import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth, user } from '@angular/fire/auth';
import { FarmContextService } from '../services/farm-context.service';
import { map, take } from 'rxjs/operators';
import { firstValueFrom } from 'rxjs';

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
 * Operational pages (feeds, recipes, loading, reports, targets) are limited to
 * owner, farm admin and consultant. A feeder account is Dashboard-only in this
 * release: feeder names are recorded on loads by an operator, not feeder logins.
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
