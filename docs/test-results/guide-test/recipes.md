# Recipes — page 5

**Status:** PASS with known issues; awaiting review before Scenarios.

## Purpose

Saved ration library: open, duplicate, export and delete recipes; create a new recipe.

## Fields

| Field/action | Meaning |
|---|---|
| Recipe card | Name, animal group, animal count |
| Total dry matter | Saved DM total |
| Total cost | Saved ration cost |
| Total as-fed | Saved kg as fed |
| Open | Loads the recipe into the builder |
| Duplicate | Copies feeds/quantities; appends localized “(copia)” |
| Export Excel | Downloads a single-sheet “Razione” workbook |
| Delete | Removes after confirmation |

## User types

- Owner, farm admin, consultant: full access.
- Feeder: no access; `/recipes` and `/recipes/<id>` redirect to Dashboard (real ID tested).

## Tests

| Test | Result |
|---|---|
| List | 3 recipes: GT-Lattazione 60, GT-Asciutta 12, GT-Manza 20 |
| Open | `/recipes/<id>`; builder loads recipe |
| Duplicate | 4 cards; `GT-Lattazione 60 (copia)`; feeds/quantities/totals preserved |
| Duplicate suffix localization | `(copy)` hardcoded; fixed to localized `(copia)` and deployed |
| Export | `GT-Lattazione 60 copy.xlsx` downloaded |
| XLSX validation | Opened with openpyxl; sheet `Razione`; 44 rows; 8 feeds, totals 48.3 kg as-fed / 23.102 kg DM / €9.885; 60 head; nutrient table |
| Delete duplicate | Removed; original 3 recipes remain |
| Feeder | `/recipes` and `/recipes/<id>` redirect |
| Guide | 5 headings; fields and export content documented |

## Not covered / deferred

- **Empty library:** would require deleting all recipes; not tested to preserve test data.
- **Delete recipe used by active group:** no groups assigned yet; verify on Groups/Recipes when a group references a recipe.
- **Keyboard/Escape menu behaviour:** menu opened and all items used; keyboard-only and Escape not explicitly tested.
- **Animal count vs group head count:** not exercised with a group yet; test after Groups assigns one.
- **Scenario aNDF load after override revert:** test on Scenarios page.
- **Optimal target widening reverted:** confirmed; farm target override document is absent.

## Defects / observations

- Duplicate suffix was hardcoded English `(copy)` in the Italian UI; fixed with localized COPY_SUFFIX.
- Export workbook is valid and contains name, group, feeds, quantities, costs, totals and nutrient targets.
- **TARGET-001** still pending function deploy (IAM); **SCENARIO-001** behavior confirmed intentional for now; UX note added.
- I18N status: optimal/relaxed were already frontend-localized; infeasible fixed in page 4. No other backend status text found.

## Guide changes

- Fields list totals, actions, localized duplicate suffix and export workbook contents.
- Notes that saving/opening here does not assign a group.
- `check-i18n` clean (591 keys); 80 Karma; verify clean.
- PDF sync: Recipes fields/export wording.

## Evidence

- [Recipes Guide](../test-evidence/guide-test/recipes/recipes-guide.webp)
- [After duplicate/delete](../test-evidence/guide-test/recipes/after-duplicate-delete.webp)
- [Exported workbook](../test-evidence/guide-test/recipes/GT-Lattazione-60-copy.xlsx)

## Approval

Recipes pass ready for review; next page is Scenarios.
