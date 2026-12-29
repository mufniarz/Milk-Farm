#!/usr/bin/env node
// Idempotently create the RationProfit test-mode Stripe catalog.
// Usage: STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup-catalog.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const key = process.env.STRIPE_SECRET_KEY;
if (!key) {
  console.error('STRIPE_SECRET_KEY is required');
  process.exit(1);
}
if (!key.startsWith('sk_test_')) {
  console.error('Refusing to run with a non-test key. Only sk_test_... is allowed.');
  process.exit(1);
}

const API = 'https://api.stripe.com/v1';

async function call(method, pathname, params) {
  const body = params ? new URLSearchParams(params).toString() : undefined;
  const res = await fetch(API + pathname, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(`${method} ${pathname} -> ${res.status}: ${JSON.stringify(json.error || json)}`);
  }
  return json;
}

const TIERS = [
  { tier: 'starter', label: 'Starter', monthly: 3900, annual: 39000 },
  { tier: 'professional', label: 'Professional', monthly: 8900, annual: 89000 },
];

function lookupKey(tier, cycle) {
  return `rationprofit_${tier}_${cycle}`;
}

async function ensureProduct(tier, label) {
  const list = await call('GET', '/products?limit=100&active=true');
  const existing = list.data.find((p) => p.metadata?.app === 'rationprofit' && p.metadata?.tier === tier);
  if (existing) return existing;
  return call('POST', '/products', {
    name: `RationProfit ${label}`,
    description: `RationProfit ${label} plan — dairy ration and margin balancing`,
    'metadata[app]': 'rationprofit',
    'metadata[tier]': tier,
  });
}

async function ensurePrice(productId, tier, cycle, unitAmount) {
  const lk = lookupKey(tier, cycle);
  const list = await call('GET', `/prices?product=${encodeURIComponent(productId)}&limit=100&active=true`);
  const existing = list.data.find((p) => p.lookup_key === lk);
  if (existing) return existing;
  return call('POST', '/prices', {
    product: productId,
    currency: 'usd',
    unit_amount: String(unitAmount),
    'recurring[interval]': cycle === 'monthly' ? 'month' : 'year',
    lookup_key: lk,
    nickname: `${tier} ${cycle}`,
    'metadata[app]': 'rationprofit',
    'metadata[tier]': tier,
    'metadata[cycle]': cycle,
    'currency_options[eur][unit_amount]': String(unitAmount),
  });
}

const catalog = {
  app: 'rationprofit',
  mode: key.startsWith('sk_test_') ? 'test' : 'live',
  products: {},
  prices: {},
};

for (const { tier, label, monthly, annual } of TIERS) {
  const product = await ensureProduct(tier, label);
  const m = await ensurePrice(product.id, tier, 'monthly', monthly);
  const a = await ensurePrice(product.id, tier, 'annual', annual);
  catalog.products[tier] = product.id;
  catalog.prices[tier] = { monthly: m.id, annual: a.id };
  console.log(`${label}: product=${product.id} monthly=${m.id} annual=${a.id}`);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'functions', 'stripe-catalog.test.json');
fs.writeFileSync(out, JSON.stringify(catalog, null, 2) + '\n');
console.log('wrote', out);
