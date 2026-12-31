/**
 * Firestore rules tests. Run against the emulator:
 *
 *   firebase emulators:exec --only firestore "npm run test:rules"
 *
 * The suite seeds one farm with an owner and a farm admin, then asserts the
 * tenant boundary, membership creation, and the write-denied collections.
 */
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-milk-farm';

let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync('firestore.rules', 'utf8'),
    },
  });
});

after(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'farms', 'f1'), {
      id: 'f1',
      name: 'Farm 1',
      ownerUid: 'owner',
      plan: 'legacy',
      planStatus: 'active',
      featureGrants: { all: true },
    });
    await setDoc(doc(db, 'farms', 'f2'), {
      id: 'f2',
      name: 'Farm 2',
      ownerUid: 'owner',
      plan: 'legacy',
      planStatus: 'active',
      featureGrants: { all: true },
    });
    await setDoc(doc(db, 'farmMembers', 'f1_owner'), {
      farmId: 'f1',
      uid: 'owner',
      role: 'owner',
      status: 'active',
      invitedBy: null,
    });
    await setDoc(doc(db, 'farmMembers', 'f1_member'), {
      farmId: 'f1',
      uid: 'member',
      role: 'farmAdmin',
      status: 'active',
      invitedBy: null,
    });
    await setDoc(doc(db, 'farmMembers', 'f1_feeder'), {
      farmId: 'f1',
      uid: 'feeder',
      role: 'feeder',
      status: 'active',
      invitedBy: null,
    });
    await setDoc(doc(db, 'farmMembers', 'f1_consultant'), {
      farmId: 'f1',
      uid: 'consultant',
      role: 'consultant',
      status: 'active',
      invitedBy: null,
    });
    await setDoc(doc(db, 'feeds', 'feed1'), {
      name: 'Silage',
      farmId: 'f1',
      category: 'forage',
      pricePerKg: 0.1,
      moisturePct: 70,
      isAvailable: true,
      nutrients: {},
    });
    await setDoc(doc(db, 'recipes', 'r1'), {
      name: 'Reference ration',
      farmId: 'f1',
      animalGroupId: 'lactating',
      totalAsFed: 48.3,
      totalDM: 23.095,
      cost: 9.885,
      nutrientAnalysis: {},
    });
    await setDoc(doc(db, 'recipes', 'r1', 'feeds', 'line1'), {
      feedId: 'feed1',
      feedName: 'Silage',
      kgAsFed: 20,
    });
    await setDoc(doc(db, 'farms', 'f1', 'groups', 'g1'), {
      name: 'High',
      animalGroupId: 'lactating',
      headCount: 100,
      activeRecipeId: null,
      externalId: null,
    });
    await setDoc(doc(db, 'farms', 'f1', 'feeders', 'feeder1'), {
      farmId: 'f1',
      name: 'Mario',
      active: true,
    });
    await setDoc(doc(db, 'farms', 'f1', 'feedings', 'feeding1'), {
      farmId: 'f1',
      herdGroupId: 'g1',
      status: 'draft',
      lines: [],
      idempotencyKey: 'feeding-key-1',
      feederId: 'feeder1',
      createdBy: 'feeder',
      lastModifiedBy: 'feeder',
      confirmedBy: null,
    });
    await setDoc(doc(db, 'farms', 'f1', 'feedings', 'feeding-other'), {
      farmId: 'f1',
      herdGroupId: 'g1',
      status: 'draft',
      lines: [],
      idempotencyKey: 'feeding-key-other',
      feederId: 'feeder1',
      createdBy: 'member',
      lastModifiedBy: 'member',
      confirmedBy: null,
    });
    await setDoc(
      doc(db, 'farms', 'f1', 'feedingTriggerFailures', 'feeding1'),
      {
        farmId: 'f1',
        feedingId: 'feeding1',
        error: 'boom',
        status: 'pending',
        retryCount: 1,
      },
    );
    await setDoc(doc(db, 'farms', 'f1', 'scenarios', 's1'), {
      farmId: 'f1',
      name: 'Smoke scenario',
      baseSource: 'saved-recipe',
      baseRecipeId: 'r1',
    });
    await setDoc(doc(db, 'farms', 'f1', 'milkRecords', 'g1_2026-11-20'), {
      farmId: 'f1',
      herdGroupId: 'g1',
      date: '2026-11-20',
      milkKg: 3000,
      milkPricePerKg: 0.5,
      source: 'manual',
    });
    await setDoc(doc(db, 'farms', 'f1', 'inventoryItems', 'feed1'), {
      feedId: 'feed1',
      onHandKgAsFed: 1000,
      reorderPointDays: 7,
      location: '',
      unitCostPerKgAsFed: 0.1,
    });
    await setDoc(doc(db, 'farms', 'f1', 'targetOverrides', 'lactating'), {
      groupId: 'lactating',
      nutrients: {},
      version: 1,
    });
    // A user from before the farmMembers backfill: profile only.
    await setDoc(doc(db, 'users', 'legacy'), {
      uid: 'legacy',
      farmId: 'f1',
      displayName: 'Legacy User',
      email: 'legacy@example.com',
      language: 'it',
    });
    await seedPlanFixtures(db);
  });
});

async function seedPlanFixtures(db) {
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const fixtures = [
    { id: 'f-trial-active', plan: 'trial', planStatus: 'trial', trialEndsAt: Timestamp.fromMillis(now + 24 * hour), featureGrants: { all: true }, sampleSeedVersion: 1, onboarding: {} },
    { id: 'f-trial-grace', plan: 'trial', planStatus: 'grace', trialEndsAt: Timestamp.fromMillis(now - hour), graceEndsAt: Timestamp.fromMillis(now + 24 * hour), featureGrants: { all: true } },
    { id: 'f-trial-dormant', plan: 'trial', planStatus: 'dormant', trialEndsAt: Timestamp.fromMillis(now - 48 * hour), graceEndsAt: Timestamp.fromMillis(now - 24 * hour), featureGrants: { all: true } },
    { id: 'f-starter', plan: 'starter', planStatus: 'active', featureGrants: { all: false, feeds: true, recipes: true, formulation: true, targets: true, groups: true, inventory: true, loading: true, iofc: true, scenarios: false, accuracy: false, exports: false, team: true }, seatLimit: 3 },
    { id: 'f-professional', plan: 'professional', planStatus: 'active', featureGrants: { all: true }, seatLimit: 10 },
    { id: 'f-cancelled', plan: 'starter', planStatus: 'grace', cancelledAt: Timestamp.fromMillis(now - hour), graceEndsAt: Timestamp.fromMillis(now + 24 * hour), featureGrants: { all: true } },
    { id: 'f-enterprise', plan: 'enterprise', planStatus: 'active', featureGrants: { all: true }, seatLimit: null },
    { id: 'f-seat-limit', plan: 'professional', planStatus: 'active', featureGrants: { all: true }, seatLimit: 10, seatLimitExceeded: true },
    { id: 'f-preplan' },
  ];
  for (const fixture of fixtures) {
    const { id, ...data } = fixture;
    await setDoc(doc(db, 'farms', id), { name: id, ownerUid: 'owner', ...data });
    await setDoc(doc(db, 'farmMembers', `${id}_owner`), { farmId: id, uid: 'owner', role: 'owner', status: 'active', invitedBy: null });
  }
  await setDoc(doc(db, 'farms', 'f-enterprise', 'billing', 'account'), { manualBilling: true, contractStartAt: new Date(now), contractEndAt: new Date(now + 365 * 24 * hour) });
  await setDoc(doc(db, 'farms', 'f-starter', 'scenarios', 's1'), { farmId: 'f-starter', name: 'S' });
  await setDoc(doc(db, 'farms', 'f-professional', 'scenarios', 's1'), { farmId: 'f-professional', name: 'S' });
  // Firestore rules use the real request.time (Date.now()). Do not mock time:
  // use relative margins (hours/days). State transitions belong in function tests.
}

function dbFor(uid) {
  return testEnv.authenticatedContext(uid).firestore();
}

test('member can read the farm and its feed', async () => {
  const db = dbFor('member');
  await assertSucceeds(getDoc(doc(db, 'farms', 'f1')));
  await assertSucceeds(getDoc(doc(db, 'feeds', 'feed1')));
  await assertSucceeds(getDoc(doc(db, 'farms', 'f1', 'groups', 'g1')));
});

test('a legacy-only user is denied after the strict-rules cutover', async () => {
  const db = dbFor('legacy');
  await assertFails(getDoc(doc(db, 'farms', 'f1')));
  await assertFails(getDoc(doc(db, 'feeds', 'feed1')));
  await assertFails(getDoc(doc(db, 'recipes', 'r1')));
});

test('outsider cannot read the farm or its feed', async () => {
  const db = dbFor('other');
  await assertFails(getDoc(doc(db, 'farms', 'f1')));
  await assertFails(getDoc(doc(db, 'feeds', 'feed1')));
  await assertFails(getDoc(doc(db, 'farms', 'f1', 'groups', 'g1')));
});

test('member can read target overrides but cannot write them', async () => {
  const db = dbFor('member');
  await assertSucceeds(
    getDoc(doc(db, 'farms', 'f1', 'targetOverrides', 'lactating')),
  );
  await assertFails(
    setDoc(doc(db, 'farms', 'f1', 'targetOverrides', 'dry'), {
      groupId: 'dry',
      nutrients: {},
    }),
  );
});

test('inventory ledger is read-only from the client', async () => {
  const db = dbFor('member');
  await assertSucceeds(
    getDoc(doc(db, 'farms', 'f1', 'inventoryItems', 'feed1')),
  );
  await assertFails(
    setDoc(doc(db, 'farms', 'f1', 'inventoryTransactions', 'tx1'), {
      itemId: 'feed1',
      type: 'delivery',
      deltaKgAsFed: 10,
    }),
  );
});

test('feed farmId is immutable on update', async () => {
  const db = dbFor('member');
  await assertFails(
    updateDoc(doc(db, 'feeds', 'feed1'), { farmId: 'f2' }),
  );
});

test('owner membership creation is server-only', async () => {
  const owner = dbFor('owner');
  await assertFails(
    setDoc(doc(owner, 'farmMembers', 'f2_owner'), {
      farmId: 'f2',
      uid: 'owner',
      role: 'owner',
      status: 'active',
      invitedBy: null,
    }),
  );

  const member = dbFor('member');
  await assertFails(
    setDoc(doc(member, 'farmMembers', 'f2_member'), {
      farmId: 'f2',
      uid: 'member',
      role: 'farmAdmin',
      status: 'active',
      invitedBy: null,
    }),
  );
});

test('audit log is admin-readable and client-write-denied', async () => {
  const member = dbFor('member');
  await assertFails(
    setDoc(doc(member, 'farms', 'f1', 'auditLog', 'entry1'), {
      action: 'test',
    }),
  );
});

test('inactive membership is denied', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'farmMembers', 'f1_member'), {
      farmId: 'f1',
      uid: 'member',
      role: 'farmAdmin',
      status: 'revoked',
      invitedBy: null,
    });
  });
  const db = dbFor('member');
  await assertFails(getDoc(doc(db, 'feeds', 'feed1')));
});


test('a farm admin can create and confirm a draft feeding once', async () => {
  const member = dbFor('member');
  await assertSucceeds(
    getDoc(doc(member, 'farms', 'f1', 'feedings', 'feeding1')),
  );
  await assertSucceeds(
    setDoc(doc(member, 'farms', 'f1', 'feedings', 'feeding2'), {
      farmId: 'f1',
      herdGroupId: 'g1',
      status: 'draft',
      lines: [],
      idempotencyKey: 'feeding-key-2',
      createdBy: 'member',
      lastModifiedBy: 'member',
      confirmedBy: null,
    }),
  );
  // createdBy is the original creator and cannot be replaced on update.
  await assertFails(
    updateDoc(doc(member, 'farms', 'f1', 'feedings', 'feeding1'), {
      createdBy: 'member',
      lastModifiedBy: 'member',
    }),
  );
  // An operator can take over and confirm a feeder-created draft. The original
  // creator survives; the confirmer and last editor are recorded separately.
  await assertSucceeds(
    updateDoc(doc(member, 'farms', 'f1', 'feedings', 'feeding1'), {
      status: 'confirmed',
      confirmedBy: 'member',
      lastModifiedBy: 'member',
    }),
  );
  const confirmed = await getDoc(
    doc(member, 'farms', 'f1', 'feedings', 'feeding1'),
  );
  assert.equal(confirmed.data().createdBy, 'feeder');
  assert.equal(confirmed.data().confirmedBy, 'member');
  assert.equal(confirmed.data().lastModifiedBy, 'member');
  // Once confirmed, the client can no longer edit the feeding.
  await assertFails(
    updateDoc(doc(member, 'farms', 'f1', 'feedings', 'feeding1'), {
      status: 'draft',
    }),
  );
});

test('a feeder records only under its linked feeder name and cannot delete or edit a confirmed load', async () => {
  const feeder = dbFor('feeder');
  await assertSucceeds(
    getDoc(doc(feeder, 'farms', 'f1', 'feedings', 'feeding1')),
  );
  await assertSucceeds(
    setDoc(doc(feeder, 'farms', 'f1', 'feeders', 'feeder'), {
      farmId: 'f1',
      name: 'Feeder One',
      active: true,
      accountUid: 'feeder',
    }),
  );
  // Another feeder name cannot be chosen, and createdBy cannot be spoofed.
  await assertFails(
    setDoc(doc(feeder, 'farms', 'f1', 'feedings', 'feeding-wrong-name'), {
      farmId: 'f1',
      herdGroupId: 'g1',
      status: 'draft',
      lines: [],
      feederId: 'feeder1',
      createdBy: 'feeder',
      lastModifiedBy: 'feeder',
      confirmedBy: null,
    }),
  );
  await assertFails(
    setDoc(doc(feeder, 'farms', 'f1', 'feedings', 'feeding-wrong-creator'), {
      farmId: 'f1',
      herdGroupId: 'g1',
      status: 'draft',
      lines: [],
      feederId: 'feeder',
      createdBy: 'member',
      lastModifiedBy: 'feeder',
      confirmedBy: null,
    }),
  );
  await assertSucceeds(
    setDoc(doc(feeder, 'farms', 'f1', 'feedings', 'feeding3'), {
      farmId: 'f1',
      herdGroupId: 'g1',
      status: 'draft',
      lines: [],
      idempotencyKey: 'feeding-key-3',
      feederId: 'feeder',
      createdBy: 'feeder',
      lastModifiedBy: 'feeder',
      confirmedBy: null,
    }),
  );
  await assertFails(
    deleteDoc(doc(feeder, 'farms', 'f1', 'feedings', 'feeding3')),
  );
  await assertFails(
    updateDoc(doc(feeder, 'farms', 'f1', 'feedings', 'feeding3'), {
      confirmedBy: 'feeder',
      lastModifiedBy: 'feeder',
    }),
  );
  await assertSucceeds(
    updateDoc(doc(feeder, 'farms', 'f1', 'feedings', 'feeding3'), {
      status: 'confirmed',
      confirmedBy: 'feeder',
      lastModifiedBy: 'feeder',
    }),
  );
  const confirmed = await getDoc(
    doc(feeder, 'farms', 'f1', 'feedings', 'feeding3'),
  );
  assert.equal(confirmed.data().createdBy, 'feeder');
  assert.equal(confirmed.data().confirmedBy, 'feeder');
  assert.equal(confirmed.data().lastModifiedBy, 'feeder');
  await assertFails(
    updateDoc(doc(feeder, 'farms', 'f1', 'feedings', 'feeding3'), {
      status: 'draft',
    }),
  );
  await assertFails(
    deleteDoc(doc(feeder, 'farms', 'f1', 'feedings', 'feeding3')),
  );
  // A draft prepared by someone else, even under the feeder's linked name,
  // cannot be completed by the feeder account.
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    await setDoc(
      doc(adminDb, 'farms', 'f1', 'feedings', 'operator-prepared-draft'),
      {
        farmId: 'f1',
        herdGroupId: 'g1',
        status: 'draft',
        lines: [],
        feederId: 'feeder',
        createdBy: 'member',
        lastModifiedBy: 'member',
        confirmedBy: null,
      },
    );
  });
  await assertFails(
    updateDoc(
      doc(feeder, 'farms', 'f1', 'feedings', 'operator-prepared-draft'),
      {
        status: 'confirmed',
        confirmedBy: 'feeder',
        lastModifiedBy: 'feeder',
      },
    ),
  );
});

test('draft updates cannot preset confirmedBy and confirmation records the caller', async () => {
  const member = dbFor('member');
  const ref = doc(member, 'farms', 'f1', 'feedings', 'feeding-other');
  // Draft updates must keep confirmedBy null, whatever the value or role.
  await assertFails(
    updateDoc(ref, { confirmedBy: 'owner', lastModifiedBy: 'member' }),
  );
  await assertFails(
    updateDoc(ref, { confirmedBy: 'member', lastModifiedBy: 'member' }),
  );
  // The writer marker must be the account making the update.
  await assertFails(updateDoc(ref, { lastModifiedBy: 'owner' }));
  // The confirm update must name the caller, not a different account.
  await assertFails(
    updateDoc(ref, {
      status: 'confirmed',
      confirmedBy: 'owner',
      lastModifiedBy: 'member',
    }),
  );
  await assertSucceeds(
    updateDoc(ref, {
      status: 'confirmed',
      confirmedBy: 'member',
      lastModifiedBy: 'member',
    }),
  );
  const saved = await getDoc(ref);
  assert.equal(saved.data().createdBy, 'member');
  assert.equal(saved.data().confirmedBy, 'member');
  assert.equal(saved.data().lastModifiedBy, 'member');
});

test('an outsider cannot create a feeding', async () => {
  const other = dbFor('other');
  await assertFails(
    setDoc(doc(other, 'farms', 'f1', 'feedings', 'feeding3'), {
      farmId: 'f1',
      herdGroupId: 'g1',
      status: 'draft',
      lines: [],
      idempotencyKey: 'feeding-key-3',
    }),
  );
});


test('a member can read feeders; a feeder cannot create arbitrary feeder names', async () => {
  const member = dbFor('member');
  await assertSucceeds(
    getDoc(doc(member, 'farms', 'f1', 'feeders', 'feeder1')),
  );
  await assertSucceeds(
    setDoc(doc(member, 'farms', 'f1', 'feeders', 'feeder2'), {
      farmId: 'f1',
      name: 'Lucia',
      active: true,
    }),
  );

  const feeder = dbFor('feeder');
  await assertFails(
    setDoc(doc(feeder, 'farms', 'f1', 'feeders', 'feeder3'), {
      farmId: 'f1',
      name: 'Paolo',
      active: true,
    }),
  );
  await assertFails(
    setDoc(doc(feeder, 'farms', 'f1', 'feeders', 'feeder'), {
      farmId: 'f1',
      name: 'Feeder One',
      active: true,
      accountUid: 'member',
    }),
  );
});

test('an outsider cannot read feeders', async () => {
  const other = dbFor('other');
  await assertFails(
    getDoc(doc(other, 'farms', 'f1', 'feeders', 'feeder1')),
  );
});





test('milk records are owner/admin/consultant only', async () => {
  const member = dbFor('member');
  await assertSucceeds(
    getDoc(doc(member, 'farms', 'f1', 'milkRecords', 'g1_2026-11-20')),
  );
  await assertSucceeds(
    setDoc(doc(member, 'farms', 'f1', 'milkRecords', 'g1_2026-11-21'), {
      farmId: 'f1',
      herdGroupId: 'g1',
      date: '2026-11-21',
      milkKg: 3100,
      milkPricePerKg: 0.5,
      source: 'manual',
    }),
  );
  // The refresh-snapshot action is a direct milk-record update.
  await assertSucceeds(
    updateDoc(doc(member, 'farms', 'f1', 'milkRecords', 'g1_2026-11-20'), {
      milkKg: 3100,
      hasFeedingSnapshot: true,
      feedingCountAtSnapshot: 1,
    }),
  );

  const feeder = dbFor('feeder');
  await assertFails(
    getDoc(doc(feeder, 'farms', 'f1', 'milkRecords', 'g1_2026-11-20')),
  );
  await assertFails(
    updateDoc(doc(feeder, 'farms', 'f1', 'milkRecords', 'g1_2026-11-20'), {
      milkKg: 3100,
    }),
  );

  const other = dbFor('other');
  await assertFails(
    getDoc(doc(other, 'farms', 'f1', 'milkRecords', 'g1_2026-11-20')),
  );
});


test('trigger failures are operator- and feeder-readable and client-write-denied', async () => {
  const member = dbFor('member');
  await assertSucceeds(
    getDoc(
      doc(member, 'farms', 'f1', 'feedingTriggerFailures', 'feeding1'),
    ),
  );
  await assertFails(
    setDoc(
      doc(member, 'farms', 'f1', 'feedingTriggerFailures', 'feeding1'),
      { farmId: 'f1', status: 'resolved' },
    ),
  );

  const feeder = dbFor('feeder');
  await assertSucceeds(
    getDoc(
      doc(feeder, 'farms', 'f1', 'feedingTriggerFailures', 'feeding1'),
    ),
  );
  await assertFails(
    setDoc(
      doc(feeder, 'farms', 'f1', 'feedingTriggerFailures', 'feeding1'),
      { farmId: 'f1', status: 'resolved' },
    ),
  );
});


test('the retry-scan heartbeat is authenticated-read and client-write-denied', async () => {
  const member = dbFor('member');
  await assertSucceeds(
    getDoc(doc(member, 'system', 'feedingRetryScan')),
  );
  await assertFails(
    setDoc(doc(member, 'system', 'feedingRetryScan'), {
      lastRunStatus: 'ok',
    }),
  );

  const anonymous = testEnv.unauthenticatedContext().firestore();
  await assertFails(
    getDoc(doc(anonymous, 'system', 'feedingRetryScan')),
  );
});


test('registration farm and owner-membership creation is server-only', async () => {
  const owner = dbFor('owner');
  await assertFails(
    setDoc(doc(owner, 'farms', 'f3'), {
      id: 'f3',
      name: 'Farm 3',
      ownerUid: 'owner',
    }),
  );
  await assertFails(
    setDoc(doc(owner, 'farmMembers', 'f3_owner'), {
      farmId: 'f3',
      uid: 'owner',
      role: 'owner',
      status: 'active',
      invitedBy: null,
    }),
  );
});

test('user profile updates are field-whitelisted server-owned data stays immutable', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    await setDoc(doc(adminDb, 'users', 'owner'), {
      uid: 'owner',
      farmId: 'f1',
      displayName: 'Old Name',
      email: 'owner@example.com',
      language: 'en',
      createdAt: Timestamp.now(),
      trialUsedAt: Timestamp.now(),
      marketingConsent: false,
      trialEmailOptOutAt: Timestamp.now(),
      usAttestationAt: Timestamp.now(),
    });
  });

  const owner = testEnv
    .authenticatedContext('owner', { email: 'owner@example.com' })
    .firestore();
  await assertSucceeds(
    updateDoc(doc(owner, 'users', 'owner'), {
      displayName: 'New Name',
      language: 'it',
      lastLoginAt: new Date(),
      uid: 'owner',
    }),
  );
  await assertFails(updateDoc(doc(owner, 'users', 'owner'), { trialUsedAt: new Date() }));
  await assertFails(updateDoc(doc(owner, 'users', 'owner'), { marketingConsent: true }));
  await assertFails(updateDoc(doc(owner, 'users', 'owner'), { trialEmailOptOutAt: null }));
  await assertFails(updateDoc(doc(owner, 'users', 'owner'), { usAttestationAt: null }));
  await assertFails(updateDoc(doc(owner, 'users', 'owner'), { createdAt: new Date() }));
  await assertFails(updateDoc(doc(owner, 'users', 'owner'), { marketingConsentAt: new Date() }));
  await assertFails(updateDoc(doc(owner, 'users', 'owner'), { farmId: 'f2' }));
  await assertFails(updateDoc(doc(owner, 'users', 'owner'), { language: 'fr' }));
  await assertFails(
    updateDoc(doc(owner, 'users', 'owner'), { email: 'someone-else@example.com' }),
  );
  await assertFails(updateDoc(doc(owner, 'users', 'owner'), { uid: 'someone-else' }));
  await assertFails(updateDoc(doc(owner, 'users', 'owner'), { unexpectedField: true }));

  const other = dbFor('other');
  await assertFails(updateDoc(doc(other, 'users', 'owner'), { displayName: 'Hijacked' }));
});

test('user profile creation is self-only and field-whitelisted', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    await setDoc(doc(adminDb, 'farms', 'f-create'), {
      name: 'Creator Farm',
      ownerUid: 'creator',
      plan: 'legacy',
      planStatus: 'active',
      featureGrants: { all: true },
    });
    await setDoc(doc(adminDb, 'farms', 'f-create2'), {
      name: 'Creator Farm 2',
      ownerUid: 'creator2',
      plan: 'legacy',
      planStatus: 'active',
      featureGrants: { all: true },
    });
  });

  const creator = testEnv
    .authenticatedContext('creator', { email: 'creator@example.com' })
    .firestore();
  await assertSucceeds(
    setDoc(doc(creator, 'users', 'creator'), {
      uid: 'creator',
      farmId: 'f-create',
      displayName: 'Creator',
      email: 'creator@example.com',
      language: 'en',
      lastLoginAt: new Date(),
    }),
  );

  const creator2 = testEnv
    .authenticatedContext('creator2', { email: 'creator2@example.com' })
    .firestore();
  await assertFails(
    setDoc(doc(creator2, 'users', 'creator2'), {
      uid: 'creator2',
      farmId: 'f-create2',
      displayName: 'Creator 2',
      email: 'creator2@example.com',
      language: 'en',
      trialUsedAt: new Date(),
    }),
  );
});

test('farm memberships cannot be updated or deleted by clients', async () => {
  const member = dbFor('member');
  await assertFails(updateDoc(doc(member, 'farmMembers', 'f1_member'), { role: 'owner' }));
  await assertFails(deleteDoc(doc(member, 'farmMembers', 'f1_member')));
});

test('team invitations are server-only: clients cannot read, update or delete them', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'invitations', 'token-read'), {
      farmId: 'f1',
      email: 'invitee@example.test',
      role: 'consultant',
      status: 'pending',
    });
  });
  const owner = dbFor('owner');
  const anonymous = testEnv.unauthenticatedContext().firestore();

  await assertFails(getDoc(doc(owner, 'invitations', 'token-read')));
  await assertFails(updateDoc(doc(owner, 'invitations', 'token-read'), { status: 'accepted' }));
  await assertFails(deleteDoc(doc(owner, 'invitations', 'token-read')));
  await assertFails(getDoc(doc(anonymous, 'invitations', 'token-read')));
});

test('ownership transfers and team seat state are server-only', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'ownershipTransfers', 'transfer-read'), {
      farmId: 'f1',
      fromUid: 'owner',
      toUid: 'member',
      toEmail: 'member@example.test',
      status: 'pending',
    });
    await setDoc(doc(db, 'farms', 'f1', 'teamState', 'main'), {
      teamRevision: 3,
    });
  });
  const owner = dbFor('owner');

  await assertFails(getDoc(doc(owner, 'ownershipTransfers', 'transfer-read')));
  await assertFails(
    updateDoc(doc(owner, 'ownershipTransfers', 'transfer-read'), {
      status: 'accepted',
    }),
  );
  await assertFails(deleteDoc(doc(owner, 'ownershipTransfers', 'transfer-read')));
  await assertFails(getDoc(doc(owner, 'farms', 'f1', 'teamState', 'main')));
  await assertFails(
    setDoc(doc(owner, 'farms', 'f1', 'teamState', 'main'), { teamRevision: 99 }),
  );
});

test('system config and server-only farm paths are client-write-denied', async () => {
  const owner = dbFor('owner');
  await assertFails(setDoc(doc(owner, 'system', 'featureFlags'), { phase2Billing: false }));
  await assertFails(setDoc(doc(owner, 'system', 'planCatalog'), { starter: { price: 0 } }));
  await assertFails(setDoc(doc(owner, 'farms', 'f1', 'billing', 'account'), {
    stripeCustomerId: 'cus_attacker',
  }));
  await assertFails(setDoc(doc(owner, 'farms', 'f1', 'targetOverrides', 'dry'), {
    groupId: 'dry',
    nutrients: {},
  }));
  await assertFails(setDoc(doc(owner, 'farms', 'f1', 'auditLog', 'forged'), {
    action: 'forged',
  }));
  await assertFails(setDoc(doc(owner, 'invitations', 'token1'), {
    farmId: 'f1',
    role: 'owner',
  }));
});

test('an owner can rename the farm and update onboarding, but cannot change billing state', async () => {
  const owner = dbFor('owner');

  await assertSucceeds(updateDoc(doc(owner, 'farms', 'f1'), { name: 'Renamed Farm' }));
  await assertSucceeds(
    updateDoc(doc(owner, 'farms', 'f1'), { 'onboarding.dismissedAt': new Date() }),
  );

  await assertFails(updateDoc(doc(owner, 'farms', 'f1'), { plan: 'professional' }));
  await assertFails(updateDoc(doc(owner, 'farms', 'f1'), { planStatus: 'trial' }));
  await assertFails(
    updateDoc(doc(owner, 'farms', 'f1'), { featureGrants: { all: true, scenarios: true } }),
  );
  await assertFails(updateDoc(doc(owner, 'farms', 'f1'), { trialEndsAt: Timestamp.now() }));
  await assertFails(updateDoc(doc(owner, 'farms', 'f1'), { graceEndsAt: Timestamp.now() }));
  await assertFails(updateDoc(doc(owner, 'farms', 'f1'), { currency: 'EUR' }));
  await assertFails(updateDoc(doc(owner, 'farms', 'f1'), { ownerUid: 'someone-else' }));
  await assertFails(
    updateDoc(doc(owner, 'farms', 'f1'), { name: 'Sneaky', plan: 'professional' }),
  );
  await assertFails(updateDoc(doc(owner, 'farms', 'f1'), { name: '' }));
});

test('a farm scheduled for deletion is hidden and read-only to clients', async () => {
  const owner = dbFor('owner');
  await assertSucceeds(getDoc(doc(owner, 'farms', 'f1')));
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), 'farms', 'f1'), {
      deletionScheduledAt: new Date(),
    });
  });
  await assertFails(getDoc(doc(owner, 'farms', 'f1')));
  await assertFails(updateDoc(doc(owner, 'farms', 'f1'), { name: 'After deletion' }));
});

test('a farm admin can rename the farm; consultant and feeder cannot', async () => {
  const farmAdmin = dbFor('member');
  await assertSucceeds(updateDoc(doc(farmAdmin, 'farms', 'f1'), { name: 'Admin Rename' }));

  const consultant = dbFor('consultant');
  await assertFails(updateDoc(doc(consultant, 'farms', 'f1'), { name: 'Consultant Rename' }));

  const feeder = dbFor('feeder');
  await assertFails(updateDoc(doc(feeder, 'farms', 'f1'), { name: 'Feeder Rename' }));
});


test('an admin can read a scenario', async () => {
  const member = dbFor('member');
  await assertSucceeds(
    getDoc(doc(member, 'farms', 'f1', 'scenarios', 's1')),
  );
});

test('a client cannot write a scenario', async () => {
  const member = dbFor('member');
  await assertFails(
    setDoc(doc(member, 'farms', 'f1', 'scenarios', 's1'), {
      farmId: 'f1',
      name: 'client write',
    }),
  );
});

test('a feeder cannot read a scenario', async () => {
  const feeder = dbFor('feeder');
  await assertFails(
    getDoc(doc(feeder, 'farms', 'f1', 'scenarios', 's1')),
  );
});


test('scenario list query excludes deleted and orders newest first', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    const scenarios = collection(adminDb, 'farms', 'f1', 'scenarios');
    await setDoc(doc(scenarios, 'old'), {
      farmId: 'f1',
      deletedAt: null,
      createdAt: Timestamp.fromMillis(1000),
    });
    await setDoc(doc(scenarios, 'new'), {
      farmId: 'f1',
      deletedAt: null,
      createdAt: Timestamp.fromMillis(2000),
    });
    await setDoc(doc(scenarios, 'deleted'), {
      farmId: 'f1',
      deletedAt: Timestamp.fromMillis(3000),
      createdAt: Timestamp.fromMillis(3000),
    });
  });

  const db = dbFor('member');
  const rows = await getDocs(
    query(
      collection(db, 'farms', 'f1', 'scenarios'),
      where('deletedAt', '==', null),
      orderBy('createdAt', 'desc'),
      limit(200),
    ),
  );
  assert.deepEqual(
    rows.docs.map((entry) => entry.id),
    ['new', 'old'],
  );
});

test('feeder can read the Loading inputs but cannot change them or read unrelated data', async () => {
  const db = dbFor('feeder');
  // Loading reads the group, active recipe (and its lines), feeders and stock.
  await assertSucceeds(getDoc(doc(db, 'farms', 'f1', 'groups', 'g1')));
  await assertSucceeds(getDoc(doc(db, 'recipes', 'r1')));
  await assertSucceeds(getDoc(doc(db, 'recipes', 'r1', 'feeds', 'line1')));
  await assertSucceeds(getDoc(doc(db, 'farms', 'f1', 'feeders', 'feeder1')));
  await assertSucceeds(getDoc(doc(db, 'farms', 'f1', 'inventoryItems', 'feed1')));
  // The Feeds library and the Inventory/Targets pages remain unavailable.
  await assertFails(getDoc(doc(db, 'feeds', 'feed1')));
  await assertFails(getDoc(doc(db, 'farms', 'f1', 'inventoryTransactions', 'tx1')));
  await assertFails(getDoc(doc(db, 'farms', 'f1', 'targetOverrides', 'lactating')));
  // Loading inputs are read-only for a feeder.
  await assertFails(setDoc(doc(db, 'feeds', 'new-feed'), { farmId: 'f1', name: 'x' }));
  await assertFails(
    updateDoc(doc(db, 'farms', 'f1', 'groups', 'g1'), { headCount: 50 }),
  );
  await assertFails(updateDoc(doc(db, 'recipes', 'r1'), { name: 'Edited' }));
  await assertFails(
    setDoc(doc(db, 'recipes', 'feeder-recipe'), { farmId: 'f1', name: 'x' }),
  );
  await assertFails(
    updateDoc(doc(db, 'farms', 'f1', 'inventoryItems', 'feed1'), { onHandKgAsFed: 0 }),
  );
  await assertFails(
    updateDoc(doc(db, 'farms', 'f1', 'feeders', 'feeder1'), { name: 'Changed' }),
  );
});

test('feeder can still read own membership', async () => {
  const db = dbFor('feeder');
  await assertSucceeds(getDoc(doc(db, 'farmMembers', 'f1_feeder')));
});

for (const uid of ['owner', 'member']) {
  test(`${uid} retains access to tightened collections`, async () => {
    const db = dbFor(uid);
    await assertSucceeds(getDoc(doc(db, 'feeds', 'feed1')));
    await assertSucceeds(getDoc(doc(db, 'recipes', 'r1')));
    await assertSucceeds(getDoc(doc(db, 'farms', 'f1', 'groups', 'g1')));
    await assertSucceeds(getDoc(doc(db, 'farms', 'f1', 'inventoryItems', 'feed1')));
    await assertSucceeds(getDoc(doc(db, 'farms', 'f1', 'targetOverrides', 'lactating')));
  });
}


test('consultant retains read access to tightened collections', async () => {
  const db = dbFor('consultant');
  await assertSucceeds(getDoc(doc(db, 'feeds', 'feed1')));
  await assertSucceeds(getDoc(doc(db, 'recipes', 'r1')));
  await assertSucceeds(getDoc(doc(db, 'farms', 'f1', 'groups', 'g1')));
  await assertSucceeds(getDoc(doc(db, 'farms', 'f1', 'inventoryItems', 'feed1')));
  await assertSucceeds(getDoc(doc(db, 'farms', 'f1', 'inventoryTransactions', 'tx1')));
  await assertSucceeds(getDoc(doc(db, 'farms', 'f1', 'targetOverrides', 'lactating')));
});

test('consultant cannot write target overrides', async () => {
  const db = dbFor('consultant');
  await assertFails(
    setDoc(doc(db, 'farms', 'f1', 'targetOverrides', 'dry'), {
      groupId: 'dry',
      nutrients: {},
    }),
  );
});

test('consultant can edit feeds, recipes and groups', async () => {
  const db = dbFor('consultant');
  await assertSucceeds(updateDoc(doc(db, 'feeds', 'feed1'), { pricePerKg: 0.2 }));
  await assertSucceeds(updateDoc(doc(db, 'recipes', 'r1'), { name: 'Updated' }));
  await assertSucceeds(
    updateDoc(doc(db, 'farms', 'f1', 'groups', 'g1'), { headCount: 101 }),
  );
});

test('a feeder cannot write a scenario', async () => {
  const db = dbFor('feeder');
  await assertFails(
    setDoc(doc(db, 'farms', 'f1', 'scenarios', 'feeder-scenario'), {
      farmId: 'f1',
      name: 'Feeder attempt',
      baseSource: 'builder',
      baseLines: [],
      changes: {},
    }),
  );
  await assertFails(
    updateDoc(doc(db, 'farms', 'f1', 'scenarios', 's1'), { name: 'Changed' }),
  );
});


test('legacy farm all-feature sentinel allows a gated feed write', async () => {
  const db = dbFor('member');
  await assertSucceeds(
    setDoc(doc(db, 'feeds', 'feed-granted'), {
      farmId: 'f1',
      name: 'Granted feed',
      category: 'forage',
      pricePerKg: 0.1,
      moisturePct: 70,
      isAvailable: true,
      nutrients: {},
    }),
  );
});

test('a farm without the feeds grant cannot write feeds', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'farms', 'f-no-grant'), {
      name: 'No grant farm',
      ownerUid: 'owner',
      plan: 'starter',
      planStatus: 'active',
      featureGrants: { all: false, feeds: false },
    });
    await setDoc(doc(db, 'farmMembers', 'f-no-grant_owner'), {
      farmId: 'f-no-grant',
      uid: 'owner',
      role: 'owner',
      status: 'active',
      invitedBy: null,
    });
  });
  const db = dbFor('owner');
  await assertFails(
    setDoc(doc(db, 'feeds', 'feed-denied'), {
      farmId: 'f-no-grant',
      name: 'Denied feed',
      category: 'forage',
      pricePerKg: 0.1,
      moisturePct: 70,
      isAvailable: true,
      nutrients: {},
    }),
  );
});

async function addGrantFixture(farmId, featureGrants) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'farms', farmId), {
      name: farmId,
      ownerUid: 'owner',
      plan: 'starter',
      planStatus: 'active',
      ...(featureGrants === undefined ? {} : { featureGrants }),
    });
    await setDoc(doc(db, 'farmMembers', `${farmId}_owner`), {
      farmId,
      uid: 'owner',
      role: 'owner',
      status: 'active',
      invitedBy: null,
    });
  });
}

test('hasFeature: all:true wins over a false per-feature key', async () => {
  await addGrantFixture('f-all-wins', { all: true, feeds: false });
  const db = dbFor('owner');
  await assertSucceeds(
    setDoc(doc(db, 'feeds', 'feed-all-wins'), {
      farmId: 'f-all-wins', name: 'Allowed', category: 'forage',
      pricePerKg: 0.1, moisturePct: 70, isAvailable: true, nutrients: {},
    }),
  );
});

test('hasFeature: empty grants deny a feed write', async () => {
  await addGrantFixture('f-empty-grants', {});
  const db = dbFor('owner');
  await assertFails(
    setDoc(doc(db, 'feeds', 'feed-empty'), {
      farmId: 'f-empty-grants', name: 'Denied', category: 'forage',
      pricePerKg: 0.1, moisturePct: 70, isAvailable: true, nutrients: {},
    }),
  );
});

test('hasFeature: missing featureGrants denies a feed write', async () => {
  await addGrantFixture('f-missing-grants', undefined);
  const db = dbFor('owner');
  await assertFails(
    setDoc(doc(db, 'feeds', 'feed-missing'), {
      farmId: 'f-missing-grants', name: 'Denied', category: 'forage',
      pricePerKg: 0.1, moisturePct: 70, isAvailable: true, nutrients: {},
    }),
  );
});


test('pre-plan farm is denied feed write while a Starter farm with feeds grant is allowed', async () => {
  const db = dbFor('owner');
  await assertFails(
    setDoc(doc(db, 'feeds', 'feed-preplan'), {
      farmId: 'f-preplan', name: 'No plan', category: 'forage',
      pricePerKg: 0.1, moisturePct: 70, isAvailable: true, nutrients: {},
    }),
  );
  await assertSucceeds(
    setDoc(doc(db, 'feeds', 'feed-starter'), {
      farmId: 'f-starter', name: 'Starter feed', category: 'forage',
      pricePerKg: 0.1, moisturePct: 70, isAvailable: true, nutrients: {},
    }),
  );
});

test('trial active can write feeds; grace and dormant are read-only', async () => {
  const db = dbFor('owner');
  const feed = (farmId, id) => setDoc(doc(db, 'feeds', id), {
    farmId, name: id, category: 'forage', pricePerKg: 0.1,
    moisturePct: 70, isAvailable: true, nutrients: {},
  });
  await assertSucceeds(feed('f-trial-active', 'feed-trial-active'));
  await assertFails(feed('f-trial-grace', 'feed-trial-grace'));
  await assertFails(feed('f-trial-dormant', 'feed-trial-dormant'));
});

test('grace and dormant block writes to recipes, groups, feeders, feedings and milk records', async () => {
  const db = dbFor('owner');
  const cases = [
    ['groups', (farmId, id) => setDoc(doc(db, 'farms', farmId, 'groups', id), { name: id })],
    ['feeders', (farmId, id) => setDoc(doc(db, 'farms', farmId, 'feeders', id), { farmId, name: id })],
    ['feedings', (farmId, id) => setDoc(doc(db, 'farms', farmId, 'feedings', id), {
      farmId,
      status: 'draft',
      createdBy: 'owner',
      lastModifiedBy: 'owner',
      confirmedBy: null,
    })],
    ['milkRecords', (farmId, id) => setDoc(doc(db, 'farms', farmId, 'milkRecords', id), { farmId })],
    ['recipes', (farmId, id) => setDoc(doc(db, 'recipes', id), { farmId, name: id })],
  ];

  for (const [kind, write] of cases) {
    await assertSucceeds(write('f-trial-active', `life-${kind}-active`));
    await assertFails(write('f-trial-grace', `life-${kind}-grace`));
    await assertFails(write('f-trial-dormant', `life-${kind}-dormant`));
  }

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    await setDoc(doc(adminDb, 'recipes', 'life-feeds-active'), {
      farmId: 'f-trial-active',
      name: 'Active recipe',
    });
    await setDoc(doc(adminDb, 'recipes', 'life-feeds-grace'), {
      farmId: 'f-trial-grace',
      name: 'Grace recipe',
    });
  });
  await assertSucceeds(
    setDoc(doc(db, 'recipes', 'life-feeds-active', 'feeds', 'line1'), { feedId: 'x' }),
  );
  await assertFails(
    setDoc(doc(db, 'recipes', 'life-feeds-grace', 'feeds', 'line1'), { feedId: 'x' }),
  );
});

test('a feeder cannot create or confirm a feeding when the farm is read-only', async () => {
  const readOnlyFarms = ['f-trial-grace', 'f-trial-dormant'];
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    for (const farmId of readOnlyFarms) {
      await setDoc(doc(adminDb, 'farmMembers', `${farmId}_feeder`), {
        farmId,
        uid: 'feeder',
        role: 'feeder',
        status: 'active',
        invitedBy: null,
      });
      await setDoc(doc(adminDb, 'farms', farmId, 'feedings', 'readonly-draft'), {
        farmId,
        herdGroupId: 'g',
        status: 'draft',
        feederId: 'feeder',
        createdBy: 'feeder',
        lastModifiedBy: 'feeder',
        confirmedBy: null,
      });
      await setDoc(doc(adminDb, 'farms', farmId, 'feeders', 'feeder'), {
        farmId,
        name: 'Feeder One',
        active: true,
        accountUid: 'feeder',
      });
    }
  });

  const feeder = dbFor('feeder');
  for (const farmId of readOnlyFarms) {
    await assertFails(
      setDoc(doc(feeder, 'farms', farmId, 'feedings', 'new-draft'), {
        farmId,
        herdGroupId: 'g',
        status: 'draft',
        lines: [],
        feederId: 'feeder',
        createdBy: 'feeder',
        lastModifiedBy: 'feeder',
        confirmedBy: null,
      }),
    );
    await assertFails(
      updateDoc(doc(feeder, 'farms', farmId, 'feedings', 'readonly-draft'), {
        status: 'confirmed',
        confirmedBy: 'feeder',
        lastModifiedBy: 'feeder',
      }),
    );
  }
});

test('analytics events are server-written only', async () => {
  const owner = dbFor('owner');
  await assertFails(setDoc(doc(owner, 'analyticsEvents', 'ev-direct'), {
    uid: 'owner', farmId: 'f1', type: 'feed_created', data: {},
  }));
  await assertFails(setDoc(doc(owner, 'analyticsEvents', 'ev-conversion'), {
    uid: 'owner', farmId: 'f1', type: 'trial_converted', data: {},
  }));
  await assertFails(setDoc(doc(owner, 'analyticsEvents', 'ev-expired'), {
    uid: 'owner', farmId: 'f1', type: 'trial_expired', data: {},
  }));
});

test('a recipe cannot be moved to another farm', async () => {
  const member = dbFor('member');
  await assertFails(updateDoc(doc(member, 'recipes', 'r1'), { farmId: 'f2' }));
});

test('a feeding cannot be moved to another farm', async () => {
  const member = dbFor('member');
  await assertFails(
    updateDoc(doc(member, 'farms', 'f1', 'feedings', 'feeding1'), {
      farmId: 'f2',
      lastModifiedBy: 'member',
    }),
  );
});

test('grace and dormant deny updates and deletes for every lifecycle-gated collection', async () => {
  const farms = ['f-trial-active', 'f-trial-grace', 'f-trial-dormant'];

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    for (const farmId of farms) {
      await setDoc(doc(adminDb, 'farms', farmId, 'groups', 'existing-group'), { name: 'G' });
      await setDoc(doc(adminDb, 'farms', farmId, 'feeders', 'existing-feeder'), {
        farmId,
        name: 'F',
      });
      await setDoc(doc(adminDb, 'farms', farmId, 'feedings', 'existing-feeding-update'), {
        farmId,
        status: 'draft',
        createdBy: 'owner',
        lastModifiedBy: 'owner',
        confirmedBy: null,
      });
      await setDoc(doc(adminDb, 'farms', farmId, 'feedings', 'existing-feeding-delete'), {
        farmId,
        status: 'draft',
        createdBy: 'owner',
        lastModifiedBy: 'owner',
        confirmedBy: null,
      });
      await setDoc(doc(adminDb, 'farms', farmId, 'milkRecords', 'existing-milk'), {
        farmId,
        milkKg: 10,
      });
      await setDoc(doc(adminDb, 'feeds', `existing-feed-${farmId}`), {
        farmId,
        name: 'Feed',
        category: 'forage',
        pricePerKg: 0.1,
        moisturePct: 70,
        isAvailable: true,
        nutrients: {},
      });
      await setDoc(doc(adminDb, 'recipes', `existing-recipe-${farmId}`), {
        farmId,
        name: 'Recipe',
      });
      await setDoc(doc(adminDb, 'recipes', `existing-feed-recipe-${farmId}`), {
        farmId,
        name: 'Recipe with feed lines',
      });
      await setDoc(
        doc(adminDb, 'recipes', `existing-feed-recipe-${farmId}`, 'feeds', 'line1'),
        { feedId: 'feed' },
      );
    }
  });

  const db = dbFor('owner');
  const resources = [
    {
      name: 'group',
      ref: (farmId) => doc(db, 'farms', farmId, 'groups', 'existing-group'),
      update: { name: 'Updated' },
      deleteAfterUpdate: true,
    },
    {
      name: 'feeder',
      ref: (farmId) => doc(db, 'farms', farmId, 'feeders', 'existing-feeder'),
      update: { name: 'Updated' },
      deleteAfterUpdate: true,
    },
    {
      name: 'milk record',
      ref: (farmId) => doc(db, 'farms', farmId, 'milkRecords', 'existing-milk'),
      update: { milkKg: 99 },
      deleteAfterUpdate: true,
    },
    {
      name: 'feed',
      ref: (farmId) => doc(db, 'feeds', `existing-feed-${farmId}`),
      update: { name: 'Updated' },
      deleteAfterUpdate: true,
    },
    {
      name: 'recipe',
      ref: (farmId) => doc(db, 'recipes', `existing-recipe-${farmId}`),
      update: { name: 'Updated' },
      deleteAfterUpdate: true,
    },
    {
      name: 'recipe feed line',
      ref: (farmId) => doc(db, 'recipes', `existing-feed-recipe-${farmId}`, 'feeds', 'line1'),
      update: { feedId: 'updated' },
      deleteAfterUpdate: true,
    },
    {
      name: 'feeding (update path)',
      ref: (farmId) => doc(db, 'farms', farmId, 'feedings', 'existing-feeding-update'),
      update: { status: 'confirmed', confirmedBy: 'owner', lastModifiedBy: 'owner' },
      deleteAfterUpdate: false,
    },
    {
      name: 'feeding (delete path)',
      ref: (farmId) => doc(db, 'farms', farmId, 'feedings', 'existing-feeding-delete'),
      update: null,
      deleteAfterUpdate: true,
    },
  ];

  for (const resource of resources) {
    for (const farmId of farms) {
      if (resource.update) {
        if (farmId === 'f-trial-active') {
          await assertSucceeds(updateDoc(resource.ref(farmId), resource.update));
        } else {
          await assertFails(updateDoc(resource.ref(farmId), resource.update));
        }
      }
      if (resource.deleteAfterUpdate) {
        if (farmId === 'f-trial-active') {
          await assertSucceeds(deleteDoc(resource.ref(farmId)));
        } else {
          await assertFails(deleteDoc(resource.ref(farmId)));
        }
      }
    }
  }
});

test('scenarios read is feature-gated: starter denied, professional allowed', async () => {
  const owner = dbFor('owner');
  await assertFails(getDoc(doc(owner, 'farms', 'f-starter', 'scenarios', 's1')));
  await assertSucceeds(getDoc(doc(owner, 'farms', 'f-professional', 'scenarios', 's1')));
});
