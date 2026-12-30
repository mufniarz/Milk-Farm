import { FarmRole } from './user.model';

/** Roles that can be granted through an invitation or role change. */
export type TeamAssignableRole = 'farmAdmin' | 'consultant' | 'feeder';

export interface TeamMember {
  uid: string;
  displayName: string;
  email: string;
  role: FarmRole;
  joinedAt: number | null;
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
