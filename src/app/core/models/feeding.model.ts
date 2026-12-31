/**
 * A feeding event: the ration that was actually loaded for one herd group.
 *
 * Stored at `/farms/{farmId}/feedings/{feedingId}`. `lineId` is a per-line
 * UUID, not the feed id: the same feed can appear twice in one load (for
 * example two silage batches), and the inventory trigger must post each line
 * exactly once.
 */
export interface FeedingLine {
  lineId: string;
  feedId: string;
  feedName: string;
  /** Recipe quantity x head count, in kg as fed. */
  calledKgAsFed: number;
  /** What the feeder actually loaded, in kg as fed. */
  loadedKgAsFed: number;
  costPerKgAsFed: number;
}

export type FeedingStatus = 'draft' | 'confirmed';

export interface Feeding {
  id?: string;
  farmId: string;
  /** YYYY-MM-DD. */
  date: string;
  herdGroupId: string;
  recipeId: string;
  /** Snapshot of the group head count at load time. */
  animalCount: number;
  feederId: string;
  status: FeedingStatus;
  lines: FeedingLine[];
  /** Refusals/weighback, in kg as fed; affects intake, not inventory. */
  refusedKgAsFed: number;
  idempotencyKey: string;
  /** Set when this feeding corrects an earlier one; both are counted. */
  correctsFeedingId?: string | null;
  /** Set by the inventory trigger; a client must never write it. */
  inventoryPostedAt?: Date | null;
  /** Set when a dead failure was abandoned and its consumption written off. */
  writeOffAt?: Date | null;
  inventoryPostedLines?: number;
  /** Unique feed ids for the skipped lines; the retroactive query uses this. */
  inventorySkippedFeedIds?: string[];
  /** Lines whose feed had no inventory item; the trigger could not post them. */
  inventorySkippedLines?: {
    lineId: string;
    feedId: string;
    feedName: string;
  }[];
  /** Feeds whose load exceeded on-hand; the ledger keeps the negative value. */
  inventoryOverdrawn?: {
    feedId: string;
    feedName: string;
    onHandKgAsFed: number;
    consumptionKgAsFed: number;
    resultingKgAsFed: number;
  }[];
  /** Original creator account; set on the first save and never overwritten. */
  createdBy?: string;
  createdAt?: Date;
  /** Timestamp of the most recent draft save or confirmation. */
  updatedAt?: Date;
  /** Account that clicked Confirm; set once at confirmation. */
  confirmedBy?: string | null;
  /** Most recent account to save or confirm the feeding. */
  lastModifiedBy?: string;
  confirmedAt?: Date | null;
}
