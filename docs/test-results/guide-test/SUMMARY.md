# Guide test pass — final summary

Date: 20 December 2026 · Staging `nicola-milk-farm` · 12/12 pages PASS

## Final gates

| Gate | Result |
|---|---|
| `npm run verify` | exit 0, build/verify clean |
| Karma | 90/90 SUCCESS |
| Backend pytest | 81 passed |
| Firestore rules | 31 passed, 0 failed |
| `check-i18n` | 611 keys both locales |

## Findings at a glance

7 defects/changes fixed during the pass; 3 UI high-severity fixed during the fix cycle (LOADING-001, SCENARIO-004, SCENARIO-003 builder-base). Open: **0 UI high-severity, 0 security high-severity**; residual: 2 accepted medium decisions (GROUP-002, SCENARIO-001), 2 accepted coverage smokes (LOADING-002, IOFC-002), 4 manual-only regression gaps (BUILDER-001, UX-001, I18N-001, duplicate suffix), and 1 UX observation (native scenario prompt).

SCENARIO-001 — target-override scenarios require an existing farm override. Confirmed intentional product decision; guide states the prerequisite; not a fix item.

## Defects fixed during the pass

TARGET-001 (multi-override revert), BUILDER-001 (Calculate disabled), UX-001 (feeder quick actions), SCENARIO-005 (stale deleted row), I18N-001 (English infeasible status), duplicate suffix localization, scenario load base recalculation, plus guide/i18n cache-control and role guards.

## High severity status

### Open
None.

### Fixed during fix cycle
- **SCENARIO-003b** — closed 21 Dec 2026; saved-recipe baseline, recipe-quantity divergence and missing-recipe fallback verified; Karma tests added.
- **SCENARIO-003 (builder-base)** — fixed and verified 20 Dec 2026.
- **SECURITY-001** — closed 21 Dec 2026; rules and tests (31 passing).
- **SCENARIO-004** — fixed 20 Dec 2026 (scenario replacements apply on load; helper tests + 3 live smokes).
- **LOADING-001** — fixed and verified live 20 Dec 2026 (draft resume restores feeder/refusal/lines; single confirmed record).

## Medium/low / coverage

Tail fixed: GROUP-001 (block delete active recipe), GROUP-003 (delete confirm), IOFC-001 (banner + dashes), LOADING-003 (clearer message), SCENARIO-002 (eligibility markers), DASHBOARD-001 (loading placeholders). GROUP-002 accepted as documented (head count not editable). Remaining: native scenario naming prompt, optional regression tests for BUILDER-001/UX-001/I18N-001/duplicate suffix, and coverage smokes LOADING-002 (failure queue actions) / IOFC-002 (save default, refresh, trend, role access).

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

The PDF manuals are **partially regenerated**: the three critical prose corrections (feeder scope, scenario load absolute semantics, loading draft restore) are in the rebuilt EN/IT PDFs and pypdf-text-checked. Auth guide sections were verified absent. The structured FIELDS/ROLES/DATA content for the 8 stable pages and 3 volatile pages has not yet been synced — see checklist below. PDF sync closed: structured sync 11/11 pages delivered as a central structured-reference appendix (FIELDS/ROLES/DATA) in EN and IT; pypdf confirms 11 sections and volatile guide content (Variato, absolute values, draft restore). Cross-references from chapters to appendix are not added yet.

| Page | FIELDS | ROLES | DATA |
|---|---|---|---|
| Dashboard | ✓ | ✓ | ✓ |
| Feeds | ✓ | ✓ | ✓ |
| Targets | ✓ | ✓ | ✓ |
| Recipes | ✓ | ✓ | ✓ |
| Groups | ✓ | ✓ | ✓ |
| Inventory | ✓ | ✓ | ✓ |
| Accuracy | ✓ | ✓ | ✓ |
| IOFC | ✓ | ✓ | ✓ |
| Recipe builder | ✓ | ✓ | ✓ |
| Loading | ✓ | ✓ | ✓ |
| Scenarios | ✓ | ✓ | ✓ |


## Fix-cycle status

All high-severity items are closed. **PDF sync is closed** in both languages (edition 1.1). Tail code fixes landed: GROUP-003 delete confirm, LOADING-003 clearer error, DASHBOARD-001 loading placeholders, GROUP-001 delete block, IOFC-001 no-recipe banner + `—` metrics, SCENARIO-002 eligibility markers. GROUP-002 accepted as documented. **Pending: LOADING-002 and IOFC-002 coverage smoke tests; optional Karma tests; cleanup after sign-off.**

## Recommendation

Close the pass. Remaining coverage gaps (LOADING-002 failure-queue actions, IOFC-002 save-default/refresh/trend/role flows) are accepted and documented. Optional Karma tests for BUILDER-001, UX-001, I18N-001 and duplicate suffix are deferred; add them when touching those areas. Cleanup is available on sign-off.

**Signed off:** by user directive “go” on 21 Dec 2026. **Cleanup performed:** 21 Dec 2026 via Firebase Admin SDK (no prior script existed; earlier references were incorrect). Deleted: 9 feeds, 3 recipes, test farm `guide-test-farm` and all subcollections, 4 farm membership docs, 4 user profile docs; 4 test accounts disabled. Post-cleanup checks: no farm, no memberships, no test feeds/recipes/user docs; all four accounts report disabled. Shared staging credential left as-is (shared with other tests).
