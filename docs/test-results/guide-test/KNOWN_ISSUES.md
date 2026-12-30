# Known issues — final state (21 Dec 2026)

> Historical guide-test archive. The current security/authorization audit trail
> is [KNOWN_ISSUES.md](../../../KNOWN_ISSUES.md).

All high-severity UI and security findings are resolved. The only accepted open items are the two coverage smokes (LOADING-002, IOFC-002), the GROUP-002 head-count limitation (accepted as documented), SCENARIO-001 (intended target-override prerequisite), the native prompt UX observation, and manual-only regression gaps. Resolved entries below retain their original ticket text for history; see FIX_TICKETS.md for closure evidence.

# Known issues — guide test run

## [RESOLVED] SECURITY-001 — Feeder SDK access is broader than intended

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

## [RESOLVED] TARGET-001 — Revert of one override leaves other overrides in place

**Severity:** High / data correctness
**Status:** Fixed, deployed 20 Dec 2026, and verified live with two overrides (clear one; other remains; then clear second).
`clear_target_override` used `transaction.set(..., merge=True)`, so removing one nutrient from a multi-override map did not delete it; the audit recorded a clear while the override remained. Fixed to replace the override document without merge. New pytest covers clearing one of two; backend tests 81 passed.
**Impact:** With multiple overrides, Revert appeared to succeed but the nutrient stayed overridden. Staging test data was cleared directly for this pass.

## [ACCEPTED] SCENARIO-001 — Target-override scenarios require an existing farm override

**Severity:** Medium / product decision
**Status:** Open
Saving a scenario with a target override for a nutrient with no current farm override fails with “Impossibile salvare lo scenario.” Backend validation intentionally allows only nutrient codes present in `targetOverrides` (existing test asserts rejection). To create “GT-Scenario aNDF 34”, a temporary farm override for aNDF was added on Targets first; the override was then reverted. This contradicts the builder Guide’s prior implication that any nutrient can be overridden in a scenario. Guide now states the prerequisite; whether to allow any base target code is a product decision.

## [RESOLVED] BUILDER-001 — Calculate stayed disabled after selecting feeds

**Severity:** High / blocking new recipes
**Status:** Fixed in frontend and deployed.
`selectedFeeds` was a computed over a signal whose entry objects were mutated in place by `ngModel`, so the signal did not recompute. Selecting two feeds with quantities left Calculate disabled. `recalculate()` now re-emits `feedEntries`; verified 0 feeds disabled, 1 feed disabled, 2 feeds with quantity enabled.

## [RESOLVED] UX-001 — Feeder saw Dashboard quick actions

**Severity:** Low
**Status:** Fixed in frontend and deployed.
Quick actions were visible to feeder accounts and redirected on click. Quick actions are now hidden when the role cannot operate.

## [RESOLVED] SCENARIO-002 — Scenario target-override UX is not self-explanatory

**Severity:** Nice-to-have
**Status:** Open
The builder does not tell the user which nutrients are eligible for a scenario target override (only those with an existing farm override). Consider showing eligible nutrients or prompting to create the farm override first. Current guide states the prerequisite.

## DECISION-001 — TARGET-001 deployment remains blocked

Resolved: Firebase CLI reauthenticated; `clear_target_override` deployed successfully and live-verified.


## [RESOLVED] SCENARIO-003 — Variato/Diverged column is never computed

**Severity:** High / feature gap
**Status:** Open
`scenario.service.list()` always sets `diverged: null`; the list shows — for every scenario. The Guide now states the column is not computed in this edition. Implement recomputation or relabel/remove the column.

## [RESOLVED] SCENARIO-004 — Loading a scenario does not apply its changes

**Severity:** High / feature gap
**Status:** Open; base result now recalculated on load
Loading restores base lines/quantities only. Scenario price, inclusion and target changes are loaded into the draft but not applied or displayed in the formulator. `GT-Scenario Soia +10%` showed base quantities; `GT-Scenario aNDF 34` showed base and current targets. Guide updated to state this actual behavior.

## [RESOLVED] SCENARIO-005 — Deleted scenario stayed in list until refresh

**Severity:** Low
**Status:** Fixed and deployed.
The row remained for several seconds after successful soft delete. The component now removes it optimistically after refresh; verified immediate removal and persistence after reload.

## [RESOLVED] GROUP-001 — Deleting an active recipe leaves a dangling group reference

**Severity:** Medium
**Status:** Open
Deleting `GT-Manza 20 (copia)` while `GT-Temp` used it as active recipe left the group row with an empty active-recipe selector. No warning or reassignment prompt. Guide now warns to reassign/clear before deleting.

## [ACCEPTED] GROUP-002 — Head count cannot be edited after group creation

**Severity:** Medium
**Status:** Open / product gap
Groups can only be created and deleted; the only row edit is active recipe. Head count is set at creation and cannot be changed. Guide corrected. The Recipe builder's “group head count overrides” claim cannot be fully verified economically until this is addressed or tested via IOFC with a fixed group count.

## [RESOLVED] GROUP-003 — Group delete has no confirmation

**Severity:** Low
**Status:** Open
Trash icon deletes directly; no confirm dialog. Guide states this.

## [ACCEPTED] LOADING-002 — Failure-queue UI coverage gap

**Severity:** Coverage gap / Medium
**Status:** Open for fix-cycle smoke test
Acknowledge action verified. Retry single, Retry all, Write off and stale-scan banner were not exercised. Backend handlers pass 81 tests; role gating verified (owner/admin actions, consultant none). Plan an emulator/UI smoke test in the fix cycle.

## [RESOLVED] LOADING-003 — Confirm design intent for Mark handled rejection

**Severity:** Product decision / Low
**Status:** Open
"Mark handled" rejects with “Operazione non riuscita” when no post-failure inventory adjustment exists. Tester read: intentional correction-then-handle validation. Confirm design intent before describing the flow in the Guide; if intended, document the two-step sequence.

## [RESOLVED] IOFC-001 — No active recipe lacks a dedicated signal

**Severity:** Medium
**Status:** Open
GT-Senza razione (no active recipe) has no feed cost; the page shows generic “no confirmed load”/empty messages rather than explicitly saying the group has no active recipe. Guide states the limitation; consider a dedicated banner.

## [ACCEPTED] IOFC-002 — Coverage gaps on save-default, refresh, trend and role access

**Severity:** Coverage gap / Medium
**Status:** Open for fix-cycle smoke test
Not exercised: Save default price, Refresh snapshot after a confirmed load, 7-day trend (only one lactating record), admin/consultant IOFC access (inferred from Accuracy), draft-vs-confirmed residue comparison. Guide describes these; verification deferred.

## [RESOLVED] DASHBOARD-001 — Initial count-card load latency and zero state

**Severity:** Low / UX observation
**Status:** Open for investigation
One populated Dashboard run showed 0/0/0 at 3.5 s and correct 9/9/3 after ~9 s; feeder populated faster. Not a data defect. Follow-up: is a loading indicator shown, is 9 s cold-cache only, and could the zero state be mistaken for an empty farm?


## [RESOLVED] LOADING-001 — resolved

Draft resume fixed and verified live: saved draft with refusal 3 for GT-Discrepanza 5, reload, group select restored feeder/refusal/lines and confirmation produced a single confirmed record.

## LOADING-004 — Headless smoke-test selector timing

Not a product defect. The first LOADING-001 retest timed out opening the group selector; manual diagnosis showed options load normally. Retried with longer waits and verified. Future headless fix-cycle smoke tests should use adequate selector timeouts rather than assuming flake.

## Accepted coverage gaps at close (21 Dec 2026)

- LOADING-002: failure-queue actions (retry single/all, write off, mark handled, acknowledge; stale-scan banner) not exercised through the UI. Underlying failure/retry tests pass; treat as a future smoke.
- IOFC-002: save default price, refresh snapshot, 7-day trend seed and role access not exercised in this pass; single-button/chart flows remain a future smoke.
- Native window.prompt for scenario naming remains a known UX observation, not a defect.
- Manual-only regression coverage: BUILDER-001, UX-001, I18N-001, duplicate suffix localization were verified during the pass but have no automated tests; add Karma tests when next touching those areas.
