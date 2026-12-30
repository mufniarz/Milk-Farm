import { Signal, computed, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { OwnershipTransferPreview } from '../../core/models/team.model';
import { AuthService } from '../../core/services/auth.service';
import { TeamService } from '../../core/services/team.service';
import { ConfirmOwnershipComponent } from './confirm-ownership.component';

const TOKEN = 'transfer-123456789012345678901';

function preview(
  overrides: Partial<OwnershipTransferPreview> = {},
): OwnershipTransferPreview {
  return {
    farmName: 'Old Farm',
    fromOwnerName: 'Current Owner',
    toName: 'New Owner',
    toEmail: 'newowner@example.test',
    expiresAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('ConfirmOwnershipComponent', () => {
  let harness: RouterTestingHarness;
  let component: ConfirmOwnershipComponent;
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
      'getOwnershipTransfer',
      'confirmOwnershipTransfer',
      'getTeam',
      'sendInvitation',
      'resendInvitation',
      'revokeInvitation',
      'acceptInvitation',
      'getInvitation',
      'updateMemberRole',
      'revokeMember',
      'initiateOwnershipTransfer',
      'resendOwnershipTransfer',
      'cancelOwnershipTransfer',
    ]);
    teamService.getOwnershipTransfer.and.returnValue(Promise.resolve(preview()));
    teamService.confirmOwnershipTransfer.and.returnValue(
      Promise.resolve({
        farmId: 'farm-1',
        farmName: 'Old Farm',
        previousOwnerUid: 'u-current',
        newOwnerUid: 'u-new',
        billingContactSynced: true,
        warning: null,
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
      imports: [ConfirmOwnershipComponent],
      providers: [
        provideRouter([
          { path: 'confirm-ownership', component: ConfirmOwnershipComponent },
        ]),
        provideNoopAnimations(),
        provideTranslateService({ lang: 'en' }),
        { provide: TeamService, useValue: teamService },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    harness = await RouterTestingHarness.create();
    component = (await harness.navigateByUrl(
      `/confirm-ownership?token=${TOKEN}`,
      ConfirmOwnershipComponent,
    )) as ConfirmOwnershipComponent;
    await harness.fixture.whenStable();
    harness.detectChanges();
  });

  it('shows the transfer summary and sends signed-out targets through login', () => {
    expect(teamService.getOwnershipTransfer).toHaveBeenCalledWith(TOKEN);
    const text = harness.routeNativeElement?.textContent ?? '';
    expect(text).toContain('Old Farm');
    expect(text).toContain('Current Owner');
    expect(text).toContain('newowner@example.test');
    expect(harness.routeNativeElement?.querySelector('.warning-box')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('.signin-box')).not.toBeNull();

    const signIn = harness.routeNativeElement?.querySelector(
      '.signin-box button',
    ) as HTMLButtonElement | null;
    signIn!.click();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: {
        returnUrl: `/confirm-ownership?token=${TOKEN}`,
      },
    });
  });

  it('confirms for the matching account and continues to the dashboard', async () => {
    auth.currentUser.set({ uid: 'u-new', email: 'newowner@example.test' });
    harness.detectChanges();

    const confirmButton = harness.routeNativeElement?.querySelector(
      'button.primary-action',
    ) as HTMLButtonElement | null;
    expect(confirmButton).not.toBeNull();
    confirmButton!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(teamService.confirmOwnershipTransfer).toHaveBeenCalledWith(TOKEN);
    expect(auth.refreshProfile).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard'], {
      replaceUrl: true,
    });
  });

  it('shows a wrong-account message and signs out to switch accounts', async () => {
    auth.currentUser.set({ uid: 'u-wrong', email: 'wrong@example.test' });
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

  it('shows the billing warning state instead of auto-navigating', async () => {
    auth.currentUser.set({ uid: 'u-new', email: 'newowner@example.test' });
    teamService.confirmOwnershipTransfer.and.returnValue(
      Promise.resolve({
        farmId: 'farm-1',
        farmName: 'Old Farm',
        previousOwnerUid: 'u-current',
        newOwnerUid: 'u-new',
        billingContactSynced: false,
        warning: 'billing sync failed',
      }),
    );
    harness.detectChanges();

    const confirmButton = harness.routeNativeElement?.querySelector(
      'button.primary-action',
    ) as HTMLButtonElement | null;
    confirmButton!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(router.navigate).not.toHaveBeenCalled();
    expect(harness.routeNativeElement?.querySelector('.billing-warning')).not.toBeNull();
    const continueButton = harness.routeNativeElement?.querySelector(
      'button.primary-action',
    ) as HTMLButtonElement | null;
    continueButton!.click();
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard'], {
      replaceUrl: true,
    });
  });

  it('shows an error state when the transfer is no longer available', async () => {
    teamService.getOwnershipTransfer.and.returnValue(
      Promise.reject(new Error('This ownership transfer has expired.')),
    );
    await component.refresh();
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('.error-state')).not.toBeNull();
    expect(harness.routeNativeElement?.textContent).toContain(
      'This ownership transfer has expired.',
    );
  });
});
