import { Signal, computed, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { InvitationPreview } from '../../core/models/team.model';
import { AuthService } from '../../core/services/auth.service';
import { LanguageService } from '../../core/services/language.service';
import { TeamService } from '../../core/services/team.service';
import { AcceptInviteComponent } from './accept-invite.component';

const TOKEN = 'token-123456789012345678901';

function preview(overrides: Partial<InvitationPreview> = {}): InvitationPreview {
  return {
    farmName: 'Old Farm',
    role: 'consultant',
    roleLabel: 'Consultant',
    email: 'invitee@example.test',
    expiresAt: 1_700_000_000_000,
    inviterName: 'Owner Person',
    acceptAvailable: true,
    blockedReason: null,
    ...overrides,
  };
}

describe('AcceptInviteComponent', () => {
  let harness: RouterTestingHarness;
  let component: AcceptInviteComponent;
  let teamService: jasmine.SpyObj<TeamService>;
  let auth: {
    currentUser: WritableSignal<{ uid: string; email: string } | null>;
    isAuthenticated: Signal<boolean>;
    signInForInvitationWithEmail: jasmine.Spy;
    signInForInvitationWithGoogle: jasmine.Spy;
    createAccountForInvitation: jasmine.Spy;
    signOutForInvitation: jasmine.Spy;
    refreshProfile: jasmine.Spy;
  };
  let router: Router;

  beforeEach(async () => {
    teamService = jasmine.createSpyObj<TeamService>('TeamService', [
      'getInvitation',
      'acceptInvitation',
      'getTeam',
      'sendInvitation',
      'resendInvitation',
      'revokeInvitation',
    ]);
    teamService.getInvitation.and.returnValue(Promise.resolve(preview()));
    teamService.acceptInvitation.and.returnValue(
      Promise.resolve({
        farmId: 'farm-1',
        farmName: 'Old Farm',
        role: 'consultant',
        roleLabel: 'Consultant',
        email: 'invitee@example.test',
      }),
    );

    const currentUser = signal<{ uid: string; email: string } | null>(null);
    const isAuthenticated = computed(() => currentUser() !== null);
    auth = {
      currentUser,
      isAuthenticated,
      signInForInvitationWithEmail: jasmine
        .createSpy('signInForInvitationWithEmail')
        .and.resolveTo('invitee@example.test'),
      signInForInvitationWithGoogle: jasmine
        .createSpy('signInForInvitationWithGoogle')
        .and.resolveTo('invitee@example.test'),
      createAccountForInvitation: jasmine
        .createSpy('createAccountForInvitation')
        .and.callFake(async () => {
          currentUser.set({ uid: 'u-new', email: 'invitee@example.test' });
          return 'invitee@example.test';
        }),
      signOutForInvitation: jasmine
        .createSpy('signOutForInvitation')
        .and.callFake(async () => {
          currentUser.set(null);
        }),
      refreshProfile: jasmine.createSpy('refreshProfile').and.resolveTo(),
    };

    await TestBed.configureTestingModule({
      imports: [AcceptInviteComponent],
      providers: [
        provideRouter([
          { path: 'accept-invite', component: AcceptInviteComponent },
        ]),
        provideNoopAnimations(),
        provideTranslateService({ lang: 'en' }),
        { provide: TeamService, useValue: teamService },
        { provide: AuthService, useValue: auth },
        { provide: LanguageService, useValue: { current: signal('en') } },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    harness = await RouterTestingHarness.create();
    component = (await harness.navigateByUrl(
      `/accept-invite?token=${TOKEN}`,
      AcceptInviteComponent,
    )) as AcceptInviteComponent;
    await harness.fixture.whenStable();
    harness.detectChanges();
  });

  it('shows the invitation and offers both existing and new account paths', () => {
    expect(teamService.getInvitation).toHaveBeenCalledWith(TOKEN);
    expect(component.invitation()?.farmName).toBe('Old Farm');
    const text = harness.routeNativeElement?.textContent ?? '';
    expect(text).toContain('Old Farm');
    expect(text).toContain('invitee@example.test');
    expect(harness.routeNativeElement?.querySelector('.mode-switch')).not.toBeNull();
  });

  it('accepts for a signed-in matching account and switches to the new farm', async () => {
    auth.currentUser.set({ uid: 'u-1', email: 'invitee@example.test' });
    harness.detectChanges();

    const acceptButton = harness.routeNativeElement?.querySelector(
      'button.primary-action',
    ) as HTMLButtonElement | null;
    expect(acceptButton).not.toBeNull();
    acceptButton!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(teamService.acceptInvitation).toHaveBeenCalledWith({
      token: TOKEN,
      language: 'en',
    });
    expect(auth.refreshProfile).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard'], {
      replaceUrl: true,
    });
  });

  it('shows a mismatch and can sign out to use the invited account', async () => {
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
    expect(harness.routeNativeElement?.querySelector('.mode-switch')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('.mismatch')).toBeNull();
  });

  it('creates an invitation-only account and accepts without starting a trial', async () => {
    component.displayName = 'New Person';
    component.newPassword = 'secret1';
    component.confirmPassword = 'secret1';

    await component.createAccount();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(auth.createAccountForInvitation).toHaveBeenCalledWith(
      'invitee@example.test',
      'secret1',
      'New Person',
    );
    expect(teamService.acceptInvitation).toHaveBeenCalledWith({
      token: TOKEN,
      displayName: 'New Person',
      language: 'en',
    });
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard'], {
      replaceUrl: true,
    });
  });

  it('rejects mismatched passwords before creating an Auth account', async () => {
    component.displayName = 'New Person';
    component.newPassword = 'secret1';
    component.confirmPassword = 'different';

    await component.createAccount();
    harness.detectChanges();

    expect(auth.createAccountForInvitation).not.toHaveBeenCalled();
    expect(teamService.acceptInvitation).not.toHaveBeenCalled();
    expect(component.error()).toBeTruthy();
  });

  it('shows a blocked state and hides auth forms when seats are full', async () => {
    teamService.getInvitation.and.returnValue(
      Promise.resolve(
        preview({ acceptAvailable: false, blockedReason: 'seat_limit' }),
      ),
    );
    await component.refresh();
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('.blocked')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('.mode-switch')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('button.primary-action')).toBeNull();
  });
});
