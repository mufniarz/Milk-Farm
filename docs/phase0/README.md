# Phase 0 — preflight report

Date: 27 December 2026 · Project `nicola-milk-farm` (service-account read)

## Farm audit (before migration)

| Item | Count |
|---|---:|
| Farms | 4 |
| Farms with an existing `plan` | 0 |
| Farms without `plan` | 4 |
| Farm memberships | 4 |
| Memberships by role | owner 4 |
| Memberships by status | active 4 |
| `system` documents present | `feedingRetryScan` only |

No farm had a non-legacy plan. The four farms are the existing data-preserving candidates for the `legacy` plan. Farm names and owner details are omitted from this report to keep it PII-free; they remain in Firestore and the pre-migration backup.

## Migration applied

Command: `node scripts/migrate-farm-plans.mjs --apply`

- Pre-migration backup: `.backups/2026-12-27-pre-plan-migration.json` (gitignored, durable on this machine; still private). The migration script also writes a timestamped copy under `.backups/` before any apply.
- Added `plan: 'legacy'`, `planStatus: 'active'`, `featureGrants` with both explicit feature booleans and the legacy sentinel `{ all: true }`, `legacyMigratedAt`, `legacyMigrationId: '2026-12-phase0'` to all four farms.
- The sentinel is deliberate: legacy farms automatically receive future features without another backfill migration. `all: true` plus explicit keys is the rule helper contract.
- Post-migration: **4/4 farms** have a legacy plan; 0 farms without a plan; 4 active legacy farms.
- No farm, owner, feed, recipe or membership was removed or renamed. Migration uses merge writes only.
- The script refuses to run against any project other than `nicola-milk-farm`, aborts if any farm already has a non-legacy plan, and verifies count/missing fields before exiting successfully.

This clears the hard gate before a rule that reads `plan` can deploy.


## Identity and deployment confirmation

- Owner confirmed on 27 Dec 2026 that the existing farms are mainly test data and there should be no live users at the moment.
- All 4 farms are in the single configured shared Firebase project `nicola-milk-farm`. No other Firebase project is configured in this repository; no external dedicated deployments were found in that scope.
- No farm is treated as a paying customer for migration purposes; all are `legacy` with full grants, and no billing relationship is assumed.
- Post-rerun check: 4/4 farms legacy, 4/4 have `featureGrants.all === true`.

## Feature flags and plan catalog seeded (27 Dec 2026)

`node scripts/seed-phase0-config.mjs --apply` wrote:

- `system/featureFlags`: `phase1Trial`, `phase2Billing`, `phase3Members`, `phase5Onboarding`, `phase5PricingPage`, `phase5Acquisition` all `false`; `version: 1`.
- `system/planCatalog`: trial (14 days, Professional features, 10 seats), starter (€39/€390, 3 seats), professional (€89/€890, 10 seats), enterprise (€199/€1,990, manual billing, unlimited), legacy (all features, no billing). All Stripe price IDs are null until Phase 2. Initial feature keys: feeds, recipes, formulation, targets, groups, inventory, loading, iofc, team; professional adds accuracy, scenarios, exports; enterprise/legacy use the `all` sentinel. Pricing remains subject to owner confirmation.
- `firestore.rules` now has `hasFeature(farmId, feature)` with `grants.all == true || grants[feature] == true`. It is groundwork only: existing collection rules are not feature-gated until the Phase 1 signup refactor gives new farms a plan. Existing legacy farms already have all grants.
- Rules test fixtures `farms/f1` and `f2` now include legacy plan fields. Existing 31 rules tests still pass.
