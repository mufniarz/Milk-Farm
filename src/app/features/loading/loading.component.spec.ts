import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { LoadingComponent } from './loading.component';
import { FarmRole } from '../../core/models/user.model';
import { GroupService } from '../../core/services/group.service';
import { RecipeService } from '../../core/services/recipe.service';
import { FeedingService } from '../../core/services/feeding.service';
import { InventoryService } from '../../core/services/inventory.service';
import { FeederService } from '../../core/services/feeder.service';
import { FeedingFailureService } from '../../core/services/feeding-failure.service';
import { SystemHealthService } from '../../core/services/system-health.service';
import { FarmContextService } from '../../core/services/farm-context.service';
import { AuthService } from '../../core/services/auth.service';

function operatorRole(role: FarmRole | null): boolean {
  return role === 'owner' || role === 'farmAdmin' || role === 'consultant';
}

interface LoadingTestOptions {
  userId?: string;
  userName?: string;
  feeders?: {
    id: string;
    farmId: string;
    name: string;
    active: boolean;
    accountUid?: string;
  }[];
  ensureFeederId?: string;
}

function configure(
  role: WritableSignal<FarmRole | null>,
  options: LoadingTestOptions = {},
) {
  const userId = options.userId ?? 'owner-uid';
  const feeders = options.feeders ?? [];
  const feederService = {
    getFeeders: () => of(feeders),
    ensureAccountFeeder: jasmine
      .createSpy('ensureAccountFeeder')
      .and.callFake(async (uid: string) => options.ensureFeederId ?? uid),
  };
  const failureService = {
    getOpenFailures: jasmine.createSpy('getOpenFailures').and.returnValue(
      of([
        {
          farmId: 'f1',
          feedingId: 'feeding-1',
          error: 'boom',
          status: 'dead',
          retryCount: 5,
        },
      ]),
    ),
    retryAll: async () => ({ ok: true, resolved: 0, failed: 0 }),
    markHandled: async () => undefined,
  };
  const healthService = {
    getRetryScanHeartbeat: jasmine
      .createSpy('getRetryScanHeartbeat')
      .and.returnValue(
        of({
          lastRunAt: new Date(Date.now() - 30 * 60 * 1000),
          lastRunStatus: 'error',
          docsScanned: 0,
          openFailures: 0,
        }),
      ),
  };
  TestBed.configureTestingModule({
    imports: [LoadingComponent],
    providers: [
      provideTranslateService(),
      { provide: GroupService, useValue: { getGroups: () => of([]) } },
      { provide: RecipeService, useValue: { getRecipeWithFeeds: async () => null } },
      { provide: FeedingService, useValue: { getFeedings: () => of([]) } },
      { provide: InventoryService, useValue: { getItems: () => of([]) } },
      { provide: FeederService, useValue: feederService },
      { provide: FeedingFailureService, useValue: failureService },
      { provide: SystemHealthService, useValue: healthService },
      {
        provide: AuthService,
        useValue: {
          currentUser: signal({
            uid: userId,
            email: `${userId}@example.test`,
          }),
          displayName: signal(options.userName ?? 'Test User'),
        },
      },
      {
        provide: FarmContextService,
        useValue: {
          activeRole: role,
          loading: signal(false),
          activeFarmId: signal('f1'),
          canOperate: () => operatorRole(role()),
        },
      },
    ],
  });
  return { failureService, healthService, feederService };
}

describe('LoadingComponent role access', () => {
  it('subscribes to failures and heartbeat when the role resolves late', () => {
    const role = signal<FarmRole | null>(null);
    configure(role);
    const fixture = TestBed.createComponent(LoadingComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(component.failures.length).toBe(0);

    role.set('owner');
    fixture.detectChanges();

    expect(component.failures.length).toBe(1);
    expect(component.heartbeatLoaded).toBeTrue();
    expect(component.scanUnavailable).toBeTrue();
  });

  it('locks a feeder to its linked name, sees failures read-only and gets no recovery controls', () => {
    const role = signal<FarmRole | null>('feeder');
    const { failureService, healthService } = configure(role, {
      userId: 'feeder-uid',
      userName: 'Feeder One',
      feeders: [
        {
          id: 'feeder-uid',
          farmId: 'f1',
          name: 'Feeder One',
          active: true,
          accountUid: 'feeder-uid',
        },
        {
          id: 'other-feeder',
          farmId: 'f1',
          name: 'Other Feeder',
          active: true,
        },
      ],
    });
    const fixture = TestBed.createComponent(LoadingComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(component.canManageFeeders).toBeFalse();
    expect(component.canRetry).toBeFalse();
    expect(component.visibleFeeders.map((f) => f.id)).toEqual(['feeder-uid']);
    expect(component.selectedFeederId).toBe('feeder-uid');
    expect(fixture.nativeElement.querySelectorAll('.feeder-add').length).toBe(0);
    expect(
      fixture.nativeElement.querySelector('#loading-feeder-help'),
    ).not.toBeNull();
    // Failures are visible, but the retry/resolve actions are not offered.
    expect(failureService.getOpenFailures).toHaveBeenCalled();
    expect(healthService.getRetryScanHeartbeat).toHaveBeenCalled();
    expect(component.failures.length).toBe(1);
    const failureAlert = fixture.nativeElement.querySelector('.alert.caution');
    expect(failureAlert).not.toBeNull();
    expect(failureAlert.querySelector('button')).toBeNull();

    role.set('consultant');
    fixture.detectChanges();
    expect(component.canManageFeeders).toBeTrue();
    expect(component.canRetry).toBeFalse();
    expect(component.visibleFeeders.length).toBe(2);
    expect(fixture.nativeElement.querySelector('.feeder-add')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#loading-feeder-help')).toBeNull();

    role.set('owner');
    fixture.detectChanges();
    expect(component.canRetry).toBeTrue();
    expect(component.failures.length).toBe(1);
  });

  it('auto-creates the linked feeder name when a feeder has none', async () => {
    const role = signal<FarmRole | null>('feeder');
    const { feederService } = configure(role, {
      userId: 'feeder-uid',
      userName: 'Feeder One',
      feeders: [
        {
          id: 'other-feeder',
          farmId: 'f1',
          name: 'Other Feeder',
          active: true,
        },
      ],
    });
    const fixture = TestBed.createComponent(LoadingComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(feederService.ensureAccountFeeder).toHaveBeenCalledWith(
      'feeder-uid',
      'Feeder One',
    );
    expect(fixture.componentInstance.selectedFeederId).toBe('feeder-uid');
    expect(fixture.componentInstance.visibleFeeders).toEqual([]);
  });
});
