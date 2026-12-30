import { FarmRole } from './user.model';

/** Roles that can be granted through an invitation or role change. */
export type TeamAssignableRole = 'farmAdmin' | 'consultant' | 'feeder';

export interface TeamMember {
  uid: string;
  displayName: string;
  email: string;
  role: FarmRole;
  joinedAt: number | null;
  canChangeRole: boolean;
  canRevoke: boolean;
  availableRoles: TeamAssignableRole[];
}

export interface TeamInvitation {
  id: string;
  email: string;
  role: TeamAssignableRole;
  createdAt: number | null;
  expiresAt: number | null;
  invitedByName: string;
  canManage: boolean;
}

export type TeamInviteBlockedReason = 'read_only' | 'seat_limit' | null;

export interface TeamData {
  farmId: string;
  farmName: string;
  plan: string | null;
  planStatus: string | null;
  activeSeats: number;
  seatLimit: number | null;
  seatLimitExceeded: boolean;
  writeable: boolean;
  canInvite: boolean;
  inviteBlockedReason: TeamInviteBlockedReason;
  invitableRoles: TeamAssignableRole[];
  callerRole: FarmRole;
  members: TeamMember[];
  invitations: TeamInvitation[];
  pendingOwnershipTransfer: OwnershipTransfer | null;
}

export interface OwnershipTransfer {
  id: string;
  toUid: string;
  toEmail: string;
  toName: string;
  createdAt: number | null;
  expiresAt: number | null;
}

export interface InvitationPreview {
  farmName: string;
  role: TeamAssignableRole;
  roleLabel: string;
  email: string;
  expiresAt: number | null;
  inviterName: string;
  acceptAvailable: boolean;
  blockedReason: TeamInviteBlockedReason;
}

export interface SendInvitationResult {
  invitationId: string;
  email: string;
  role: TeamAssignableRole;
  expiresAt: number | null;
  emailSent: boolean;
  warning: string | null;
}

export interface UpdateMemberRoleResult {
  uid: string;
  role: FarmRole;
  roleLabel: string;
  email: string;
  unchanged: boolean;
}

export interface RevokeMemberResult {
  ok: boolean;
  uid: string;
  role: FarmRole;
  roleLabel: string;
  email: string;
  seatLimitExceeded: boolean | null;
  grantsApplied: boolean;
}

export interface OwnershipTransferPreview {
  farmName: string;
  fromOwnerName: string;
  toName: string;
  toEmail: string;
  expiresAt: number | null;
}

export interface OwnershipTransferRequestResult {
  transferId: string;
  toEmail: string;
  expiresAt: number | null;
  emailSent: boolean;
  warning: string | null;
}

export interface OwnershipTransferConfirmResult {
  farmId: string;
  farmName: string;
  previousOwnerUid: string;
  newOwnerUid: string;
  billingContactSynced: boolean | null;
  warning: string | null;
}

export interface FarmDeletionRequestResult {
  farmId: string;
  farmName: string;
  scheduledDeletionAt: number | null;
  restorePath: string;
  subscriptionCanceled: boolean;
  notificationsSent: number;
  notificationsFailed: number;
  ownerEmailSent: boolean;
  profileCleanupFailed: number;
}

export interface FarmRestorePreview {
  farmName: string;
  ownerEmail: string;
  ownerName: string;
  scheduledDeletionAt: number | null;
  subscriptionCanceled: boolean;
}

export interface FarmRestoreResult {
  farmId: string;
  farmName: string;
  restoredMembers: number;
}

export interface AcceptInvitationInput {
  token: string;
  displayName?: string;
  language?: 'en' | 'it';
}

export interface AcceptInvitationResult {
  farmId: string;
  farmName: string;
  role: TeamAssignableRole;
  roleLabel: string;
  email: string;
}

const ROLE_KEYS: Record<FarmRole, string> = {
  owner: 'TEAM.ROLE_OWNER',
  farmAdmin: 'TEAM.ROLE_FARM_ADMIN',
  consultant: 'TEAM.ROLE_CONSULTANT',
  feeder: 'TEAM.ROLE_FEEDER',
};

/** Translation key for a farm role label. */
export function teamRoleKey(role: FarmRole): string {
  return ROLE_KEYS[role] ?? 'TEAM.ROLE_MEMBER';
}

const ROLE_ACCESS_KEYS: Record<FarmRole, string> = {
  owner: 'TEAM.ROLE_ACCESS_OWNER',
  farmAdmin: 'TEAM.ROLE_ACCESS_FARM_ADMIN',
  consultant: 'TEAM.ROLE_ACCESS_CONSULTANT',
  feeder: 'TEAM.ROLE_ACCESS_FEEDER',
};

/** Translation key for the access summary shown when a role is assigned. */
export function teamRoleAccessKey(role: FarmRole): string {
  return ROLE_ACCESS_KEYS[role] ?? 'TEAM.ROLE_MEMBER';
}
