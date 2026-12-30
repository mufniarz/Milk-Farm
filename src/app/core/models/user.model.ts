/**
 * User profile stored in Firestore: /users/{uid}
 */
export interface UserProfile {
  /** Firebase Auth UID */
  uid: string;
  /** Display name */
  displayName: string;
  /** Email address */
  email: string;
  /** Farm ID for multi-tenancy isolation */
  farmId: string;
  /** User's preferred language */
  language: 'it' | 'en';
  /** Account creation timestamp */
  createdAt: Date;
  /** Last login timestamp */
  lastLoginAt?: Date;
  /** Trial signup marker; prevents a second trial. */
  trialUsedAt?: Date;
  /** Explicit opt-in for post-trial email follow-ups. */
  marketingConsent?: boolean;
  /** Server timestamp of the latest marketing-consent change. */
  marketingConsentAt?: Date;
  /** Set when the user opts out of trial/onboarding/product emails. */
  trialEmailOptOutAt?: Date;
}

/** Roles a user can hold on a farm. */
export type FarmRole = 'owner' | 'farmAdmin' | 'consultant' | 'feeder';

/** Lifecycle of a farm membership. */
export type FarmMemberStatus = 'invited' | 'active' | 'revoked';

/**
 * A user's membership in one farm. Stored in Firestore:
 * `/farmMembers/{farmId}_{uid}`. The deterministic id keeps rule lookups to a
 * single document get and lets a consultant belong to several farms.
 */
export interface FarmMember {
  farmId: string;
  uid: string;
  role: FarmRole;
  status: FarmMemberStatus;
  invitedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** A membership together with the farm's display name, for the switcher. */
export interface FarmMembership extends FarmMember {
  farmName: string;
}

/**
 * Farm entity (could be a standalone collection or embedded in user profile).
 * For now, farmId is a simple string identifier.
 */
export interface Farm {
  /** Unique farm identifier */
  id: string;
  /** Farm display name */
  name: string;
  /** Owner UID */
  ownerUid: string;
  /** Creation timestamp */
  createdAt: Date;
  /** Optional farm-level default for the IOFC milk price (€/kg). */
  milkPricePerKg?: number;
  /** Farm display/pricing currency, set at creation and immutable. */
  currency?: 'USD' | 'EUR';
  /** Subscription / trial plan. */
  plan?: 'trial' | 'starter' | 'professional' | 'enterprise' | 'legacy';
  /** Trial, paid, grace or dormant lifecycle. */
  planStatus?: 'trial' | 'active' | 'past_due' | 'grace' | 'dormant';
  trialStartedAt?: Date;
  trialEndsAt?: Date;
  graceEndsAt?: Date;
  dormantSince?: Date;
  featureGrants?: Record<string, boolean>;
  sampleSeedVersion?: number;
  seatLimitExceeded?: boolean;
  /** Set once when the first recipe using the user's own feed is saved. */
  firstOwnRecipeSavedAt?: Date;
  /** Milestone key -> send timestamp, or "skipped" for catch-up-skipped milestones. */
  trialEmailSent?: Record<string, Date | 'skipped'>;
}
