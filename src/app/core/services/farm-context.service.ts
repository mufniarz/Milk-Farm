import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import {
  Firestore,
  collection,
  doc,
  docData,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
} from '@angular/fire/firestore';
import { AuthService } from './auth.service';
import {
  FarmMember,
  FarmMembership,
  FarmRole,
} from '../models/user.model';

/**
 * Resolves the farms the signed-in user can access and which one is active.
 *
 * `users/{uid}.farmId` remains a compatibility fallback while the
 * `farmMembers` backfill rolls out, but the membership collection is the
 * authorization source: a consultant can hold memberships in several farms.
 */
@Injectable({ providedIn: 'root' })
export class FarmContextService {
  private auth = inject(AuthService);
  private firestore = inject(Firestore);

  private _memberships = signal<FarmMembership[]>([]);
  private _activeFarmId = signal<string>('');
  private _loading = signal(true);
  private _featureGrants = signal<Record<string, boolean>>({});
  private _currency = signal<'USD' | 'EUR'>('EUR');
  private _grantsLoaded = signal(false);
  private _farmRevision = signal(0);
  private farmSub?: Subscription;
  private membershipUnsubscribe?: () => void;
  private membershipListenerUid = '';

  private loadedForUid = '';
  private loadedProfileKey = '';

  readonly memberships = this._memberships.asReadonly();
  readonly activeFarmId = this._activeFarmId.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly featureGrants = this._featureGrants.asReadonly();
  /** Active farm currency, defaulting to EUR for legacy farms without the field. */
  readonly currency = computed(() => this._currency());
  /** Display symbol for the active farm currency ($ for USD, € otherwise). */
  readonly currencySymbol = computed(() => (this._currency() === 'USD' ? '$' : '\u20AC'));
  readonly grantsLoaded = this._grantsLoaded.asReadonly();
  /** Increments on every farm-document emission; billing uses it to refetch live state. */
  readonly farmRevision = this._farmRevision.asReadonly();

  readonly activeRole = computed<FarmRole | null>(() => {
    const active = this._activeFarmId();
    return this._memberships().find((m) => m.farmId === active)?.role ?? null;
  });

  /** Can the active user write farm data (recipes, feeds, inventory, ...)? */
  readonly canWrite = computed(() => {
    const role = this.activeRole();
    return role === 'owner' || role === 'farmAdmin' || role === 'consultant';
  });

  /** Display name of the active farm, refreshed when a rename is saved. */
  readonly activeFarmName = computed(() => {
    const active = this._activeFarmId();
    return this._memberships().find((m) => m.farmId === active)?.farmName ?? '';
  });

  /** Reflect a successful farm rename without a full membership reload. */
  updateMembershipFarmName(farmId: string, name: string): void {
    this._memberships.update((members) =>
      members.map((member) =>
        member.farmId === farmId ? { ...member, farmName: name } : member,
      ),
    );
  }

  /** Operational pages are limited to owner, farm admin and consultant. */
  readonly canOperate = computed(() => this.canWrite());

  /** Loading is available to operators and to the Loading-only feeder role. */
  readonly canLoad = computed(
    () => this.canOperate() || this.activeRole() === 'feeder',
  );

  /**
   * Pricing is public marketing copy for signed-out visitors. On a farm,
   * feeder accounts have no billing role and must not see it; owner, farm
   * admin and consultant may view plan information.
   */
  readonly canViewPricing = computed(() => this.activeRole() !== 'feeder');

  /** True when the active farm grants `feature` (or all:true). */
  hasFeature(feature: string): boolean {
    const g = this._featureGrants();
    return g['all'] === true || g[feature] === true;
  }

  constructor() {
    effect(() => {
      this.farmSub?.unsubscribe();
      const farmId = this._activeFarmId();
      if (!farmId) {
        this._featureGrants.set({});
        this._currency.set('EUR');
        this._grantsLoaded.set(false);
        return;
      }
      this.farmSub = docData(doc(this.firestore, `farms/${farmId}`)).subscribe({
        next: (data: any) => {
          this._featureGrants.set(data?.featureGrants || {});
          this._currency.set(data?.currency === 'USD' ? 'USD' : 'EUR');
          this._grantsLoaded.set(true);
          this._farmRevision.update((value) => value + 1);
        },
        error: () => {
          this._featureGrants.set({});
          this._grantsLoaded.set(true);
          this._farmRevision.update((value) => value + 1);
        },
      });
    });

    effect(() => {
      const user = this.auth.currentUser();
      const profile = this.auth.userProfile();
      if (!user) {
        this.stopMembershipListener();
        this.loadedForUid = '';
        this.loadedProfileKey = '';
        this._memberships.set([]);
        this._activeFarmId.set('');
        this._loading.set(false);
        return;
      }
      this.ensureMembershipListener(user.uid);
      const profileKey = profile ? `${user.uid}:${profile.farmId}` : '';
      if (
        this.loadedForUid === user.uid &&
        this.loadedProfileKey === profileKey
      ) {
        return;
      }
      this.loadedForUid = user.uid;
      this.loadedProfileKey = profileKey;
      void this.load(user.uid, profile?.farmId ?? '');
    });
  }

  /** Switch the active farm. Throws if the user has no membership in it. */
  async switchFarm(farmId: string): Promise<void> {
    if (!this._memberships().some((m) => m.farmId === farmId)) {
      throw new Error(`No access to farm ${farmId}`);
    }
    // Persist through the server-owned profile field so the selection survives
    // a reload and follows the same membership check as the switcher.
    await this.auth.setActiveFarm(farmId);
    this._activeFarmId.set(farmId);
  }

  /**
   * Listen to all of the user's membership documents (including revoked ones,
   * so a revoked member never falls back to their old profile farmId). Any
   * role change or revocation triggers a reload; server rules remain the
   * enforcement boundary.
   */
  private ensureMembershipListener(uid: string): void {
    if (this.membershipListenerUid === uid) return;
    this.membershipUnsubscribe?.();
    this.membershipListenerUid = uid;
    this.membershipUnsubscribe = onSnapshot(
      query(
        collection(this.firestore, 'farmMembers'),
        where('uid', '==', uid),
      ),
      () => {
        if (this.auth.currentUser()?.uid !== uid) return;
        const profileFarmId = this.auth.userProfile()?.farmId ?? '';
        void this.load(uid, profileFarmId);
      },
      (error) => console.error('Failed to watch farm memberships', error),
    );
  }

  private stopMembershipListener(): void {
    this.membershipUnsubscribe?.();
    this.membershipUnsubscribe = undefined;
    this.membershipListenerUid = '';
  }

  private async load(uid: string, profileFarmId: string): Promise<void> {
    this._loading.set(true);
    try {
      const membershipQuery = query(
        collection(this.firestore, 'farmMembers'),
        where('uid', '==', uid),
      );
      const snapshot = await getDocs(membershipQuery);
      const allMembers = snapshot.docs.map((entry) => entry.data() as FarmMember);
      const members = allMembers.filter((member) => member.status === 'active');

      const withNames = await Promise.all(
        members.map(async (member) => {
          let farmName = member.farmId;
          try {
            const farm = await getDoc(
              doc(this.firestore, 'farms', member.farmId),
            );
            if (farm.exists()) {
              farmName = String(farm.data()['name'] ?? member.farmId);
            }
          } catch {
            // The farm doc may be unreadable during the migration window;
            // the id is still a usable label.
          }
          return { ...member, farmName } as FarmMembership;
        }),
      );

      // Compatibility fallback: existing users may not have a membership
      // document until the backfill has run.
      // Only a pre-membership legacy account may use the profile fallback. A
      // revoked membership means the person is no longer part of the farm and
      // must not regain a UI session from the stale profile farmId.
      if (withNames.length === 0 && allMembers.length === 0 && profileFarmId) {
        withNames.push({
          farmId: profileFarmId,
          uid,
          role: 'owner',
          status: 'active',
          invitedBy: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          farmName: profileFarmId,
        });
      }

      this._memberships.set(withNames);
      const preferred = withNames.find(
        (member) => member.farmId === profileFarmId,
      );
      const current = this._activeFarmId();
      if (preferred) {
        this._activeFarmId.set(preferred.farmId);
      } else if (!withNames.some((member) => member.farmId === current)) {
        this._activeFarmId.set(withNames[0]?.farmId ?? '');
      }
    } catch (error) {
      console.error('Failed to load farm memberships', error);
      this._memberships.set([]);
      this._activeFarmId.set(profileFarmId);
    } finally {
      this._loading.set(false);
    }
  }
}
