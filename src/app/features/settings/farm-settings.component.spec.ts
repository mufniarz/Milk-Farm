import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { FarmContextService } from '../../core/services/farm-context.service';
import { FarmRole, UserProfile } from '../../core/models/user.model';
import { FarmService } from '../../core/services/farm.service';
import { TeamService } from '../../core/services/team.service';
import { FarmSettingsComponent } from './farm-settings.component';

describe('FarmSettingsComponent', () => {
  let fixture: ComponentFixture<FarmSettingsComponent>;
  let component: FarmSettingsComponent;
  let farmService: jasmine.SpyObj<FarmService>;
  let teamService: jasmine.SpyObj<TeamService>;
  let role: WritableSignal<FarmRole | null>;
  let activeFarmId: WritableSignal<string>;
  let profile: WritableSignal<UserProfile | null>;
  let authStub: {
    userProfile: WritableSignal<UserProfile | null>;
    currentUser: WritableSignal<{ uid: string; email: string } | null>;
    setEmailPreferences: jasmine.Spy;
  };

  beforeEach(async () => {
    role = signal<FarmRole | null>('owner');
    activeFarmId = signal('farm-1');
    farmService = jasmine.createSpyObj<FarmService>('FarmService', [
      'getFarmName',
      'getMilkPricePerKg',
      'updateFarmName',
      'setMilkPricePerKg',
    ]);
    farmService.getFarmName.and.returnValue(Promise.resolve('Old Farm'));
    farmService.getMilkPricePerKg.and.returnValue(Promise.resolve(0.52));
    farmService.updateFarmName.and.returnValue(Promise.resolve('New Farm'));
    farmService.setMilkPricePerKg.and.returnValue(Promise.resolve());
    profile = signal<UserProfile | null>({
      uid: 'owner',
      displayName: 'Trial User',
      email: 'owner@example.test',
      farmId: 'farm-1',
      language: 'en',
      createdAt: new Date(),
      marketingConsent: false,
    });
    teamService = jasmine.createSpyObj<TeamService>('TeamService', [
      'getTeam',
      'sendInvitation',
      'resendInvitation',
      'revokeInvitation',
      'acceptInvitation',
      'getInvitation',
      'requestFarmDeletion',
    ]);
    teamService.getTeam.and.returnValue(
      Promise.resolve({
        farmId: 'farm-1',
        farmName: 'Old Farm',
        plan: 'trial',
        planStatus: 'trial',
        activeSeats: 1,
        seatLimit: null,
        seatLimitExceeded: false,
        writeable: true,
        canInvite: true,
        inviteBlockedReason: null,
        invitableRoles: ['farmAdmin', 'consultant', 'feeder'],
        callerRole: 'owner',
        members: [],
        invitations: [],
        pendingOwnershipTransfer: null,
      }),
    );
    authStub = {
      userProfile: profile,
      currentUser: signal({ uid: 'owner', email: 'owner@example.test' }),
      setEmailPreferences: jasmine.createSpy('setEmailPreferences').and.returnValue(Promise.resolve()),
    };

    await TestBed.configureTestingModule({
      imports: [FarmSettingsComponent],
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        { provide: FarmService, useValue: farmService },
        { provide: TeamService, useValue: teamService },
        { provide: AuthService, useValue: authStub },
        {
          provide: FarmContextService,
          useValue: {
            activeFarmId,
            activeRole: role,
            activeFarmName: signal('Old Farm'),
            loading: signal(false),
            currencySymbol: signal('$'),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FarmSettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('loads the current name and saves a trimmed rename', async () => {
    expect(fixture.nativeElement.querySelector('#team-settings-card')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#farm-deletion-card')).not.toBeNull();
    expect(component.farmName()).toBe('Old Farm');
    expect(component.milkPrice()).toBe(0.52);
    expect(component.canSave()).toBeFalse();

    component.onNameChange('  New Farm  ');
    expect(component.canSave()).toBeTrue();
    await component.save();
    fixture.detectChanges();

    expect(farmService.updateFarmName).toHaveBeenCalledWith('New Farm');
    expect(component.farmName()).toBe('New Farm');
    expect(component.saved()).toBeTrue();
  });

  it('saves the IOFC milk price default', async () => {
    component.onMilkPriceChange(0.55);
    expect(component.canSaveMilkPrice()).toBeTrue();

    await component.saveMilkPrice();
    fixture.detectChanges();

    expect(farmService.setMilkPricePerKg).toHaveBeenCalledWith(0.55);
    expect(component.milkPriceSaved()).toBeTrue();
    expect(component.milkPrice()).toBe(0.55);
  });

  it('shows the name read-only for roles that cannot manage the farm', () => {
    role.set('consultant');
    fixture.detectChanges();

    expect(component.canEdit()).toBeFalse();
    expect(fixture.nativeElement.querySelector('#farm-name-input')).toBeNull();
    expect(fixture.nativeElement.querySelector('#farm-name-display').textContent).toContain('Old Farm');
    expect(fixture.nativeElement.querySelector('#farm-name-save')).toBeNull();
    expect(fixture.nativeElement.querySelector('#milk-price-input')).toBeNull();
    expect(fixture.nativeElement.querySelector('#milk-price-display').textContent).toContain('0.52');
    expect(fixture.nativeElement.querySelector('#milk-price-save')).toBeNull();
    expect(fixture.nativeElement.querySelector('#team-settings-card')).toBeNull();
    expect(fixture.nativeElement.querySelector('#farm-deletion-card')).toBeNull();
  });

  it('saves marketing consent from Settings', async () => {
    expect(component.marketingConsent()).toBeFalse();
    component.onMarketingConsentChange(true);
    expect(component.canSaveEmailPreferences()).toBeTrue();

    await component.saveEmailPreferences();
    fixture.detectChanges();

    expect(authStub.setEmailPreferences).toHaveBeenCalledWith(true);
    expect(component.emailPrefsSaved()).toBeTrue();
  });

  it('shows the global opt-out message instead of the marketing toggle', () => {
    profile.update((value) => (value ? { ...value, trialEmailOptOutAt: new Date() } : value));
    fixture.detectChanges();

    expect(component.emailOptedOut()).toBeTrue();
    expect(fixture.nativeElement.querySelector('#marketing-consent-input')).toBeNull();
    expect(fixture.nativeElement.querySelector('#email-preferences-save')).toBeNull();
  });

  it('shows a support path when the account has no active farm', async () => {
    activeFarmId.set('');
    role.set(null);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('#no-farm-card');
    expect(card).not.toBeNull();
    expect(card.querySelector('a.support-link')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#farm-deletion-card')).toBeNull();
  });
});
