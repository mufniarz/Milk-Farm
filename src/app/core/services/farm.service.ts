import { Injectable, inject } from '@angular/core';
import { Firestore, doc, getDoc, updateDoc } from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { FarmContextService } from './farm-context.service';

/** Farm-level read/settings helpers for the active farm. */
@Injectable({ providedIn: 'root' })
export class FarmService {
  private firestore = inject(Firestore);
  private functions = inject(Functions);
  private farmContext = inject(FarmContextService);

  async getMilkPricePerKg(): Promise<number | null> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) return null;
    const snapshot = await getDoc(doc(this.firestore, 'farms', farmId));
    if (!snapshot.exists()) return null;
    const value = snapshot.data()['milkPricePerKg'];
    return typeof value === 'number' ? value : null;
  }

  async getFarmName(): Promise<string | null> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) return null;
    const snapshot = await getDoc(doc(this.firestore, 'farms', farmId));
    if (!snapshot.exists()) return null;
    const value = snapshot.data()['name'];
    return typeof value === 'string' ? value : '';
  }

  async updateFarmName(value: string): Promise<string> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) throw new Error('No active farm');
    const name = value.trim();
    if (!name || name.length > 100) {
      throw new Error('Farm name must be between 1 and 100 characters');
    }
    await updateDoc(doc(this.firestore, 'farms', farmId), { name });
    this.farmContext.updateMembershipFarmName(farmId, name);
    return name;
  }

  async setMilkPricePerKg(value: number): Promise<void> {
    const farmId = this.farmContext.activeFarmId();
    if (!farmId) throw new Error('No active farm');
    const callable = httpsCallable<
      { farmId: string; milkPricePerKg: number },
      { ok: boolean; milkPricePerKg: number }
    >(this.functions, 'set_farm_milk_price');
    await callable({ farmId, milkPricePerKg: value });
  }
}
