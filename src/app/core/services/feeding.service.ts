import { Injectable, inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  Firestore,
  collection,
  collectionData,
  deleteDoc,
  doc,
  getDoc,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from '@angular/fire/firestore';
import { Observable } from 'rxjs';
import { filter, switchMap } from 'rxjs/operators';
import { Feeding, FeedingLine } from '../models/feeding.model';
import { FarmContextService } from './farm-context.service';
import { AuthService } from './auth.service';

export interface CreateFeedingInput {
  date: string;
  herdGroupId: string;
  recipeId: string;
  animalCount: number;
  feederId: string;
  lines: FeedingLine[];
  refusedKgAsFed: number;
  /** Optional; generated when absent. */
  idempotencyKey?: string;
}

/**
 * Feeding drafts and their confirmation.
 *
 * The client creates a draft and confirms it once. After confirmation the
 * document is immutable from the client; the `on_feeding_confirmed` trigger
 * posts the loaded kg to the inventory ledger and sets `inventoryPostedAt`.
 */
@Injectable({ providedIn: 'root' })
export class FeedingService {
  private firestore = inject(Firestore);
  private farmContext = inject(FarmContextService);
  private auth = inject(AuthService);

  private readonly farmId$ = toObservable(this.farmContext.activeFarmId).pipe(
    filter((id) => !!id),
  );

  getFeedings(herdGroupId?: string): Observable<Feeding[]> {
    return this.farmId$.pipe(
      switchMap((farmId) => {
        const ref = collection(this.firestore, 'farms', farmId, 'feedings');
        const q = herdGroupId
          ? query(
              ref,
              where('herdGroupId', '==', herdGroupId),
              orderBy('createdAt', 'desc'),
            )
          : query(ref, orderBy('createdAt', 'desc'));
        return collectionData(q, { idField: 'id' }) as Observable<Feeding[]>;
      }),
    );
  }

  /**
   * Create or update a draft with a client-generated id. The deterministic
   * id is what makes "save draft, then confirm" retry-safe: a failed
   * confirmation writes the same document again instead of creating a
   * duplicate draft. The first save sets the immutable creator (`createdBy`)
   * and `createdAt`; later saves only update the draft content and
   * `lastModifiedBy`, so an operator taking over a feeder's draft does not
   * erase who created it.
   */
  async saveDraft(
    feedingId: string,
    input: CreateFeedingInput,
  ): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) throw new Error('No active farm');
    const uid = this.auth.currentUser()?.uid ?? '';
    const ref = doc(this.firestore, 'farms', farmId, 'feedings', feedingId);
    const existing = await getDoc(ref);
    const now = new Date();
    if (existing.exists()) {
      await setDoc(
        ref,
        {
          ...input,
          farmId,
          status: 'draft',
          idempotencyKey: input.idempotencyKey ?? feedingId,
          updatedAt: now,
          lastModifiedBy: uid,
        },
        { merge: true },
      );
      return;
    }
    await setDoc(
      ref,
      {
        ...input,
        farmId,
        status: 'draft',
        idempotencyKey: input.idempotencyKey ?? feedingId,
        createdBy: uid,
        createdAt: now,
        updatedAt: now,
        lastModifiedBy: uid,
        confirmedBy: null,
        inventoryPostedAt: null,
      },
    );
  }

  async createDraft(input: CreateFeedingInput): Promise<string> {
    const feedingId = crypto.randomUUID();
    await this.saveDraft(feedingId, input);
    return feedingId;
  }

  /** Confirm a draft; the trigger posts inventory from this transition. */
  async confirm(feedingId: string): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) throw new Error('No active farm');
    const uid = this.auth.currentUser()?.uid ?? '';
    const now = new Date();
    await updateDoc(
      doc(this.firestore, 'farms', farmId, 'feedings', feedingId),
      {
        status: 'confirmed',
        confirmedAt: now,
        updatedAt: now,
        confirmedBy: uid,
        lastModifiedBy: uid,
      },
    );
  }

  /**
   * Fresh state for race handling when a save or confirm is rejected. The
   * realtime feedings list can lag behind the server write that won the race.
   */
  async getDraftState(
    feedingId: string,
  ): Promise<'draft' | 'confirmed' | 'missing'> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) throw new Error('No active farm');
    const snapshot = await getDoc(
      doc(this.firestore, 'farms', farmId, 'feedings', feedingId),
    );
    if (!snapshot.exists()) return 'missing';
    return (snapshot.data() as Feeding).status === 'confirmed'
      ? 'confirmed'
      : 'draft';
  }

  async deleteDraft(feedingId: string): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) throw new Error('No active farm');
    await deleteDoc(
      doc(this.firestore, 'farms', farmId, 'feedings', feedingId),
    );
  }
}
