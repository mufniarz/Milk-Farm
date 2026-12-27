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

- Pre-migration backup: `/tmp/milk-farm-pre-plan-migration-backup.json` (localhost only, not committed).
- Added `plan: 'legacy'`, `planStatus: 'active'`, all-feature `featureGrants`, `legacyMigratedAt`, `legacyMigrationId: '2026-12-phase0'` to all four farms.
- Post-migration: **4/4 farms** have a legacy plan; 0 farms without a plan; 4 active legacy farms.
- No farm, owner, feed, recipe or membership was removed or renamed. Migration uses merge writes only.
- The script refuses to run against any project other than `nicola-milk-farm`, aborts if any farm already has a non-legacy plan, and verifies count/missing fields before exiting successfully.

This clears the hard gate before a rule that reads `plan` can deploy.
