import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { MatSnackBar } from '@angular/material/snack-bar';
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
  feedings?: {
    id: string;
    status: string;
    [key: string]: unknown;
  }[];
}

function configure(
  role: WritableSignal<FarmRole | null>,
  options: LoadingTestOptions = {},
) {
  const userId = options.userId ?? 'owner-uid';
  const feeders = options.feeders ?? [];
  const feederService = {
    getFeeders: () => of(feeders),
    setActive: jasmine.createSpy('setActive').and.resolveTo(undefined),
    ensureAccountFeeder: jasmine
      .createSpy('ensureAccountFeeder')
      .and.callFake(async (uid: string) => options.ensureFeederId ?? uid),
  };
  const feedingService = {
    getFeedings: () => of(options.feedings ?? []),
    getDraftState: jasmine
      .createSpy('getDraftState')
      .and.resolveTo('draft' as const),
    saveDraft: jasmine.createSpy('saveDraft').and.resolveTo(undefined),
    confirm: jasmine.createSpy('confirm').and.resolveTo(undefined),
    deleteDraft: jasmine.createSpy('deleteDraft').and.resolveTo(undefined),
  };
  const snackBar = { open: jasmine.createSpy('open') };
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
      { provide: MatSnackBar, useValue: snackBar },
      { provide: GroupService, useValue: { getGroups: () => of([]) } },
      { provide: RecipeService, useValue: { getRecipeWithFeeds: async () => null } },
      { provide: FeedingService, useValue: feedingService },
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
  return { failureService, healthService, feederService, feedingService, snackBar };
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
    expect(component.canDeleteDraft).toBeFalse();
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
    expect(component.canDeleteDraft).toBeFalse();
    expect(component.visibleFeeders.length).toBe(2);
    expect(fixture.nativeElement.querySelector('.feeder-add')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#loading-feeder-help')).toBeNull();

    role.set('owner');
    fixture.detectChanges();
    expect(component.canRetry).toBeTrue();
    expect(component.canDeleteDraft).toBeTrue();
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

  it('falls back to the email local part when the display name is only whitespace', async () => {
    const role = signal<FarmRole | null>('feeder');
    const { feederService } = configure(role, {
      userId: 'feeder-uid',
      userName: '   ',
      feeders: [],
    });
    const fixture = TestBed.createComponent(LoadingComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(feederService.ensureAccountFeeder).toHaveBeenCalledWith(
      'feeder-uid',
      'feeder-uid',
    );
  });

  it('keeps the linked feeder selected after a feeder confirms a load', async () => {
    const role = signal<FarmRole | null>('feeder');
    const { feedingService } = configure(role, {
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
      ],
    });
    const fixture = TestBed.createComponent(LoadingComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.groups = [
      {
        id: 'g1',
        farmId: 'f1',
        name: 'Test group',
        animalGroupId: 'lactating',
        headCount: 10,
        activeRecipeId: 'r1',
        externalId: null,
      },
    ];
    component.selectedGroupId = 'g1';
    component.recipeId = 'r1';
    component.lines = [
      {
        lineId: 'l1',
        feedId: 'feed1',
        feedName: 'Silage',
        calledKgAsFed: 10,
        loadedKgAsFed: 10,
        costPerKgAsFed: 0.1,
      },
    ];
    await component.save(true);
    fixture.detectChanges();

    expect(feedingService.saveDraft).toHaveBeenCalled();
    expect(feedingService.confirm).toHaveBeenCalled();
    expect(component.selectedFeederId).toBe('feeder-uid');
    expect(component.selectedGroupId).toBe('');
    component.ngOnDestroy();
  });

  it('lets an owner delete a saved draft and offers no Delete control to a consultant', async () => {
    const role = signal<FarmRole | null>('owner');
    const draft = {
      id: 'draft-1',
      farmId: 'f1',
      date: '2026-12-31',
      herdGroupId: 'g1',
      feederId: 'other-feeder',
      status: 'draft',
      lines: [],
    };
    const { feedingService } = configure(role, {
      userId: 'owner-uid',
      feeders: [
        {
          id: 'other-feeder',
          farmId: 'f1',
          name: 'Other Feeder',
          active: true,
        },
      ],
      feedings: [draft],
    });
    const fixture = TestBed.createComponent(LoadingComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.feedingId = 'draft-1';
    component.selectedFeederId = 'other-feeder';
    component.selectedGroupId = 'g1';
    component.recipeId = 'r1';
    component.lines = [
      {
        lineId: 'l1',
        feedId: 'feed1',
        feedName: 'Silage',
        calledKgAsFed: 10,
        loadedKgAsFed: 10,
        costPerKgAsFed: 0.1,
      },
    ];
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#loading-delete-draft')).not.toBeNull();
    const confirmSpy = spyOn(window, 'confirm').and.returnValue(true);
    await component.deleteDraft();
    fixture.detectChanges();

    expect(confirmSpy).toHaveBeenCalled();
    expect(feedingService.deleteDraft).toHaveBeenCalledWith('draft-1');
    expect(component.feedingId).toBe('');
    expect(component.selectedGroupId).toBe('');

    role.set('consultant');
    component.feedingId = 'draft-1';
    component.selectedGroupId = 'g1';
    component.recipeId = 'r1';
    fixture.detectChanges();
    expect(component.canDeleteDraft).toBeFalse();
    expect(fixture.nativeElement.querySelector('#loading-delete-draft')).toBeNull();
  });

  it('lets an operator retire an unlinked feeder and hides inactive names', async () => {
    const role = signal<FarmRole | null>('owner');
    const { feederService } = configure(role, {
      userId: 'owner-uid',
      feeders: [
        {
          id: 'active-other',
          farmId: 'f1',
          name: 'Old Feeder',
          active: true,
        },
        {
          id: 'retired-one',
          farmId: 'f1',
          name: 'Retired Feeder',
          active: false,
        },
        {
          id: 'linked-feeder',
          farmId: 'f1',
          name: 'Linked Feeder',
          active: true,
          accountUid: 'linked-uid',
        },
      ],
    });
    const fixture = TestBed.createComponent(LoadingComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(component.visibleFeeders.map((f) => f.id)).toEqual([
      'active-other',
      'linked-feeder',
    ]);
    component.selectedFeederId = 'active-other';
    fixture.detectChanges();
    expect(component.canRetireSelectedFeeder).toBeTrue();
    component.selectedFeederId = 'linked-feeder';
    fixture.detectChanges();
    expect(component.canRetireSelectedFeeder).toBeFalse();
    component.selectedFeederId = 'active-other';
    spyOn(window, 'confirm').and.returnValue(true);

    await component.retireFeeder();
    expect(feederService.setActive).toHaveBeenCalledWith('active-other', false);
    expect(component.selectedFeederId).toBe('');
  });

  it('shows a friendly message and resets the form when someone else confirms the draft', async () => {
    const role = signal<FarmRole | null>('owner');
    const { feedingService } = configure(role, {
      userId: 'owner-uid',
      feeders: [
        {
          id: 'other-feeder',
          farmId: 'f1',
          name: 'Other Feeder',
          active: true,
        },
      ],
    });
    feedingService.saveDraft.and.rejectWith(new Error('permission-denied'));
    feedingService.getDraftState.and.resolveTo('confirmed');
    const fixture = TestBed.createComponent(LoadingComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.groups = [
      {
        id: 'g1',
        farmId: 'f1',
        name: 'Test group',
        animalGroupId: 'lactating',
        headCount: 10,
        activeRecipeId: 'r1',
        externalId: null,
      },
    ];
    component.selectedGroupId = 'g1';
    component.recipeId = 'r1';
    component.selectedFeederId = 'other-feeder';
    component.feedingId = 'draft-1';
    component.lines = [
      {
        lineId: 'l1',
        feedId: 'feed1',
        feedName: 'Silage',
        calledKgAsFed: 10,
        loadedKgAsFed: 10,
        costPerKgAsFed: 0.1,
      },
    ];
    const instantSpy = spyOn(
      (component as any).translate,
      'instant',
    ).and.callThrough();
    spyOn(console, 'error');

    await component.save(false);

    expect(feedingService.getDraftState).toHaveBeenCalledWith('draft-1');
    expect(instantSpy).toHaveBeenCalledWith('LOADING.CONFIRMED_ELSEWHERE');
    expect(component.feedingId).toBe('');
    expect(component.selectedGroupId).toBe('');
  });

  it('shows a friendly message and resets the form when someone else removes the draft', async () => {
    const role = signal<FarmRole | null>('owner');
    const { feedingService } = configure(role, {
      userId: 'owner-uid',
      feeders: [],
    });
    feedingService.saveDraft.and.rejectWith(new Error('permission-denied'));
    feedingService.getDraftState.and.resolveTo('missing');
    const fixture = TestBed.createComponent(LoadingComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.groups = [
      {
        id: 'g1',
        farmId: 'f1',
        name: 'Test group',
        animalGroupId: 'lactating',
        headCount: 10,
        activeRecipeId: 'r1',
        externalId: null,
      },
    ];
    component.selectedGroupId = 'g1';
    component.recipeId = 'r1';
    component.selectedFeederId = 'some-feeder';
    component.feedingId = 'draft-1';
    component.lines = [
      {
        lineId: 'l1',
        feedId: 'feed1',
        feedName: 'Silage',
        calledKgAsFed: 10,
        loadedKgAsFed: 10,
        costPerKgAsFed: 0.1,
      },
    ];
    const instantSpy = spyOn(
      (component as any).translate,
      'instant',
    ).and.callThrough();
    spyOn(console, 'error');

    await component.save(false);

    expect(feedingService.getDraftState).toHaveBeenCalledWith('draft-1');
    expect(instantSpy).toHaveBeenCalledWith('LOADING.DRAFT_REMOVED_ELSEWHERE');
    expect(component.feedingId).toBe('');
    expect(component.selectedGroupId).toBe('');
  });
});
