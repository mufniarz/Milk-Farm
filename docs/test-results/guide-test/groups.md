# Groups — page 7

**Status:** PASS with known issues; awaiting review before Inventory.

## Purpose

Create herd groups, set their head count and active ration, and manage group membership.

## Fields

| Field | Behavior |
|---|---|
| Group name | Group label |
| Nutrient category | Lactating / dry / heifer, chosen at creation |
| Head count | Set at creation; not editable on this page |
| Active recipe | Row dropdown; one active recipe; None clears |
| Delete | Removes group directly; no confirm |

## Tests

| Test | Result |
|---|---|
| Create 3 groups | GT-Lattazione 60 / GT-Asciutta 12 / GT-Manza 20 |
| Active recipe at creation | Assigned and shown |
| Inline active recipe change | Changed GT-Lattazione to GT-Asciutta 12 and back; persisted |
| Head count editing after creation | No input/control exists (GROUP-002) |
| Recipe animal count vs group head count | GT-Temp (5 head) with a 20-animal recipe showed head count 5; economic override still to verify in IOFC |
| No active recipe | GT-Senza razione created with no recipe; row showed blank active recipe |
| Delete active recipe | Copy deleted; temp group row's active recipe became blank, no warning (GROUP-001) |
| Delete group | Direct removal; no confirmation (GROUP-003) |
| Owner / admin / consultant | Create and assign controls present |
| Feeder | `/groups` redirects to Dashboard |
| Guide | 5 sections; actual edit limitation described |

Final groups: GT-Lattazione, GT-Asciutta, GT-Manza. Temporary groups and recipe copy were removed.

## Known issues

- **GROUP-001:** deleting a recipe used as active ration leaves a dangling reference/blank selector.
- **GROUP-002:** head count cannot be edited after creation; guide corrected.
- **GROUP-003:** group delete has no confirmation.
- Recipe animal-count override only partially verified; the group head count is not editable, and IOFC confirmation follows on page 11.

## Guide changes

- Head count set at creation, not editable; create a new group to change.
- Category fixed at creation.
- Active recipe inline assignment; one active recipe.
- Delete has no confirm; deleting active recipe leaves blank.
- Feeder no access.
- `check-i18n` clean (595 keys); 80 Karma; verify clean.

## Evidence

- [Groups list](../test-evidence/guide-test/groups/groups-list.webp)
- [Groups guide](../test-evidence/guide-test/groups/groups-guide.webp)

## Approval

Groups pass ready for review; next page is Inventory.
