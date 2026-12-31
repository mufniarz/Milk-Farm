/**
 * A person who loads feed, stored at `/farms/{farmId}/feeders/{feederId}`.
 *
 * Operator-created feeder names have no `accountUid` and are selected from the
 * Loading dropdown by owners, farm admins and consultants. A feeder-role login
 * is linked to its own record by `accountUid`; the record id is the account
 * uid and is provisioned on first use. The accuracy report still attributes
 * loads by feeder name, while `Feeding.createdBy` records the original creator
 * and `Feeding.confirmedBy` records the account that confirmed the draft.
 */
export interface Feeder {
  id?: string;
  farmId: string;
  name: string;
  active: boolean;
  /** Set only on the feeder name linked to a feeder-role login. */
  accountUid?: string;
  createdAt?: Date;
}
