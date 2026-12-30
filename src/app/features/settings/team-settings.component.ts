import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { FarmContextService } from '../../core/services/farm-context.service';
import { TeamService, teamErrorMessage } from '../../core/services/team.service';
import {
  TeamAssignableRole,
  TeamData,
  TeamInvitation,
  teamRoleKey,
} from '../../core/models/team.model';

/**
 * Team section in Settings. Only mounted for an active owner/farm admin; every
 * action is also authorized by the team callables, so this UI is not the gate.
 */
@Component({
  selector: 'mf-team-settings',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    DatePipe,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
  ],
  template: `
    <mat-card
      appearance="outlined"
      class="settings-card team-card"
      id="team-settings-card"
    >
      <mat-card-content>
        <div class="team-header">
          <div>
            <h2>{{ 'TEAM.TITLE' | translate }}</h2>
            <p class="help">{{ 'TEAM.SUBTITLE' | translate }}</p>
          </div>
          @if (team(); as t) {
            <span class="seat-chip" [class.warn]="t.seatLimitExceeded">
              @if (t.seatLimit === null) {
                @if (t.activeSeats === 1) {
                  {{ 'TEAM.SEAT_USED_UNLIMITED' | translate }}
                } @else {
                  {{ 'TEAM.SEATS_UNLIMITED' | translate: { active: t.activeSeats } }}
                }
              } @else {
                {{ 'TEAM.SEATS_USED' | translate: { active: t.activeSeats, limit: t.seatLimit } }}
              }
            </span>
          }
        </div>

        @if (loading()) {
          <p class="loading">{{ 'COMMON.LOADING' | translate }}</p>
        } @else if (loadError()) {
          <p class="error" role="alert">{{ 'TEAM.LOAD_FAILED' | translate }}</p>
          <button mat-stroked-button type="button" (click)="refresh()">
            {{ 'TEAM.RETRY' | translate }}
          </button>
        } @else {
          @if (team(); as t) {
          <div class="team-toolbar">
            <button mat-button type="button" (click)="refresh()" [disabled]="loading()">
              {{ 'TEAM.REFRESH' | translate }}
            </button>
          </div>

          @if (t.seatLimitExceeded) {
            <p class="banner warn" role="status">
              {{ 'TEAM.SEATS_OVER' | translate: { active: t.activeSeats, limit: t.seatLimit } }}
            </p>
          }
          @if (notice()) {
            <p class="success" role="status" aria-live="polite">{{ notice() }}</p>
          }
          @if (error()) {
            <p class="error" role="alert">{{ error() }}</p>
          }

          @if (!t.canInvite) {
            <div class="banner" [class.warn]="t.inviteBlockedReason === 'seat_limit'" role="status">
              <p>
                {{ (t.inviteBlockedReason === 'seat_limit' ? 'TEAM.SEAT_LIMIT' : 'TEAM.READ_ONLY') | translate }}
              </p>
              <a routerLink="/pricing">{{ 'TEAM.VIEW_PLANS' | translate }}</a>
            </div>
          } @else {
            <h3 class="section-title">{{ 'TEAM.INVITE_TITLE' | translate }}</h3>
            <p class="help">{{ 'TEAM.INVITE_HELP' | translate }}</p>
            <form class="invite-form" (ngSubmit)="sendInvitation()" novalidate>
              <mat-form-field appearance="outline" class="invite-email">
                <mat-label>{{ 'TEAM.INVITE_EMAIL_LABEL' | translate }}</mat-label>
                <input
                  matInput
                  type="email"
                  id="team-invite-email"
                  name="inviteEmail"
                  autocomplete="off"
                  maxlength="254"
                  [ngModel]="inviteEmail()"
                  (ngModelChange)="inviteEmail.set($event)"
                />
              </mat-form-field>
              <mat-form-field appearance="outline" class="invite-role">
                <mat-label>{{ 'TEAM.INVITE_ROLE_LABEL' | translate }}</mat-label>
                <mat-select
                  id="team-invite-role"
                  name="inviteRole"
                  [ngModel]="inviteRole()"
                  (ngModelChange)="inviteRole.set($event)"
                >
                  @for (role of t.invitableRoles; track role) {
                    <mat-option [value]="role">{{ roleKey(role) | translate }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>
              <button
                mat-flat-button
                color="primary"
                type="submit"
                id="team-invite-send"
                [disabled]="!canSend()"
              >
                {{ (sending() ? 'TEAM.INVITE_SENDING' : 'TEAM.INVITE_SEND') | translate }}
              </button>
            </form>
          }

          <h3 class="section-title">{{ 'TEAM.MEMBERS_TITLE' | translate }}</h3>
          <div class="team-list">
            @for (member of t.members; track member.uid) {
              <div class="member-row">
                <div class="member-main">
                  <div class="member-name">
                    {{ member.displayName || member.email }}
                    @if (isCurrentUser(member.uid)) {
                      <span class="you">{{ 'TEAM.YOU' | translate }}</span>
                    }
                  </div>
                  <div class="member-email">{{ member.email }}</div>
                </div>
                <div class="member-meta">
                  <span class="role-badge">{{ roleKey(member.role) | translate }}</span>
                  @if (member.joinedAt) {
                    <span class="joined">
                      {{ 'TEAM.JOINED_ON' | translate: { date: (member.joinedAt | date: 'mediumDate') } }}
                    </span>
                  }
                </div>
              </div>
            }
          </div>

          <h3 class="section-title">{{ 'TEAM.INVITATIONS_TITLE' | translate }}</h3>
          @if (t.invitations.length === 0) {
            <p class="empty">{{ 'TEAM.NO_PENDING' | translate }}</p>
          }
          @for (invite of t.invitations; track invite.id) {
            <div class="invite-row">
              <div class="invite-main">
                <div class="member-name">{{ invite.email }}</div>
                <div class="invite-meta">
                  <span class="role-badge">{{ roleKey(invite.role) | translate }}</span>
                  @if (invite.expiresAt) {
                    <span>
                      {{ 'TEAM.EXPIRES_ON' | translate: { date: (invite.expiresAt | date: 'mediumDate') } }}
                    </span>
                  }
                  @if (invite.invitedByName) {
                    <span>{{ 'TEAM.INVITED_BY' | translate: { name: invite.invitedByName } }}</span>
                  }
                </div>
              </div>
              @if (invite.canManage) {
                <div class="invite-actions">
                  <button
                    mat-stroked-button
                    type="button"
                    (click)="resendInvitation(invite)"
                    [disabled]="actionInvitationId() === invite.id"
                  >
                    {{ 'TEAM.RESEND' | translate }}
                  </button>
                  <button
                    mat-button
                    color="warn"
                    type="button"
                    (click)="cancelInvitation(invite)"
                    [disabled]="actionInvitationId() === invite.id"
                  >
                    {{ 'TEAM.CANCEL' | translate }}
                  </button>
                </div>
              } @else {
                <span class="owner-only">{{ 'TEAM.OWNER_ONLY_MANAGE' | translate }}</span>
              }
            </div>
          }
          }
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; }
    .team-card { border-radius: 16px !important; margin-top: 16px; }
    .team-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
    .team-header h2 { margin: 0; color: #1a1a2e; font-size: 18px; }
    .help { margin: 6px 0 18px; color: rgba(0,0,0,0.6); font-size: 14px; line-height: 1.45; }
    .team-header .help { margin-bottom: 12px; }
    .seat-chip { display: inline-flex; align-items: center; padding: 6px 12px; border-radius: 999px; background: #e8f5ee; color: #1f5f45; font-size: 13px; font-weight: 600; white-space: nowrap; }
    .seat-chip.warn { background: #fdecea; color: #b3261e; }
    .team-toolbar { display: flex; justify-content: flex-end; margin-top: -4px; }
    .team-toolbar button { min-width: 0; padding: 0 6px; font-size: 12px; line-height: 28px; }
    .loading { margin: 8px 0 0; color: rgba(0,0,0,0.6); font-size: 14px; }
    .empty { margin: 4px 0 12px; color: rgba(0,0,0,0.55); font-size: 13px; }
    .section-title { margin: 22px 0 8px; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: #6b7a90; }
    .invite-form { display: flex; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .invite-email { flex: 1 1 240px; min-width: 200px; }
    .invite-role { flex: 0 1 190px; min-width: 150px; }
    .invite-form > button { margin-top: 4px; }
    .team-list { margin-bottom: 2px; }
    .member-row, .invite-row { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 12px 0; border-top: 1px solid #edf0f4; }
    .member-main, .invite-main { min-width: 0; }
    .member-name { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 14px; font-weight: 600; color: #1a1a2e; overflow-wrap: anywhere; }
    .member-email { margin-top: 2px; font-size: 12px; color: rgba(0,0,0,0.55); overflow-wrap: anywhere; }
    .you { padding: 1px 7px; border-radius: 999px; background: #e8f5ee; color: #1f5f45; font-size: 11px; font-weight: 600; }
    .member-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; text-align: right; flex: 0 0 auto; }
    .role-badge { display: inline-flex; padding: 2px 9px; border-radius: 999px; background: #eef3f8; color: #29435c; font-size: 12px; font-weight: 600; white-space: nowrap; }
    .joined { font-size: 12px; color: rgba(0,0,0,0.5); white-space: nowrap; }
    .invite-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 4px; color: rgba(0,0,0,0.55); font-size: 12px; }
    .invite-actions { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
    .invite-actions button { min-width: 0; padding: 0 10px; font-size: 13px; line-height: 32px; }
    .owner-only { max-width: 170px; font-size: 12px; color: rgba(0,0,0,0.5); text-align: right; }
    .banner { margin: 0 0 16px; padding: 10px 14px; border-radius: 10px; background: #f5f8fb; color: #29435c; font-size: 14px; line-height: 1.45; }
    .banner p { margin: 0 0 4px; }
    .banner a { color: #1f5f45; font-weight: 600; }
    .banner.warn { background: #fff8e1; color: #7a5a00; }
    .banner.warn a { color: #7a5a00; }
    .error { margin: 8px 0; color: #c62828; font-size: 14px; line-height: 1.4; }
    .success { margin: 8px 0; color: #2e7d32; font-size: 14px; line-height: 1.4; }
    @media (max-width: 560px) {
      .member-row, .invite-row { align-items: flex-start; flex-direction: column; gap: 6px; }
      .member-meta { align-items: flex-start; text-align: left; }
      .invite-actions { margin-top: 4px; }
      .owner-only { max-width: none; text-align: left; }
    }
  `,
})
export class TeamSettingsComponent {
  readonly auth = inject(AuthService);
  readonly farmContext = inject(FarmContextService);
  private teamService = inject(TeamService);
  private translate = inject(TranslateService);

  readonly team = signal<TeamData | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly inviteEmail = signal('');
  readonly inviteRole = signal<TeamAssignableRole>('consultant');
  readonly sending = signal(false);
  readonly actionInvitationId = signal('');
  readonly notice = signal('');
  readonly error = signal('');
  readonly roleKey = teamRoleKey;

  readonly canSend = computed(() => {
    const team = this.team();
    const email = this.inviteEmail().trim();
    return (
      !!team &&
      team.canInvite &&
      !this.sending() &&
      team.invitableRoles.includes(this.inviteRole()) &&
      /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
    );
  });

  private loadedFarmId = '';

  constructor() {
    effect(() => {
      const farmId = this.farmContext.activeFarmId();
      if (!farmId) {
        this.loadedFarmId = '';
        this.team.set(null);
        this.loading.set(false);
        return;
      }
      if (farmId === this.loadedFarmId) return;
      this.loadedFarmId = farmId;
      this.team.set(null);
      this.notice.set('');
      this.error.set('');
      void this.load(farmId);
    });
  }

  isCurrentUser(uid: string): boolean {
    return this.auth.currentUser()?.uid === uid;
  }

  private async load(farmId: string): Promise<void> {
    this.loading.set(true);
    this.loadError.set(false);
    try {
      const data = await this.teamService.getTeam(farmId);
      if (this.loadedFarmId !== farmId) return;
      this.team.set(data);
      if (!data.invitableRoles.includes(this.inviteRole())) {
        this.inviteRole.set(data.invitableRoles[0] ?? 'consultant');
      }
    } catch {
      if (this.loadedFarmId === farmId) {
        this.team.set(null);
        this.loadError.set(true);
      }
    } finally {
      if (this.loadedFarmId === farmId) this.loading.set(false);
    }
  }

  async refresh(): Promise<void> {
    this.notice.set('');
    this.error.set('');
    if (this.loadedFarmId) await this.load(this.loadedFarmId);
  }

  async sendInvitation(): Promise<void> {
    const team = this.team();
    if (!team || !this.canSend()) return;
    const email = this.inviteEmail().trim();
    this.sending.set(true);
    this.notice.set('');
    this.error.set('');
    try {
      const result = await this.teamService.sendInvitation(
        team.farmId,
        email,
        this.inviteRole(),
      );
      this.notice.set(
        result.emailSent
          ? this.translate.instant('TEAM.INVITE_SENT', { email: result.email })
          : this.translate.instant('TEAM.INVITE_CREATED_EMAIL_FAILED', {
              email: result.email,
            }),
      );
      this.inviteEmail.set('');
      await this.load(team.farmId);
    } catch (error) {
      this.error.set(
        teamErrorMessage(error, this.translate.instant('TEAM.INVITE_FAILED')),
      );
    } finally {
      this.sending.set(false);
    }
  }

  async resendInvitation(invite: TeamInvitation): Promise<void> {
    const team = this.team();
    if (!team || this.actionInvitationId()) return;
    this.actionInvitationId.set(invite.id);
    this.notice.set('');
    this.error.set('');
    try {
      const result = await this.teamService.resendInvitation(invite.id);
      this.notice.set(
        result.emailSent
          ? this.translate.instant('TEAM.RESEND_SENT', { email: invite.email })
          : this.translate.instant('TEAM.RESEND_EMAIL_FAILED', {
              email: invite.email,
            }),
      );
      await this.load(team.farmId);
    } catch (error) {
      this.error.set(
        teamErrorMessage(error, this.translate.instant('TEAM.RESEND_FAILED')),
      );
    } finally {
      this.actionInvitationId.set('');
    }
  }

  async cancelInvitation(invite: TeamInvitation): Promise<void> {
    const team = this.team();
    if (!team || this.actionInvitationId()) return;
    const confirmed = window.confirm(
      this.translate.instant('TEAM.CANCEL_CONFIRM', { email: invite.email }),
    );
    if (!confirmed) return;
    this.actionInvitationId.set(invite.id);
    this.notice.set('');
    this.error.set('');
    try {
      await this.teamService.revokeInvitation(invite.id);
      this.notice.set(
        this.translate.instant('TEAM.CANCELED', { email: invite.email }),
      );
      await this.load(team.farmId);
    } catch (error) {
      this.error.set(
        teamErrorMessage(error, this.translate.instant('TEAM.CANCEL_FAILED')),
      );
    } finally {
      this.actionInvitationId.set('');
    }
  }
}
