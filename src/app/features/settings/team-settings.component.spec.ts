import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { FarmContextService } from '../../core/services/farm-context.service';
import { TeamService } from '../../core/services/team.service';
import { TeamData } from '../../core/models/team.model';
import { TeamSettingsComponent } from './team-settings.component';

function teamData(overrides: Partial<TeamData> = {}): TeamData {
  return {
    farmId: 'farm-1',
    farmName: 'Old Farm',
    plan: 'starter',
    planStatus: 'active',
    activeSeats: 2,
    seatLimit: 3,
    seatLimitExceeded: false,
    writeable: true,
    canInvite: true,
    inviteBlockedReason: null,
    invitableRoles: ['farmAdmin', 'consultant', 'feeder'],
    callerRole: 'owner',
    members: [
      {
        uid: 'u-owner',
        displayName: 'Owner Person',
        email: 'owner@example.test',
        role: 'owner',
        joinedAt: 1_700_000_000_000,
      },
      {
        uid: 'u-consultant',
        displayName: 'Consultant Person',
        email: 'consultant@example.test',
        role: 'consultant',
        joinedAt: 1_700_100_000_000,
      },
    ],
    invitations: [
      {
        id: 'inv-1',
        email: 'pending@example.test',
        role: 'feeder',
        createdAt: 1_700_200_000_000,
        expiresAt: 1_700_800_000_000,
        invitedByName: 'Owner Person',
        canManage: true,
      },
    ],
    ...overrides,
  };
}

describe('TeamSettingsComponent', () => {
  let fixture: ComponentFixture<TeamSettingsComponent>;
  let component: TeamSettingsComponent;
  let teamService: jasmine.SpyObj<TeamService>;
  let currentUser: WritableSignal<{ uid: string; email: string } | null>;

  beforeEach(async () => {
    teamService = jasmine.createSpyObj<TeamService>('TeamService', [
      'getTeam',
      'sendInvitation',
      'resendInvitation',
      'revokeInvitation',
      'acceptInvitation',
      'getInvitation',
    ]);
    teamService.getTeam.and.returnValue(Promise.resolve(teamData()));
    currentUser = signal({ uid: 'u-owner', email: 'owner@example.test' });

    await TestBed.configureTestingModule({
      imports: [TeamSettingsComponent],
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        { provide: TeamService, useValue: teamService },
        {
          provide: FarmContextService,
          useValue: { activeFarmId: signal('farm-1') },
        },
        {
          provide: AuthService,
          useValue: { currentUser },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TeamSettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('shows seat usage, active members and pending invitations', () => {
    expect(teamService.getTeam).toHaveBeenCalledWith('farm-1');
    expect(component.team()?.activeSeats).toBe(2);
    expect(component.team()?.seatLimit).toBe(3);
    expect(fixture.nativeElement.querySelectorAll('.member-row').length).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('.invite-row').length).toBe(1);
    expect(fixture.nativeElement.querySelector('.seat-chip')).not.toBeNull();
    expect(component.canSend()).toBeFalse();

    component.inviteEmail.set('new.person@example.test');
    fixture.detectChanges();
    expect(component.canSend()).toBeTrue();
  });

  it('sends an invitation through the callable and reloads the team', async () => {
    teamService.sendInvitation.and.returnValue(
      Promise.resolve({
        invitationId: 'inv-2',
        email: 'new.person@example.test',
        role: 'consultant',
        expiresAt: 1_700_900_000_000,
        emailSent: true,
        warning: null,
      }),
    );
    component.inviteEmail.set('new.person@example.test');
    component.inviteRole.set('consultant');

    await component.sendInvitation();
    fixture.detectChanges();

    expect(teamService.sendInvitation).toHaveBeenCalledWith(
      'farm-1',
      'new.person@example.test',
      'consultant',
    );
    expect(component.inviteEmail()).toBe('');
    expect(component.notice()).toBeTruthy();
    expect(component.error()).toBe('');
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
  });

  it('cancels a pending invitation only after confirmation', async () => {
    const confirmSpy = spyOn(window, 'confirm').and.returnValue(false);
    const invite = teamData().invitations[0];
    await component.cancelInvitation(invite);
    expect(teamService.revokeInvitation).not.toHaveBeenCalled();

    confirmSpy.and.returnValue(true);
    teamService.revokeInvitation.and.returnValue(Promise.resolve());
    await component.cancelInvitation(invite);
    fixture.detectChanges();

    expect(teamService.revokeInvitation).toHaveBeenCalledWith('inv-1');
    expect(component.notice()).toBeTruthy();
  });

  it('hides invite controls when seats are full', async () => {
    teamService.getTeam.and.returnValue(
      Promise.resolve(
        teamData({
          activeSeats: 3,
          seatLimit: 3,
          canInvite: false,
          inviteBlockedReason: 'seat_limit',
        }),
      ),
    );
    await component.refresh();
    fixture.detectChanges();

    expect(component.team()?.canInvite).toBeFalse();
    expect(fixture.nativeElement.querySelector('#team-invite-email')).toBeNull();
    expect(fixture.nativeElement.querySelector('.banner.warn')).not.toBeNull();
  });

  it('hides management actions for an invitation the admin cannot manage', () => {
    const invite = teamData().invitations[0];
    invite.canManage = false;
    component.team.set(teamData({ invitations: [invite] }));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.invite-actions')).toBeNull();
    expect(fixture.nativeElement.querySelector('.owner-only')).not.toBeNull();
  });
});
