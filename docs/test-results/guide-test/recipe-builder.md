# Recipe builder — page 4

**Status:** PASS with known issues; awaiting review before Recipes.

## Data created

- `GT-Lattazione 60` — 60 animals, 8 golden feeds, 23.1 kg DM, 48.3 kg as fed, €9.885.
- `GT-Asciutta 12` — 12 animals, dry group.
- `GT-Manza 20` — 20 animals, heifer group.
- Scenarios: `GT-Scenario Soia +10%`, `GT-Scenario Mais +2kg`, `GT-Scenario aNDF 34`.

No herd group assigned from the builder; that happens on Groups.

## Fields covered

Recipe name, animal group, number of animals, feed rows (selection, kg as fed, price), Total DM, advanced forage min/max, Calculate, result message, nutrient analysis, scenario changes (price, inclusion, target min/max), Save scenario, Save Recipe. See the Guide FIELDS section for the current wording.

## Tests

| Test | Result |
|---|---|
| Create and save lactating recipe without a herd group | Saved; totals matched golden values |
| Create dry and heifer recipes | Saved |
| Calculate with 0 feeds | Disabled |
| One selected feed with quantity | Disabled |
| Two feeds with quantity | Enabled after BUILDER-001 fix |
| Relaxed result | `Nessuna soluzione esatta…` on saved lactating recipe |
| Optimal result | Widened four target ranges temporarily; `Soluzione ottimale trovata` |
| Infeasible result | Forage min 0.8 > max 0.2; infeasible message shown |
| Nutrient warnings | uNDF, ADF and ratios flagged on reference targets |
| Save scenario price | Saved `GT-Scenario Soia +10%` |
| Save scenario inclusion | Saved `GT-Scenario Mais +2kg` |
| Save scenario target override | Failed without existing farm override; succeeded after temporary aNDF override |
| Save scenario prompt | Native prompt; Save scenario dialog not inline |
| Feeder `/recipes/new` | Redirects to Dashboard |
| Feeder `/recipes/<id>` | Redirects to Dashboard |
| Feeder Dashboard quick actions | Hidden after UX-001 fix |
| Guide | 5 sections; names all fields and status strings |

## Defects and known issues

- **BUILDER-001 (fixed, deployed):** Calculate stayed disabled after selecting feeds because `selectedFeeds` did not recompute when ngModel mutated entries in place. `recalculate()` now re-emits `feedEntries`.
- **TARGET-001 (code fixed, deploy pending):** Reverting one of multiple target overrides left the entry in the map because `clear_target_override` wrote with `merge=True`. Fix + regression test pass (81 backend tests), but function deploy is blocked: the available service account lacks `iam.serviceAccounts.ActAs`. Test override document was cleared via Admin SDK for this pass. Staging still has the old function.
- **SCENARIO-001 (open):** Target-override scenarios are allowed only for nutrients that already have a farm override; otherwise save fails with “Impossibile salvare lo scenario.” Created third scenario after adding a temporary aNDF override. Product decision needed; Guide states the prerequisite.
- **I18N:** Infeasible message previously came from the backend in English in the Italian UI; frontend now uses the localized `RECIPES.INFEASIBLE`.
- Target group switching was additionally verified: dry and heifer each show 6 rows; ADF low override warns and reverts (audit reason `reverted to reference`).

## Guide changes

- Recipe builder FIELDS now covers Calculate prerequisites, result strings, scenario fields, Save scenario prompt, and herd-group behavior.
- Animal count/group-headcount override clarified.
- Scenario target-override prerequisite documented.
- Infeasible text localized.
- `check-i18n` clean (588 keys); 80 Karma, 81 pytest on the fixed branch.
- PDF sync: builder fields, status strings and scenario prerequisite.

## Evidence

- [Lactating result](../test-evidence/guide-test/recipe-builder/lactating-result.webp)
- [Optimal attempt](../test-evidence/guide-test/recipe-builder/optimal-attempt.webp)
- [Infeasible](../test-evidence/guide-test/recipe-builder/infeasible.webp)
- [Scenario panel](../test-evidence/guide-test/recipe-builder/scenario-panel.webp)
- [Builder guide](../test-evidence/guide-test/recipe-builder/builder-guide.webp)

## Approval

Recipe builder pass ready for review; next page is Recipes.

**Open deployment dependency:** TARGET-001 function fix needs a deploy with an account that can act as the App Engine service account.
