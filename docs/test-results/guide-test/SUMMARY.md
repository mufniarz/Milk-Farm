# Guide test pass — final summary

Date: 20 December 2026 · Staging `nicola-milk-farm` · 12/12 pages PASS

## Final gates

| Gate | Result |
|---|---|
| `npm run verify` | exit 0, build/verify clean |
| Karma | 86/86 SUCCESS |
| Backend pytest | 81 passed |
| Firestore rules | 22 passed, 0 failed |
| `check-i18n` | 603 keys both locales |

## Findings at a glance

7 defects/changes fixed during the pass; 3 UI high-severity fixed during the fix cycle (LOADING-001, SCENARIO-004, SCENARIO-003 builder-base). Open: **1 UI high-severity (SCENARIO-003b)**, 1 security high-severity, 5 medium/low, 4 low/nice, 2 coverage gaps, 1 UX observation.

SCENARIO-001 — target-override scenarios require an existing farm override. Confirmed intentional product decision; guide states the prerequisite; not a fix item.

## Defects fixed during the pass

TARGET-001 (multi-override revert), BUILDER-001 (Calculate disabled), UX-001 (feeder quick actions), SCENARIO-005 (stale deleted row), I18N-001 (English infeasible status), duplicate suffix localization, scenario load base recalculation, plus guide/i18n cache-control and role guards.

## High severity status

### Open
- **SCENARIO-003b** — saved-recipe divergence recomputation not implemented (builder-base part fixed and verified 20 Dec 2026: price, composition, target, missing group).
- **SECURITY-001** — feeder SDK rules broader than intended (separate security pass).

### Fixed during fix cycle
- **SCENARIO-003 (builder-base)** — fixed and verified 20 Dec 2026; saved-recipe path split to 003b.
- **SCENARIO-004** — fixed 20 Dec 2026 (scenario replacements apply on load; helper tests + 3 live smokes).
- **LOADING-001** — fixed and verified live 20 Dec 2026 (draft resume restores feeder/refusal/lines; single confirmed record).

## Medium/low / coverage

GROUP-001 dangling recipe reference; GROUP-002 no head-count edit; GROUP-003 no delete confirm; IOFC-001 missing no-recipe signal; LOADING-003 Mark handled design intent; SCENARIO-002 eligible-nutrient UX; native scenario prompt; DASHBOARD-001 load-latency zero state. LOADING-002 (retry/write-off/stale-scan UI) and IOFC-002 (save default, refresh, trend, role access) are fix-cycle smoke-test gaps.

## Regression coverage of pass-time fixes

| Fix/change | Automated coverage | Status |
|---|---|---|
| TARGET-001 multi-override revert | Backend pytest (`test_clear_one_override_keeps_other_overrides`) | Covered |
| BUILDER-001 Calculate enable | None | Manually verified only |
| UX-001 feeder quick actions hidden | None | Manually verified only |
| SCENARIO-005 immediate delete | Karma test `removes the deleted row immediately even if the refresh is stale` | Covered |
| I18N-001 localized infeasible | None | Manually verified only |
| Duplicate suffix `(copia)` | None | Manually verified only |
| Scenario load base recalculation | Helper-level plus 3 live dimension smokes | Price, inclusion and target paths verified live; no component test |
| Cache-control headers | None (config) | Manually verified only |
| Role guards (feeder Dashboard-only) | None in Karma | Manually verified; role audit documents intent |

“Manual only” = verified once during the pass; no automated regression test. SCENARIO-005 is now covered by a Karma test. Scenario load base recalculation is deferred to the SCENARIO-004 retest because the expected behavior changes with that fix. The remaining four (BUILDER-001, UX-001, I18N-001, duplicate suffix) are stable but unprotected; add tests when touching those areas.

## Account access for the fix cycle

The four staging accounts use the existing shared staging test credential, not a newly generated secret. Access is available to the operator through the existing credential store; passwords are not in the repo. No new accounts are required for the fix cycle unless that credential is rotated. Coupling risk: rotating the shared credential for unrelated reasons would break all four accounts simultaneously; keep it stable through the fix cycle or plan account recreation.

## Test farm

Left populated for the fix cycle: 9 feeds, 3 recipes, 3 core groups + 2 temporary IOFC groups (GT-Discrepanza 5, GT-Senza razione), 3 scenarios (Soia +10%, Mais +2kg, aNDF 34), confirmed/draft loads, target/inventory residue documented. Cleanup after the fix cycle and sign-off.

## Remaining deliverable

The PDF manuals have not been regenerated for all guide changes from this pass. They remain at the pre-test-pass edition. Timing: **deferred until after SCENARIO-003 lands**, then sync 8 stable pages and the 3 volatile pages. Stable: Dashboard, Feeds, Targets, Recipes, Groups, Inventory, Accuracy, IOFC. Volatile/deferred: Recipe builder, Loading, Scenarios (their guide content changes with SCENARIO-003/004 and LOADING-001). Scope: 1–2 days per session plus EN/IT regeneration and text checks; remove Variato/load-delta and auth guide sections where applicable. **PDF sync has not started; this is still the remaining release deliverable.**

## Fix-cycle status

SCENARIO-003 (builder-base), SCENARIO-004 and LOADING-001 fixed; **SCENARIO-003b next**; PDF sync deferred until after SCENARIO-003b. Release gate: 8 stable PDF pages + SCENARIO-003 + 3 volatile PDF pages + SECURITY-001/medium/low + cleanup.

## Recommendation

Fix **SCENARIO-003b next**, then security rules, medium/low product gaps and coverage smoke tests. LOADING-001 and SCENARIO-004 are closed. Each fix needs targeted retest on its page.
