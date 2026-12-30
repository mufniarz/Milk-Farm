import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { FarmContextService } from '../../core/services/farm-context.service';
import { TeamService } from '../../core/services/team.service';
import { TeamData } from '../../core/models/team.model';
import { FarmRole } from '../../core/models/user.model';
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
        canChangeRole: false,
        canRevoke: false,
        availableRoles: [],
      },
      {
        uid: 'u-consultant',
        displayName: 'Consultant Person',
        email: 'consultant@example.test',
        role: 'consultant',
        joinedAt: 1_700_100_000_000,
        canChangeRole: true,
        canRevoke: true,
        availableRoles: ['farmAdmin', 'consultant', 'feeder'],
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
    pendingOwnershipTransfer: null,
    ...overrides,
  };
}

describe('TeamSettingsComponent', () => {
  let fixture: ComponentFixture<TeamSettingsComponent>;
  let component: TeamSettingsComponent;
  let teamService: jasmine.SpyObj<TeamService>;
  let currentUser: WritableSignal<{ uid: string; email: string } | null>;
  let role: WritableSignal<FarmRole | null>;

  beforeEach(async () => {
    teamService = jasmine.createSpyObj<TeamService>('TeamService', [
      'getTeam',
      'sendInvitation',
      'resendInvitation',
      'revokeInvitation',
      'acceptInvitation',
      'getInvitation',
      'updateMemberRole',
      'revokeMember',
      'getOwnershipTransfer',
      'initiateOwnershipTransfer',
      'resendOwnershipTransfer',
      'cancelOwnershipTransfer',
      'confirmOwnershipTransfer',
    ]);
    teamService.getTeam.and.returnValue(Promise.resolve(teamData()));
    currentUser = signal({ uid: 'u-owner', email: 'owner@example.test' });
    role = signal<FarmRole | null>('owner');

    await TestBed.configureTestingModule({
      imports: [TeamSettingsComponent],
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        { provide: TeamService, useValue: teamService },
        {
          provide: FarmContextService,
          useValue: { activeFarmId: signal('farm-1'), activeRole: role },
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
    expect(fixture.nativeElement.querySelectorAll('.member-actions').length).toBe(1);
    expect(fixture.nativeElement.querySelector('.seat-chip')).not.toBeNull();
    expect(component.canSend()).toBeFalse();

    component.inviteEmail.set('new.person@example.test');
    fixture.detectChanges();
    expect(component.canSend()).toBeTrue();
  });

  it('documents what the selected invitation role can access', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      TEAM: {
        ROLE_ACCESS_TITLE: 'What this role can access',
        ROLE_ACCESS_CONSULTANT: 'Consultant access test',
        ROLE_ACCESS_FEEDER: 'Feeder access test',
      },
    });
    fixture.detectChanges();

    let note = fixture.nativeElement.querySelector('#team-invite-role-access');
    expect(note.textContent).toContain('What this role can access');
    expect(note.textContent).toContain('Consultant access test');

    component.inviteRole.set('feeder');
    fixture.detectChanges();
    note = fixture.nativeElement.querySelector('#team-invite-role-access');
    expect(note.textContent).toContain('Feeder access test');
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

  it('changes a member role after confirmation and reloads the roster', async () => {
    const confirmSpy = spyOn(window, 'confirm').and.returnValue(true);
    teamService.updateMemberRole.and.returnValue(
      Promise.resolve({
        uid: 'u-consultant',
        role: 'feeder',
        roleLabel: 'Feeder',
        email: 'consultant@example.test',
        unchanged: false,
      }),
    );
    const member = teamData().members[1];

    await component.changeRole(member, 'feeder');
    fixture.detectChanges();

    expect(confirmSpy).toHaveBeenCalled();
    expect(teamService.updateMemberRole).toHaveBeenCalledWith(
      'farm-1',
      'u-consultant',
      'feeder',
    );
    expect(component.notice()).toBeTruthy();
    expect(component.error()).toBe('');
    expect(component.actionMemberUid()).toBe('');
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
  });

  it('shows the target role access in the role-change confirmation', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      TEAM: {
        ROLE_OWNER: 'Owner',
        ROLE_FARM_ADMIN: 'Farm admin',
        ROLE_CONSULTANT: 'Consultant',
        ROLE_FEEDER: 'Feeder',
        ROLE_CHANGE_CONFIRM:
          "Change {{name}}'s role from {{from}} to {{to}}? Their access changes immediately.",
        ROLE_CHANGE_ACCESS_CONFIRM: '{{role}} access: {{access}}',
        ROLE_ACCESS_FEEDER: 'Feeder access test',
      },
    });
    fixture.detectChanges();
    const confirmSpy = spyOn(window, 'confirm').and.returnValue(true);
    teamService.updateMemberRole.and.returnValue(
      Promise.resolve({
        uid: 'u-consultant',
        role: 'feeder',
        roleLabel: 'Feeder',
        email: 'consultant@example.test',
        unchanged: false,
      }),
    );

    await component.changeRole(teamData().members[1], 'feeder');
    fixture.detectChanges();

    const prompt = confirmSpy.calls.mostRecent().args[0] as string;
    expect(prompt).toContain('Feeder access: Feeder access test');
  });

  it('removes a member only after confirmation and reports a cleared seat hold', async () => {
    const confirmSpy = spyOn(window, 'confirm').and.returnValue(false);
    const member = teamData().members[1];
    await component.revokeMember(member);
    expect(teamService.revokeMember).not.toHaveBeenCalled();

    confirmSpy.and.returnValue(true);
    teamService.revokeMember.and.returnValue(
      Promise.resolve({
        ok: true,
        uid: 'u-consultant',
        role: 'consultant',
        roleLabel: 'Consultant',
        email: 'consultant@example.test',
        seatLimitExceeded: false,
        grantsApplied: true,
      }),
    );
    await component.revokeMember(member);
    fixture.detectChanges();

    expect(teamService.revokeMember).toHaveBeenCalledWith('farm-1', 'u-consultant');
    expect(component.notice()).toBeTruthy();
    expect(component.error()).toBe('');
    expect(component.actionMemberUid()).toBe('');
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
  });

  it('shows the ownership form to the owner and initiates a transfer', async () => {
    const confirmSpy = spyOn(window, 'confirm').and.returnValue(true);
    teamService.initiateOwnershipTransfer.and.returnValue(
      Promise.resolve({
        transferId: 'transfer-1',
        toEmail: 'consultant@example.test',
        expiresAt: 1_700_900_000_000,
        emailSent: true,
        warning: null,
      }),
    );
    expect(fixture.nativeElement.querySelector('#team-transfer-target')).not.toBeNull();
    expect(component.transferTargets().length).toBe(1);
    component.transferToUid.set('u-consultant');
    fixture.detectChanges();

    await component.initiateOwnershipTransfer();
    fixture.detectChanges();

    expect(confirmSpy).toHaveBeenCalled();
    expect(teamService.initiateOwnershipTransfer).toHaveBeenCalledWith(
      'farm-1',
      'u-consultant',
    );
    expect(component.notice()).toBeTruthy();
    expect(component.error()).toBe('');
    expect(component.transferBusy()).toBeFalse();
    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
  });

  it('resends and cancels a pending ownership transfer', async () => {
    const pending = teamData({
      pendingOwnershipTransfer: {
        id: 'transfer-1',
        toUid: 'u-consultant',
        toEmail: 'consultant@example.test',
        toName: 'Consultant Person',
        createdAt: 1_700_200_000_000,
        expiresAt: 1_700_800_000_000,
      },
    });
    teamService.getTeam.and.returnValue(Promise.resolve(pending));
    component.team.set(pending);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.transfer-box')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#team-transfer-target')).toBeNull();

    teamService.resendOwnershipTransfer.and.returnValue(
      Promise.resolve({
        transferId: 'transfer-1',
        toEmail: 'consultant@example.test',
        expiresAt: 1_700_900_000_000,
        emailSent: true,
        warning: null,
      }),
    );
    await component.resendOwnershipTransfer();
    expect(teamService.resendOwnershipTransfer).toHaveBeenCalledWith('transfer-1');
    expect(component.notice()).toBeTruthy();

    spyOn(window, 'confirm').and.returnValue(true);
    teamService.cancelOwnershipTransfer.and.returnValue(Promise.resolve());
    await component.cancelOwnershipTransfer();
    fixture.detectChanges();
    expect(teamService.cancelOwnershipTransfer).toHaveBeenCalledWith('transfer-1');
    expect(component.notice()).toBeTruthy();
    expect(component.transferBusy()).toBeFalse();
  });

  it('reloads and hides owner-only controls when the member is demoted to farm admin', async () => {
    expect(fixture.nativeElement.querySelector('#team-transfer-target')).not.toBeNull();
    role.set('farmAdmin');
    teamService.getTeam.and.returnValue(
      Promise.resolve(teamData({ callerRole: 'farmAdmin' })),
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(teamService.getTeam).toHaveBeenCalledTimes(2);
    expect(component.team()?.callerRole).toBe('farmAdmin');
    expect(fixture.nativeElement.querySelector('#team-transfer-target')).toBeNull();
    expect(fixture.nativeElement.querySelector('.transfer-box')).toBeNull();
  });
});
