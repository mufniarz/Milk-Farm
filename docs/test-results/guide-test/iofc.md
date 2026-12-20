# IOFC — page 11

**Status:** PASS with coverage gaps; awaiting review before populated Dashboard.

## Tests

| Test | Result |
|---|---|
| Lactating group, 1,800 kg at €0.55/kg | Revenue €990.00; feed cost €593.10; IOFC/day €396.90; IOFC/cow €6.62; milk/cow 30.0 kg; feed cost/kg €0.330 |
| Save milk record | Saved; trend row 2026-12-20 1,800 kg €6.62 |
| Group head count override | GT-Discrepanza 5 (5 head) using 20-animal recipe: feed cost €6.38 = 5 × recipe cost; IOFC €76.13 / €15.23 per cow → **group head count used** |
| No active recipe | GT-Senza razione: no cost/IOFC; shows no confirmed-load/empty messages. No explicit “missing recipe” label (IOFC-001) |
| Dry group | Excluded with dry-group banner |
| Feeder | `/iofc` denied (redirect) |
| Guide | 5 sections; head count override and no-recipe limitation documented |
| Save default price | Not exercised |
| Snapshot refresh | Not exercised |
| 7-day trend | Only one milk record for lactating; trend not demonstrated |
| Admin/consultant | Not separately tested on IOFC (same canView pattern as Accuracy, where both passed) |
| Draft vs confirmed | IOFC reads confirmed loads; LOADING-001 draft/confirmed residue not specifically compared |

## Defects / gaps

- **IOFC-001 (Medium):** a group with no active recipe has no cost, but the page does not show a dedicated “no active recipe” message; it shows the generic no-confirmed-load/empty states. Guide says no reliable IOFC; product may want a clearer signal.
- Head-count override claim verified.
- No crash with negative inventory.
- Save default price, snapshot refresh, 7-day trend (needs 7 daily records) and admin/consultant access are coverage gaps.

## Guide changes

- Added milk/cow formula, head-count override statement and no-recipe limitation.
- `check-i18n` clean (602 keys); 80 Karma; verify clean.

## Evidence

- [IOFC lactating](../test-evidence/guide-test/iofc/iofc-lattazione.webp)

## Approval

IOFC pass ready for review; next is populated Dashboard.
