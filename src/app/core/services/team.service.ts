import { Injectable, inject } from '@angular/core';
import { Functions, httpsCallable } from '@angular/fire/functions';
import {
  AcceptInvitationInput,
  AcceptInvitationResult,
  InvitationPreview,
  OwnershipTransferConfirmResult,
  OwnershipTransferPreview,
  OwnershipTransferRequestResult,
  RevokeMemberResult,
  SendInvitationResult,
  TeamAssignableRole,
  TeamData,
  UpdateMemberRoleResult,
} from '../models/team.model';

export interface ResendInvitationResult {
  invitationId: string;
  email: string;
  role: TeamAssignableRole;
  expiresAt: number | null;
  emailSent: boolean;
  warning: string | null;
}

/** Server callables for invitations, the team roster and invitation acceptance. */
@Injectable({ providedIn: 'root' })
export class TeamService {
  private functions = inject(Functions);

  async getTeam(farmId: string): Promise<TeamData> {
    const callable = httpsCallable<{ farmId: string }, TeamData>(
      this.functions,
      'get_team',
    );
    return (await callable({ farmId })).data;
  }

  async sendInvitation(
    farmId: string,
    email: string,
    role: TeamAssignableRole,
  ): Promise<SendInvitationResult> {
    const callable = httpsCallable<
      { farmId: string; email: string; role: TeamAssignableRole },
      SendInvitationResult
    >(this.functions, 'send_invitation');
    return (await callable({ farmId, email, role })).data;
  }

  async resendInvitation(invitationId: string): Promise<ResendInvitationResult> {
    const callable = httpsCallable<
      { invitationId: string },
      ResendInvitationResult
    >(this.functions, 'resend_invitation');
    return (await callable({ invitationId })).data;
  }

  async revokeInvitation(invitationId: string): Promise<void> {
    const callable = httpsCallable<
      { invitationId: string },
      { ok: boolean }
    >(this.functions, 'revoke_invitation');
    await callable({ invitationId });
  }

  async updateMemberRole(
    farmId: string,
    memberUid: string,
    role: TeamAssignableRole,
  ): Promise<UpdateMemberRoleResult> {
    const callable = httpsCallable<
      { farmId: string; memberUid: string; role: TeamAssignableRole },
      UpdateMemberRoleResult
    >(this.functions, 'update_member_role');
    return (await callable({ farmId, memberUid, role })).data;
  }

  async revokeMember(
    farmId: string,
    memberUid: string,
  ): Promise<RevokeMemberResult> {
    const callable = httpsCallable<
      { farmId: string; memberUid: string },
      RevokeMemberResult
    >(this.functions, 'revoke_member');
    return (await callable({ farmId, memberUid })).data;
  }

  async getOwnershipTransfer(token: string): Promise<OwnershipTransferPreview> {
    const callable = httpsCallable<{ token: string }, OwnershipTransferPreview>(
      this.functions,
      'get_ownership_transfer',
    );
    return (await callable({ token })).data;
  }

  async initiateOwnershipTransfer(
    farmId: string,
    toUid: string,
  ): Promise<OwnershipTransferRequestResult> {
    const callable = httpsCallable<
      { farmId: string; toUid: string },
      OwnershipTransferRequestResult
    >(this.functions, 'initiate_ownership_transfer');
    return (await callable({ farmId, toUid })).data;
  }

  async resendOwnershipTransfer(
    transferId: string,
  ): Promise<OwnershipTransferRequestResult> {
    const callable = httpsCallable<
      { transferId: string },
      OwnershipTransferRequestResult
    >(this.functions, 'resend_ownership_transfer');
    return (await callable({ transferId })).data;
  }

  async cancelOwnershipTransfer(transferId: string): Promise<void> {
    const callable = httpsCallable<
      { transferId: string },
      { ok: boolean }
    >(this.functions, 'cancel_ownership_transfer');
    await callable({ transferId });
  }

  async confirmOwnershipTransfer(
    token: string,
  ): Promise<OwnershipTransferConfirmResult> {
    const callable = httpsCallable<
      { token: string },
      OwnershipTransferConfirmResult
    >(this.functions, 'confirm_ownership_transfer');
    return (await callable({ token })).data;
  }

  async getInvitation(token: string): Promise<InvitationPreview> {
    const callable = httpsCallable<{ token: string }, InvitationPreview>(
      this.functions,
      'get_invitation',
    );
    return (await callable({ token })).data;
  }

  async acceptInvitation(
    input: AcceptInvitationInput,
  ): Promise<AcceptInvitationResult> {
    const callable = httpsCallable<
      AcceptInvitationInput,
      AcceptInvitationResult
    >(this.functions, 'accept_invitation');
    return (await callable(input)).data;
  }
}

/** Read the server's message from a callable error, with a UI fallback. */
export function teamErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = String((error as { message?: unknown }).message ?? '').trim();
    if (message && !message.startsWith('Firebase: Error')) {
      return message;
    }
  }
  return fallback;
}
