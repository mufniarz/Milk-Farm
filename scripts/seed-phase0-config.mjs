#!/usr/bin/env node
/**
 * Phase 0 configuration seed: system/featureFlags and system/planCatalog.
 * Dry run by default. Add --apply to write. Guarded to nicola-milk-farm.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { initializeApp, cert, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const PROJECT = 'nicola-milk-farm';
const apply = process.argv.includes('--apply');
const sa = JSON.parse(readFileSync(new URL('../firebase-service-account.json', import.meta.url), 'utf8'));
if (sa.project_id !== PROJECT) { console.error('Refusing: wrong project ' + sa.project_id); process.exit(1); }
if (getApps().length === 0) initializeApp({ credential: cert(sa), projectId: PROJECT });
const db = getFirestore();

const FLAGS = {
  phase1Trial: false,
  phase2Billing: false,
  phase3Members: false,
  phase5Onboarding: false,
  phase5PricingPage: false,
  phase5Acquisition: false,
  version: 1,
  updatedAt: FieldValue.serverTimestamp(),
};

const starter = ['feeds','recipes','formulation','targets','groups','inventory','loading','iofc','team'];
const professional = [...starter, 'accuracy', 'scenarios', 'exports'];
const allFeatures = ['all'];
const catalog = {
  trial: { features: professional, trialDays: 14, seatLimit: 10, stripePriceId: null, stripePriceIdAnnual: null },
  starter: { features: starter, price: 39, priceAnnual: 390, seatLimit: 3, stripePriceId: null, stripePriceIdAnnual: null },
  professional: { features: professional, price: 89, priceAnnual: 890, seatLimit: 10, stripePriceId: null, stripePriceIdAnnual: null },
  enterprise: { features: allFeatures, price: 199, priceAnnual: 1990, seatLimit: null, manualBilling: true, stripePriceId: null, stripePriceIdAnnual: null },
  legacy: { features: allFeatures, seatLimit: null, manualBilling: true, stripePriceId: null, stripePriceIdAnnual: null },
  version: 1,
  updatedAt: FieldValue.serverTimestamp(),
};

console.log('Feature flags:', JSON.stringify({...FLAGS, updatedAt: 'serverTimestamp'}));
console.log('Catalog plans:', Object.keys(catalog).filter(k => k !== 'version' && k !== 'updatedAt'));
if (!apply) { console.log('Dry run only. Pass --apply to write system/featureFlags and system/planCatalog.'); process.exit(0); }
await db.doc('system/featureFlags').set(FLAGS, { merge: true });
await db.doc('system/planCatalog').set(catalog, { merge: true });
console.log('Wrote system/featureFlags and system/planCatalog.');
process.exit(0);
