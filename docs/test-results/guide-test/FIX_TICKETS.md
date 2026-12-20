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
Review cumulative high-severity findings and fix scope before deciding whether to finish pages 10–12 unchanged or plan a fix cycle. Record the count in the test index.
