# High-severity fix tickets from the guide test pass

## SCENARIO-003 — Variato/Diverged is never computed
**Severity:** High
**Root cause:** Not implemented. `scenario.service.list()` hard-codes `diverged: null`; no recomputation path exists. The list column is therefore display-only.
**Scope:** introduce a server/client recomputation of each scenario against current feed prices, targets, base lines and changes; compare with `resultSnapshot`; surface yes/no without breaking saved snapshots. Or remove the column and the guide mention.
**Guide treatment:** Variato removed from the Scenarios guide under option (c); Known Issues tracks the gap.

## SCENARIO-004 — Loading a scenario does not apply its changes
**Severity:** High
**Root cause:** `loadScenarioFromQuery` restores base lines and calls `ScenarioDraftController.load(changes)`, so the draft model contains the changes. The formulator's target/price/inclusion state and calculation do not read that draft; only the base lines are applied. **Draft has the data; application/display is missing.**
**Scope:** apply the loaded draft to the formulator's working values (feed prices, inclusions, targets) or clearly expose it as a separate scenario run; then calculate and display deltas. Requires product/UX decision on how scenario overrides interact with current farm targets.
**Current behavior:** base lines restored, base recalculated; changes not applied or visualised.
**Guide treatment:** load-delta wording removed under option (c). Base-load statement remains.

## Checkpoint after Loading (page 9)
**Decided: FINISH pages 10–12.** 3 UI-discoverable high-severity (SCENARIO-003, SCENARIO-004, LOADING-001); SECURITY-001 tracked separately. Decision recorded 20 December 2026.

## LOADING-001 — Draft resume creates a duplicate confirmed load
**Severity:** High
**Status:** Fixed and verified live 20 Dec 2026. `selectGroup()` now looks for an existing draft for the same group/date and restores its id, lines, feeder and refusal. Smoke test: GT-Discrepanza 5 draft 37.5 kg, refusal 3 → reload → select group → feeder GT-Mario/refusal 3/3 lines restored → confirmed once.

**Root cause (original):** `selectGroup()` always assigned a new random `feedingId` and rebuilt lines from the active recipe; it did not load an existing draft for that group/date. Reopening the screen and selecting the group starts a fresh form. Confirming then saves a new confirmed record while the original draft remains (observed: GT-Manza confirmed 150 kg + draft 150 kg with refusal 2 on the same date). Refusal/keyed draft data was not carried.
**Scope:** load the existing draft for group/date (or explicitly discard it), restore feeder/refusal/lines and reuse its id when confirming. Add guard against duplicate drafts per group/date.

## Fix-cycle acceptance rule — guide updates travel with fixes

Every fix that changes user-visible behavior must update the in-app Guide (EN + IT) in the same change and deploy it with the fix. SCENARIO-003 must restore a Variato/Diverged description when computed; SCENARIO-004 must restore load-delta content when applied; SCENARIO-005/LOADING-001 already follow this rule. PDF regeneration remains batched separately.

## SCENARIO-004 decision (recorded 20 Dec 2026)

**Target interaction:** option (a) — scenario target wins. On load, the saved scenario target replaces the current farm target for calculation and display; the farm override remains untouched in the Targets page. The builder should label scenario-applied targets.

**Stored change semantics:** all scenario change values are absolute replacements, not arithmetic deltas:
- `feedPrices[feedId]` = replacement €/kg (the “Soia +10%” scenario stores the resulting price).
- `inclusions[feedId]` = replacement total kg as fed (the “Mais +2kg” scenario stores 22, not +2).
- `targetOverrides[code].min/max` = replacement bounds.
The UI may name them +10%/+2kg, but the fix must apply the stored values as replacements.

**Acceptance test (Karma 82):** load a scenario with a price/inclusion/target change; assert the formulator state contains the replacement values and the calculated cost differs from the base in the expected direction. Use GT-Scenario Soia +10% and/or Mais +2kg. Also retest target precedence with a temporary scenario target.

**Guide acceptance:** restore load-delta content in Recipe builder; describe that scenario targets win while loaded and that price/inclusion changes are absolute values shown by the scenario.

## PDF stable sync start

Start date assigned: **21 December 2026** (next business day). First session: Dashboard, Feeds, Targets, Recipes; second: Groups, Inventory, Accuracy, IOFC. Then regenerate EN/IT and text-check. No dependency on SCENARIO fixes.
