import { Injectable, inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  Firestore,
  addDoc,
  collection,
  collectionData,
  doc,
  getDoc,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from '@angular/fire/firestore';
import { Observable } from 'rxjs';
import { filter, switchMap } from 'rxjs/operators';
import { Feeder } from '../models/feeder.model';
import { FarmContextService } from './farm-context.service';

/**
 * Feeder names for the Loading sheet. Operator-created names can be selected
 * freely; a feeder-role login is linked to the record keyed by its account uid.
 */
@Injectable({ providedIn: 'root' })
export class FeederService {
  private firestore = inject(Firestore);
  private farmContext = inject(FarmContextService);

  private readonly farmId$ = toObservable(this.farmContext.activeFarmId).pipe(
    filter((id) => !!id),
  );

  getFeeders(): Observable<Feeder[]> {
    return this.farmId$.pipe(
      switchMap((farmId) => {
        const ref = collection(this.firestore, 'farms', farmId, 'feeders');
        return collectionData(query(ref, orderBy('name', 'asc')), {
          idField: 'id',
        }) as Observable<Feeder[]>;
      }),
    );
  }

  async createFeeder(name: string): Promise<string> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) throw new Error('No active farm');
    const ref = await addDoc(
      collection(this.firestore, 'farms', farmId, 'feeders'),
      { farmId, name: name.trim(), active: true, createdAt: new Date() },
    );
    return ref.id;
  }

  /**
   * Return the feeder name linked to a Feeder-role account, creating it from
   * the account's profile name on first Loading use. The document id is the
   * account uid, so a feeder cannot claim a different feeder name.
   *
   * The self-create Firestore rule allows only this exact record shape and id.
   * The feeding rules then require a feeder-role client to use a linked
   * `feederId` whose `accountUid` is its own auth uid.
   */
  async ensureAccountFeeder(
    accountUid: string,
    displayName: string,
  ): Promise<string> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) throw new Error('No active farm');
    const ref = doc(this.firestore, 'farms', farmId, 'feeders', accountUid);
    const snapshot = await getDoc(ref);
    if (snapshot.exists()) {
      const existing = snapshot.data() as Feeder;
      if (existing.accountUid === accountUid) return ref.id;
      throw new Error('This account cannot claim an existing feeder name.');
    }
    const name = (displayName || 'Feeder').trim().slice(0, 100) || 'Feeder';
    await setDoc(ref, {
      farmId,
      name,
      active: true,
      accountUid,
      createdAt: new Date(),
    });
    return ref.id;
  }

  async setActive(feederId: string, active: boolean): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) throw new Error('No active farm');
    await updateDoc(doc(this.firestore, 'farms', farmId, 'feeders', feederId), {
      active,
    });
  }
}
