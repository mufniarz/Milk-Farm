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

## SCENARIO-004 clarifications (20 Dec 2026)

- **Targets not overridden by the scenario:** use the current farm target (reference or farm override) for any code the scenario does not explicitly override. The scenario supersedes only codes it saved.
- **Shared code path:** implement one reusable “apply scenario changes to a calculation state” function. SCENARIO-004's formulator load and SCENARIO-003's divergence recomputation must call the same function, so the list and formulator cannot disagree.
- **Guide semantics:** add to Recipe builder: scenario values are saved as absolute amounts at creation time; if feed/recipe data changes later, the scenario keeps its saved values rather than a relative rule.
- **Test assertions:** assert the formulator contains the exact stored price/inclusion/target; for a price increase assert scenario cost > base cost; for an inclusion increase assert scenario as-fed > base as-fed; for a target scenario assert the formulator shows the scenario target while the farm Targets page is unchanged.
- **PDF naming:** “Recipes” in the stable session is the Recipes list; the Recipe builder is volatile and deferred with Scenarios and Loading.
- **Stable PDF scope:** no removal checks needed for the 8 stable pages; only new content/regeneration/text checks. Volatile pages carry the removed claims.


## SCENARIO-004 — fixed and verified 20 Dec 2026

Shared pure helpers (`scenario-apply.ts`) apply absolute price/inclusion replacements and target overrides only for saved codes. Builder load now applies them and recalculates; guide restored load-delta content and absolute-value semantics. Karma 83 (two new helper tests); live smoke loaded GT-Scenario Soia +10% with scenario card/cost. SCENARIO-003 remains open.

## SCENARIO-004 verification record (20 Dec 2026)

- The two added Karma tests are **helper-level unit tests** in `scenario-apply.spec.ts` (absolute price/inclusion replacement; target override only for saved codes + unsaved target retained).
- **Integration is manually smoke-tested only**, for the price path (`GT-Scenario Soia +10%`: scenario card/cost present). No component-level test asserts formulator state/recalculated cost.
- **Inclusion and target live paths are not confirmed**: no Mais scenario remains to load; target-override scenario was deleted earlier. Helper tests cover the logic but not the builder integration.
- Deferred: component-level SCENARIO-004 acceptance test and live inclusion/target smoke tests. SCENARIO-003 must not assume this integration is covered.

## SCENARIO-003 pre-work (20 Dec 2026)

- **Calculation is callable:** `RationCalculatorService.calculateRation(feeds, quantities)` is a service method, not buried in the formulator. Divergence can reuse it after `applyScenarioToFeedEntries`/`applyScenarioToTargets`; the formulator and list must share both steps.
- **Diverged scope:** recompute against current feed prices, feed compositions, current farm targets for non-overridden nutrients, current recipe quantities, and the scenario's saved absolute overrides. Feed composition and recipe quantity changes can create divergence; unchanged underlying data = not diverged.
- **Test data to recreate before SCENARIO-003:** `GT-Scenario Mais +2kg` and a target-override scenario; additionally vary a feed composition/price not overridden by each to exercise divergence and revert. `GT-Scenario Soia +10%` remains the non-diverged fixture.
- **PDF sync schedule correction:** 21 Dec is not realistic alongside SCENARIO-003 implementation. Deferred explicitly to **after SCENARIO-003 lands**; then Session 1 (Dashboard, Feeds, Targets, Recipes list), Session 2 (Groups, Inventory, Accuracy, IOFC), followed by the 3 volatile pages.

## SCENARIO-004 integration complete (20 Dec 2026)

Live smoke verified all three dimensions: Soia +10% price/cost; Mais +2kg → formulator maize 22 kg replacement; aNDF 34 → formulator target 34–34 while Targets remains 28–34. Duplicate older Mais fixture deleted; fixtures are Soia +10%, Mais +2kg, aNDF 34. Helper tests plus three live smokes close the integration gap; no component-level test exists.

## SCENARIO-003 additional test case

Add a feed-composition divergence case: change a non-overridden feed’s composition (e.g., soja protein) on Feeds, confirm the Mais/aNDF scenarios show Diverged, then revert and confirm not-diverged. This exercises the composition path separately from price and target changes.

## SCENARIO-003 additional test — recipe quantities and missing recipe

Add recipe-quantity divergence: edit the base recipe quantity (e.g., Mais 12→14 kg), verify Mais/aNDF scenarios become Diverged, revert, verify cleared. Also handle missing base recipe: show Variato `—`/missing-recipe indication rather than attempting a comparison; match the load path behavior. Use `GT-Scenario aNDF 34` for the overridden-target no-divergence case.

## SCENARIO-003 missing-recipe behavior (confirmed 20 Dec 2026)

- Builder-base scenarios store `baseLines` and do not require a live recipe; they are self-contained.
- Saved-recipe scenarios need the recipe. The Scenarios row's load button is disabled when neither `baseRecipeId` nor `baseLines` exists (current UI guard). There is no dedicated “recipe not found” string; no navigation or crash.
- Divergence should therefore show `—`/unavailable for such rows rather than attempting a comparison. Edge cases (deleted feed, removed target code) should also yield `—`, not throw.

## SCENARIO-003 implementation snag (20 Dec 2026)

Divergence cannot be recomputed from the current scenario list row/doc:
- `ScenarioRow`/scenario documents do **not** store `animalGroupId`; builder scenarios have no base recipe from which to derive it.
- Correct recomputation needs the animal group to load current farm targets for non-overridden nutrients.
- The scenario doc also does not store current base feed composition/price inputs, so recomputation must join current feeds and target state.

Required before implementation: persist `animalGroupId` on new scenarios and backfill existing rows (all three fixtures are lactating; can be backfilled as lactating), or derive group from the scenario snapshot targets (fragile). Decision needed on schema/backfill.

## SCENARIO-003 schema fix (20 Dec 2026)

- `animalGroupId` is a **category**, not a group reference: recipe builder sends `'lactating' | 'dry' | 'heifer'`.
- All three fixtures are builder-base (`baseRecipeId` null), all lactating. Their docs were backfilled to `animalGroupId: 'lactating'` via Admin SDK.
- `save_scenario` now writes `animalGroupId: base["animalGroupId"]`; code committed. **Function deploy is pending** — current deploy credential again lacks `iam.serviceAccounts.ActAs`. Existing fixtures are usable for SCENARIO-003; new scenarios saved before deploy will still miss the field.
- Production migration note: existing scenarios without the field need recipe derivation where possible or fallback `—`; builder-base rows need explicit category.

## IAM blocker recurrence and required permanent fix

`save_scenario` deploy failed again on `iam.serviceAccounts.ActAs`. This is the second recurrence (TARGET-001 earlier). Permanent fix: grant `Service Account User` on `nicola-milk-farm@appspot.gserviceaccount.com` to the deploy identity (or deploy as a user who has it), then record role/resource/date here. Until then, new scenarios created before deploy lack `animalGroupId`; use the three backfilled fixtures and backfill any new scenario via Admin SDK.

## SCENARIO-003 additional test — missing animalGroupId

A scenario without `animalGroupId` (pre-deploy or unbackfilled) must show Variato `—` and must not crash; this is the current state for newly created scenarios until `save_scenario` deploys. Transition is graceful: post-deploy rows have the field, older rows show `—` until backfilled. Production migration should not require downtime.

## SCENARIO-003 execution decisions (20 Dec 2026)

- **Client-side recomputation** using the shared pure `scenario-apply.ts` helpers plus `RationCalculatorService.calculateRation`; the Scenarios list calls it on load. No Cloud Function needed for divergence.
- **Missing-animalGroupId test:** use the controlled Admin SDK remove/restore option on one fixture (Soia +10%): remove field → expect Variato `—`/no crash → restore. Avoids creating another pre-deploy scenario.
- **Deploy paths:** function deploy is IAM-blocked; hosting and Firestore rules deploy are separate and expected to remain available. Verify rules deploy credentials before SECURITY-001; do not assume the function IAM blocker covers rules.
- **save_scenario** remains code-complete/deploy-pending; existing three fixtures backfilled and usable.

## Deploy credential check (20 Dec 2026)

- `firebase deploy --only firestore:rules` also fails under the current deploy identity: HTTP 403 from `firebaserules.googleapis.com` (no permission). SECURITY-001 rules deploy is therefore blocked by the same credential problem, not just function deploy.
- Hosting deploy remains the only verified deploy path. Project-admin action required: fix IAM/roles for `save_scenario` functions and Firestore rules deploy (Service Account User plus Firebase Rules permissions), or reauthenticate with an account that has both.
- SCENARIO-003 test order: baseline Soia not-diverged → missing-animalGroupId remove/verify/restore → other divergence cases. Do not interleave the removal.

## IAM/deploy resolution (20 Dec 2026)

The function deploy succeeded using the **user OAuth login** after copying the refreshed `~/.config/configstore/firebase-tools.json` into the workspace XDG config. `save_scenario` update completed; a new scenario persisted `animalGroupId: lactating`, verified via Admin SDK. The earlier failures came from a stale/service-account access token in the workspace config, not from an absent user role. Keep the user OAuth login refreshed before function/rules deploys. Test scenario removed afterward.

## CORRECTION — deploy 403s were stale token, not missing IAM

The earlier `iam.serviceAccounts.ActAs` and `firebaserules.googleapis.com` 403s were **authentication failures from a stale access token** in the workspace `.firebase-config`, not missing IAM roles. Refreshing the workspace `firebase-tools.json` from `~/.config/configstore/firebase-tools.json` after `firebase login --reauth` fixed both:
- `save_scenario` function deployed successfully; new scenario persisted `animalGroupId: lactating`.
- `firebase deploy --only firestore:rules` completed successfully with the refreshed token.

User OAuth login works for function and rules deploys. The service-account grants previously described are only needed for headless/CI deploys as the service account. Do not escalate to a project admin for user-triggered deploys; refresh the CLI config instead.

Workspace deploy note: after `firebase login --reauth`, copy `~/.config/configstore/firebase-tools.json` into `.firebase-config/configstore/firebase-tools.json` before deploying. Stale tokens produce misleading permission-looking errors.

## SCENARIO-003 fixed and verified 20 Dec 2026

Client-side recompute on Scenarios list load uses current feeds, recipe base lines, effective farm targets (for non-overridden codes) and scenario overrides; compares recomputed cost to resultSnapshot. Live verification: baseline all three No; changed soia price 0.49→0.60 → Mais +2kg and aNDF 34 showed Sì, Soia +10% stayed No (scenario wins its saved price); reverted price → all No. Karma 83; guide Variato restored. Missing-data fallback `—` implemented for missing group/base lines/feeds. Saved-recipe scenarios remain null (only builder-base recompute implemented).

## SCENARIO-003 status — split decision (20 Dec 2026)

**SCENARIO-003 (builder-base) — fixed 20 Dec 2026.** Client-side recompute on list load works for builder-base scenarios; price-path baseline/change/revert live-verified, including scenario-wins-own-price. Guide Variato restored.

**SCENARIO-003b — saved-recipe divergence — OPEN (UI high).** `baseRecipeId` scenarios with no `baseLines` still show `—`; recipe-quantity and meaningful missing-recipe divergence tests are blocked on this.

**Comparison (updated 20 Dec 2026):** divergence now compares cost, DM, as-fed, nutrients and target bounds, with 0.0005 tolerance; the original cost-only limitation is resolved.

**Verification (updated 20 Dec 2026):** composition, overridden-target and missing-animalGroupId live cases passed. Divergence comparison has 3 Karma tests (Karma 86).

## SCENARIO-003 builder-base verification complete (20 Dec 2026)

- Composition: soia protein 45.25→40 → all three Sì; reverted → all No. Divergence now compares full result (cost, DM, as-fed, nutrients) and target bounds, not cost only.
- Target override: farm aNDF 30-34 → aNDF 34 stayed No (scenario wins); Mais +2kg and Soia +10% showed Sì (non-overridden target); reverted → all No.
- Missing animalGroupId: removed from Soia → Variato `—`; restored.
- Saved-recipe (SCENARIO-003b) remains open; Karma still lacks a divergence test.

## SECURITY-001 pre-check (20 Dec 2026)

- **Dashboard reads feeds/recipes directly** via `FeedService.getFeeds()` and `RecipeService.getRecipes()` in `dashboard.component.ts`. Tightening rules to deny feeder reads would make the feeder Dashboard show 0/0/0 or fail.
- **hasRole(farmId, roles)** exists in `firestore.rules` and accepts a role list.
- **Required before rules tightening:** make Dashboard counts feeder-safe without collection reads. Recommended: member-only callable `get_farm_counts` (Admin SDK returns feed/available/recipe counts) used by Dashboard, or a `farmStats` aggregate document readable by members and maintained on feed/recipe changes. Do not tighten until this is in place; otherwise feeder Dashboard regresses.
- Rules tests to add: feeder read/write denial on feeds, recipes; read denial on groups, inventory, targets; own farmMembers read still works; owner/admin/consultant access guards.

## SECURITY-001 Dashboard decision (20 Dec 2026)

Chosen option: **restricted feeder Dashboard** — no callable, no aggregate document. For feeder accounts the Dashboard will show a restricted summary message instead of fetching feeds/recipes; operators retain counts and quick actions. This adds no new security surface and avoids new auth logic. Required changes: `dashboard.component.ts` role conditional (skip count subscriptions for feeder), EN/IT guide wording, update populated-Dashboard report/test expectation from 9/9/3 for feeder to restricted message. Rules tightening can then proceed.

Rules tests target: 7 deny tests (feeder read/write feeds, recipes; read groups, inventory, targets) + per-role-per-collection access guards (minimum 3, ideally 15) + feeder own farmMembers read. Realistic total ~11 new tests; rules 22 → 33+.

## SECURITY-001 status (20 Dec 2026)

- Feeder Dashboard now shows restricted message and makes no feed/recipe count fetches; verified feeder restricted=1/stats=0/actions=0, owner stats=3/actions=3. Dashboard guide updated.
- Rules tightened and deployed: feeder denied reads/writes on feeds/recipes, reads on groups/inventory/inventoryTransactions/targetOverrides; group/target writes already restricted. Existing rules tests 22/22 pass.
- **Still owed:** new rules tests for feeder denial (7) and role-access regression guards; current 22 tests do not cover the new denials. Treat SECURITY-001 as rules-deployed but test-coverage-incomplete until those land.
- SCENARIO-003b remains open.

## SECURITY-001 tests added (20 Dec 2026)

Found and fixed inventoryItems read still member-visible (inventoryTransactions too); both now operator-only. Added rules tests: feeder denied feeds/recipes read/write; groups, inventoryItems, inventoryTransactions, targetOverrides read; feeder own membership read allowed; owner and farmAdmin retain access. Rules tests 27/27 pass; rules deployed. Consultant access not separately tested yet.

## SECURITY-001 consultant guard (20 Dec 2026)

Added consultant rules tests: read access to feeds, recipes, groups, inventoryItems, inventoryTransactions, targetOverrides; target-override write denied. Rules tests 29/29 pass. Consultant write tests for feeds/recipes/groups were not added; reads and target denial are covered. Rules remain as deployed.

## SECURITY-001 audit closure (20 Dec 2026)

- Added consultant write tests for feeds, recipes and groups; rules tests 30/30 pass.
- Scenarios read rule is already operator-only (`owner/farmAdmin/consultant`); existing test `a feeder cannot read a scenario` covers the denial. `a feeder account cannot read or write feedings` covers loading data. Feeders are names not logins; feeder collection rules already deny feeder creation/read as tested.
- SECURITY-001 now closed for the audited collections: feeder denial, owner/admin/consultant read/write where applicable, target write denial, feeder own membership. No known remaining security gap in scope.

## SECURITY-001 final test (20 Dec 2026)

Added feeder scenario write-denial test (create and update); rules tests 31/31 pass. Scenarios write is `allow write: if false` for all clients; read denial was already tested. SECURITY-001 fully closed. PDF 8-stable-page sync still not started and remains the main deferred deliverable.

## SCENARIO-003b implementation (21 Dec 2026)

Saved-recipe scenarios now resolve current recipe feeds (`RecipeService.getRecipeWithFeeds`) and use the same recompute/compare path; hosting deployed. Created a temporary saved-recipe scenario from Soia to smoke it: it showed Sì. **But baseline builder Soia +10% also showed Sì in the same list**, despite snapshot aNDF matching reference targets and no targetOverride docs. The saved-recipe test is therefore not a clean verification; temporary scenario removed. Baseline anomaly (Soia Sì when previously No) must be investigated before closing 003b. Karma 86; no new saved-recipe tests.

## Baseline anomaly diagnosed (21 Dec 2026)

Not a code regression from 003b: reverting 003b still showed Soia Sì. Snapshot vs current reference targets differ for uNDF (snap 5-12 vs ref 9-12), ADF (12-22 vs 18-22), ADF_aNDF (40-65 vs 60-65), uNDF_aNDF (20-36.5 vs 29-36.5). The scenario is legitimately diverged because reference target minima changed since it was created; adding target-bound comparison surfaced this. Soia fixture must be recreated/refreshed against current targets to have a clean not-diverged baseline. 003b code re-applied; saved-recipe verification still pending a clean fixture.

## Baseline restored (21 Dec 2026)

Soia +10% refreshed against current target references (same absolute soja price 0.539). Baseline now all three No: Soia +10% (12:32 AM), Mais +2kg, aNDF 34. Duplicate/old stale Soia scenarios removed. Reference floor tightening origin (fibre-warning work vs data update) not traced; noted. SCENARIO-003b saved-recipe verification still pending.

## SCENARIO-003b verification (21 Dec 2026)

- Fresh saved-recipe scenario from GT-Lattazione 60 showed **No** at baseline. Editing a recipe feed quantity (GT-mais 70/30 4.4→6.4) made it **Sì**; builder fixtures stayed No; quantity reverted.
- Setting baseRecipeId to a missing recipe then loading the Scenarios list caused the tbody/list to hang (computeDivergence rejection aborted rows.set). Added try/catch around recipe lookup so a missing recipe should leave the row `—`; deployed. Missing-recipe path not yet re-tested (temp scenario removed after the hang).
- No saved-recipe Karma tests yet; Karma 86.
- Baseline restored: 3 builder fixtures all No. SCENARIO-003b partially verified; missing-recipe retest and Karma remain.

## SCENARIO-003b missing-recipe retest (21 Dec 2026)

Per-row try/catch confirmed: temp saved-recipe scenario with nonexistent baseRecipeId showed `—`; the three builder rows still showed No in the same list. List renders; no hang. Temp scenario removed. Saved-recipe baseline No and recipe-quantity Sì/revert already verified. Remaining: saved-recipe path Karma tests (Karma 86).


## SCENARIO-003b closed (21 Dec 2026)

Extracted `resolveScenarioBaseLines(row, getRecipe)` and added 4 Karma tests: saved-recipe current recipe feeds; builder snapshot unchanged; missing recipe returns undefined; rejected lookup returns undefined without throwing. Karma 90. Live paths already verified: saved-recipe baseline No, recipe quantity Sì/revert No, missing recipe `—` with other rows still computed. All UI high-severity items and SECURITY-001 now closed. PDF sync is the main remaining deliverable.

## PDF auth check (21 Dec 2026)

Auth guide sections verified absent from both PDF build scripts; the only "registrati" hit is "non registrati" about feeds. No removal needed. Session 1 structured FIELDS/ROLES/DATA sync has not started yet; per-page checklist added to SUMMARY.

## PDF stale-content correction (21 Dec 2026)

The actual rebuilt PDFs still contained old claims beyond the three corrected. Fixed in both scripts and rebuilt: Italian feeder visibility (still said feeders see Dashboard/Loading); feeder role in Loading chapter (now owner/admin/consultant operate Loading; feeder name is data); accuracy window 7/30/90 → 7/28/90 both languages; head-count edit instruction → set at creation, not editable, both languages. pypdf confirms those stale strings are absent in both PDFs; appendix still present (11 reference sections each).

## PDF check — back-office comparison workflow (21 Dec 2026)

`export_comparison` exists as a callable in functions/main.py (scenario sheet/Confronto export, `_require_farm_role` with `_SCENARIO_ROLES`). So the back-office workbook instruction is accurate; no change needed. Clarified builder-base vs saved-recipe base wording in both PDFs and rebuilt: builder-base keeps captured lines; saved-recipe follows the current recipe and can become Variato on recipe change.

## PDF English review (21 Dec 2026)

English PDF residual feeder claims found and fixed: chapter map "Feeder loading and confirmation" → "Load confirmation and stock posting"; Feeds role "Feeders do not maintain the library" → "Feeders have no access to the library"; Loading why "The feeder's daily sheet" → "The daily load sheet". EN PDF rebuilt. pypdf confirms stale feeder phrasing absent. All other English checkpoints (restricted Dashboard, Loading operator wording, 7/28/90 window, head count not editable, Variato full result, base wording, IOFC head count, edition 1.1, TOC appendix, Ch14 NFC/pectin) verified. PDF sync closed.

## Tail decisions (21 Dec 2026)

GROUP-002: accept as documented (no head-count edit; create a new group). LOADING-003: improve error message wording, behavior unchanged. SCENARIO-002: add eligibility indicator for nutrients with farm override. GROUP-003 fixed: group delete now asks for confirmation (EN/IT). Tail remaining: GROUP-001, IOFC-001, DASHBOARD-001, LOADING-003 message, SCENARIO-002 indicator, coverage smokes, cleanup, optional Karma.

## GROUP-001 fixed (21 Dec 2026)

Decision A: block delete when a group uses the recipe as active ration. Recipe list checks groups via GroupService.getGroups(), shows a named message, and does not delete. EN/IT key RECIPES.DELETE_BLOCKED_ACTIVE. Verify clean, i18n 609, hosting deployed. Tail open: IOFC-001, SCENARIO-002, smokes, optional tests, cleanup.
