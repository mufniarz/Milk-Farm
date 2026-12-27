#!/usr/bin/env node
/**
 * Phase 0 migration: give every existing farm a legacy plan.
 *
 * Dry run by default. Add --apply to write. The migration is idempotent and
 * only adds plan fields; it never removes data. It refuses to run against a
 * project other than the configured Milk Farm production project.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const PROJECT = 'nicola-milk-farm';
const FEATURES = [
  'feeds', 'recipes', 'formulation', 'targets', 'groups', 'inventory',
  'loading', 'accuracy', 'iofc', 'scenarios', 'exports', 'team',
];
const apply = process.argv.includes('--apply');
const sa = JSON.parse(readFileSync(new URL('../firebase-service-account.json', import.meta.url), 'utf8'));
if (sa.project_id !== PROJECT) {
  console.error(`Refusing: service account project is ${sa.project_id}, expected ${PROJECT}`);
  process.exit(1);
}
if (getApps().length === 0) initializeApp({ credential: cert(sa), projectId: PROJECT });
const db = getFirestore();
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

// `all` is the sentinel used for legacy/enterprise: future features are
// automatically included without another backfill migration.
const grants = () => ({ all: true, ...Object.fromEntries(FEATURES.map((feature) => [feature, true])) });
const summary = (farms) => ({
  total: farms.length,
  withPlan: farms.filter((f) => typeof f.plan === 'string' && f.plan.length > 0).length,
  withoutPlan: farms.filter((f) => !f.plan).length,
  legacy: farms.filter((f) => f.plan === 'legacy').length,
});

const farms = await db.collection('farms').get();
const before = farms.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
console.log('Before:', summary(before));
if (!apply) {
  console.log('Dry run only. Pass --apply to write legacy plans.');
  process.exit(0);
}
console.log('Applying legacy plan migration...');
if (before.length === 0) {
  console.log('No farms found; nothing to migrate.');
  process.exit(0);
}

// Guard: existing fields we must not overwrite.
const conflicting = before.filter((f) => f.plan && f.plan !== 'legacy');
if (conflicting.length) {
  console.error(`Refusing: ${conflicting.length} farm(s) already have a non-legacy plan. No writes made.`);
  process.exit(1);
}

const backupDir = resolve(repoRoot, '.backups');
mkdirSync(backupDir, { recursive: true });
const backupPath = resolve(backupDir, `pre-plan-migration-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
writeFileSync(backupPath, JSON.stringify(before, null, 2));
console.log('Backup written:', backupPath);

let batch = db.batch();
let pending = 0;
let migrated = 0;
for (const farm of before) {
  if (farm.plan === 'legacy' && farm.planStatus === 'active' && farm.featureGrants?.all === true) continue;
  const ref = db.doc(`farms/${farm.id}`);
  const grantsMap = grants();
  // Additive: never change ownerUid, name, or any existing farm field.
  batch.set(ref, {
    plan: 'legacy',
    planStatus: 'active',
    featureGrants: grantsMap,
    legacyMigratedAt: FieldValue.serverTimestamp(),
    legacyMigrationId: '2026-12-phase0',
  }, { merge: true });
  migrated += 1;
  pending += 1;
  if (pending === 400) {
    await batch.commit();
    batch = db.batch();
    pending = 0;
  }
}
if (pending) await batch.commit();

const after = (await db.collection('farms').get()).docs.map((doc) => ({ id: doc.id, ...doc.data() }));
console.log(`Wrote ${migrated} farm(s).`);
console.log('After:', summary(after));
const missing = after.filter((f) => !f.plan || f.planStatus !== 'active' || !f.featureGrants);
if (missing.length) {
  console.error(`Migration incomplete: ${missing.length} farm(s) still lack legacy plan data.`);
  process.exit(1);
}
if (after.length !== before.length) {
  console.error('Farm count changed during migration; investigate before deploying rules.');
  process.exit(1);
}
console.log('Migration verified: every farm has plan=legacy, planStatus=active and featureGrants.');
