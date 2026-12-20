# Scenarios — page 6

**Status:** PASS with open feature gaps; awaiting review before Groups.

## Purpose

Library of saved what-if scenarios with base, snapshot cost, load and delete actions.

## Fields

| Field | Actual behavior |
|---|---|
| Nome | Scenario label |
| Ricetta base | “Builder” for builder-created scenarios |
| Salvato | Snapshot date/time |
| Stato | `computed` |
| Costo | Saved snapshot cost |
| Variato | Always —; not recomputed |
| Checkbox | Marks rows only; no compare/export action |

## Tests

| Test | Result |
|---|---|
| List | 3 scenarios initially |
| Selection | Checked one row → indicator `1 / 20 selezionati`; 20 is the selection cap, not the number of scenarios |
| Compare action | None; no compare/export button |
| Load `GT-Scenario Soia +10%` | `/recipes/new?scenario=<id>`; 8 base feeds and quantities restored |
| Load `GT-Scenario aNDF 34` | Base lines restored; target 34 not visible/applied; scenario changes stay in draft |
| Load after fix | Base result recalculates on load; scenario card appears |
| Delete cancel | Row preserved |
| Delete aNDF | Soft-deleted; initial list stayed stale until refresh (fixed) |
| Delete Mais | Immediate removal after fix; reload confirms |
| Feeder | `/scenarios` redirects to Dashboard |
| Guide | 5 sections; actual Variato/load behavior documented |

## Final state

- `GT-Scenario Soia +10%` remains; aNDF and Mais were deleted as disposal tests.
- Scenario Mais recreation was attempted but did not save; cause not diagnosed. No product defect established from that attempt; load path tested with Soia and aNDF.

## Defects / known issues

- **SCENARIO-003 (open):** Variato/Diverged is never computed; service sets null and list shows —. Root cause: not implemented; see FIX_TICKETS.md.
- **SCENARIO-004 (open):** Loading restores base lines only. Price, inclusion and target changes are kept in the draft but not applied or displayed in the formulator. Base result now recalculates on load.
- **SCENARIO-005 (fixed, deployed):** Deleted scenario stayed visible until refresh; row is now removed immediately.
- **SCENARIO-001:** Target-override scenario requires an existing farm override; confirmed intentional.
- **SCENARIO-002:** UX note for eligible nutrients/open product follow-up.
- **TARGET-001:** Resolved; function deployed after CLI reauth and live-verified with two overrides.
- **Naming prompt:** native `window.prompt`.

## Guide changes

- Variato removed from the Scenarios guide under option (c); gap tracked in FIX_TICKETS.md.
- Load behavior accurately described: base lines restored, changes retained but not applied/displayed.
- Selection checkboxes and no export stated.
- `check-i18n` clean (593 keys); 80 Karma; verify clean.

## Evidence

- [Scenarios list](../test-evidence/guide-test/scenarios/scenarios-list.webp)
- [Loaded scenario base](../test-evidence/guide-test/scenarios/scenario-loaded.webp)
- [After delete](../test-evidence/guide-test/scenarios/scenarios-after-delete.webp)

## Approval

Scenarios pass ready for review; next page is Groups.
