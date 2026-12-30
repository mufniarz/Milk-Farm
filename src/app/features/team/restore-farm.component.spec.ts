import { Signal, computed, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { FarmRestorePreview } from '../../core/models/team.model';
import { AuthService } from '../../core/services/auth.service';
import { TeamService } from '../../core/services/team.service';
import { RestoreFarmComponent } from './restore-farm.component';

const TOKEN = 'restore-123456789012345678901';

function preview(
  overrides: Partial<FarmRestorePreview> = {},
): FarmRestorePreview {
  return {
    farmName: 'Old Farm',
    ownerEmail: 'owner@example.test',
    ownerName: 'Old Owner',
    scheduledDeletionAt: 1_700_000_000_000,
    subscriptionCanceled: false,
    ...overrides,
  };
}

describe('RestoreFarmComponent', () => {
  let harness: RouterTestingHarness;
  let component: RestoreFarmComponent;
  let teamService: jasmine.SpyObj<TeamService>;
  let auth: {
    currentUser: WritableSignal<{ uid: string; email: string } | null>;
    isAuthenticated: Signal<boolean>;
    signOutForInvitation: jasmine.Spy;
    refreshProfile: jasmine.Spy;
  };
  let router: Router;

  beforeEach(async () => {
    teamService = jasmine.createSpyObj<TeamService>('TeamService', [
      'getFarmRestore',
      'restoreFarm',
    ]);
    teamService.getFarmRestore.and.returnValue(Promise.resolve(preview()));
    teamService.restoreFarm.and.returnValue(
      Promise.resolve({
        farmId: 'farm-1',
        farmName: 'Old Farm',
        restoredMembers: 2,
      }),
    );
    const currentUser = signal<{ uid: string; email: string } | null>(null);
    auth = {
      currentUser,
      isAuthenticated: computed(() => currentUser() !== null),
      signOutForInvitation: jasmine
        .createSpy('signOutForInvitation')
        .and.callFake(async () => {
          currentUser.set(null);
        }),
      refreshProfile: jasmine.createSpy('refreshProfile').and.resolveTo(),
    };

    await TestBed.configureTestingModule({
      imports: [RestoreFarmComponent],
      providers: [
        provideRouter([
          { path: 'restore-farm', component: RestoreFarmComponent },
        ]),
        provideNoopAnimations(),
        provideTranslateService({ lang: 'en' }),
        { provide: TeamService, useValue: teamService },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    harness = await RouterTestingHarness.create();
    component = (await harness.navigateByUrl(
      `/restore-farm?farm=farm-1&token=${TOKEN}`,
      RestoreFarmComponent,
    )) as RestoreFarmComponent;
    await harness.fixture.whenStable();
    harness.detectChanges();
  });

  it('shows the scheduled-deletion summary and sends signed-out owners through login', () => {
    expect(teamService.getFarmRestore).toHaveBeenCalledWith('farm-1', TOKEN);
    const text = harness.routeNativeElement?.textContent ?? '';
    expect(text).toContain('Old Farm');
    expect(text).toContain('Old Owner');
    expect(harness.routeNativeElement?.querySelector('.signin-box')).not.toBeNull();
    const signIn = harness.routeNativeElement?.querySelector(
      '.signin-box button',
    ) as HTMLButtonElement | null;
    signIn!.click();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: {
        returnUrl: `/restore-farm?farm=farm-1&token=${TOKEN}`,
      },
    });
  });

  it('restores for the owner and returns to the restored farm', async () => {
    auth.currentUser.set({ uid: 'owner-1', email: 'owner@example.test' });
    harness.detectChanges();

    const restoreButton = harness.routeNativeElement?.querySelector(
      '#restore-farm-submit',
    ) as HTMLButtonElement | null;
    expect(restoreButton).not.toBeNull();
    restoreButton!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(teamService.restoreFarm).toHaveBeenCalledWith('farm-1', TOKEN);
    expect(auth.refreshProfile).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard'], {
      replaceUrl: true,
    });
  });

  it('shows the wrong-account state and can sign out to switch', async () => {
    auth.currentUser.set({ uid: 'wrong', email: 'wrong@example.test' });
    harness.detectChanges();

    expect(component.emailMatches()).toBeFalse();
    expect(harness.routeNativeElement?.querySelector('.mismatch')).not.toBeNull();
    const switchButton = harness.routeNativeElement?.querySelector(
      '.mismatch button',
    ) as HTMLButtonElement | null;
    switchButton!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(auth.signOutForInvitation).toHaveBeenCalled();
    expect(harness.routeNativeElement?.querySelector('.signin-box')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('.mismatch')).toBeNull();
  });

  it('warns when the deleted farm had a paid subscription', async () => {
    teamService.getFarmRestore.and.returnValue(
      Promise.resolve(preview({ subscriptionCanceled: true })),
    );
    await component.refresh();
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('.billing-warning')).not.toBeNull();
  });

  it('shows the server reason when the restore window has closed', async () => {
    teamService.getFarmRestore.and.returnValue(
      Promise.reject(new Error('This restore window has closed.')),
    );
    await component.refresh();
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('.error-state')).not.toBeNull();
    expect(harness.routeNativeElement?.textContent).toContain(
      'This restore window has closed.',
    );
  });
});
