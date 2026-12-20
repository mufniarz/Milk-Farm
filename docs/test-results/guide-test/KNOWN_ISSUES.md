# Known issues — guide test run

## SECURITY-001 — Feeder SDK access is broader than intended

**Severity:** Security / High
**Status:** Open — separate security pass; UI guards implemented 20 Dec 2026
**Affected:** Feeds, Recipes, Groups, Inventory, Targets

Firestore rules currently allow a feeder-role member to read these collections;
Feeds and Recipes also allow writes. Intended access is owner, farm admin and
consultant only. The sidebar/route guard now blocks the UI path: feeder sees
Dashboard only and direct URLs redirect. A valid feeder token can still read or
write through the SDK until rules are changed.

**Follow-up:** tighten rules to `hasRole(farmId, ['owner','farmAdmin','consultant'])`
for these reads/writes; add rules tests; review as a security change.

**Do not claim:** “feeder cannot access Feeds” as a security fact. Test reports
must say “verified via UI; rules still permit SDK access pending SECURITY-001.”
