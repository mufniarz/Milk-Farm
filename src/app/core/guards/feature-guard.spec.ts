import { TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { featureGuard } from './auth.guard';
import { FarmContextService } from '../services/farm-context.service';

describe('featureGuard', () => {
  const stubContext = (grantsLoaded: boolean, hasFeature: boolean, loading = false) =>
    ({
      loading: () => loading,
      grantsLoaded: () => grantsLoaded,
      hasFeature: (f: string) => hasFeature,
    }) as unknown as FarmContextService;

  beforeEach(() => TestBed.configureTestingModule({ providers: [] }));

  it('allows navigation when the feature is granted', async () => {
    TestBed.overrideProvider(FarmContextService, { useValue: stubContext(true, true) });
    const router = { createUrlTree: jasmine.createSpy().and.returnValue('tree') };
    TestBed.overrideProvider(Router, { useValue: router });
    const result = await TestBed.runInInjectionContext(() => featureGuard('scenarios')({} as any, {} as any) as Promise<any>);
    expect(result).toBe(true);
  });

  it('redirects to the dashboard when the feature is not granted', async () => {
    TestBed.overrideProvider(FarmContextService, { useValue: stubContext(true, false) });
    const router = { createUrlTree: jasmine.createSpy().and.returnValue('tree') };
    TestBed.overrideProvider(Router, { useValue: router });
    const result = await TestBed.runInInjectionContext(() => featureGuard('scenarios')({} as any, {} as any) as Promise<any>);
    expect(router.createUrlTree).toHaveBeenCalledWith(['/dashboard']);
    expect(result).toBe('tree');
  });

  it('resolves to the dashboard redirect after the grant-load timeout instead of hanging', fakeAsync(() => {
    TestBed.overrideProvider(FarmContextService, { useValue: stubContext(false, false) });
    const router = { createUrlTree: jasmine.createSpy().and.returnValue('tree') };
    TestBed.overrideProvider(Router, { useValue: router });
    let result: unknown;
    (TestBed.runInInjectionContext(() => featureGuard('scenarios')({} as any, {} as any) as Promise<any>)).then((r) => (result = r));
    tick(15000);
    flushMicrotasks();
    expect(router.createUrlTree).toHaveBeenCalledWith(['/dashboard']);
    expect(result).toBe('tree');
  }));
});
