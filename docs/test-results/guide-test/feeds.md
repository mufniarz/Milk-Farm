# Feeds — page 2

**Status:** PASS; awaiting review before Targets.

## Purpose

The feed library: composition, price, moisture and availability used by recipes and the optimiser.

## Fields

| Field | Meaning |
|---|---|
| Name | Feed name shown in lists, recipes and analysis |
| Category | Forage or concentrate |
| Protein / starch / aNDF | Quick-comparison values on a dry-matter basis |
| Price | € per kg as fed |
| Moisture | Water content as fed |
| Available | Whether the optimiser may use the feed |
| Analysis | Read-only 14-row profile: 9 measured + 5 derived nutrients |
| Measured nutrients | Protein, fat, starch, sugars, ash, aNDF, uNDF, ADF, ADL — % DM |
| Derived nutrients | NFC, pectins, hemicellulose, ADF/aNDF, uNDF/aNDF |
| Missing | —; a measured zero shows 0.00 |

## User types

- Owner, farm admin, consultant: view and edit.
- Feeder: no access — sidebar hidden; direct `/feeds` redirects to Dashboard (UI check; see SECURITY-001 for SDK rules).

## Data

- Imported 8 golden feeds via CSV: maize silage, wheat silage, dry hay, soy 70/30, maize 70/30, Enzian nucleus, molasses, Milk Life Progeo.
- Added `GT-Foraggio incompleto` with protein 12, moisture 50, price 0.20 and no other nutrients.
- Added and deleted `GT-Da eliminare` as the disposable row.
- Final library: 9 feeds, 9 available.

## Tests

| Test | Result |
|---|---|
| Import 8-row CSV via UI | 8 rows; snackbar “8 alimenti importati con successo” |
| List after import | 8 rows, key columns populated |
| Add incomplete feed | 9 rows; protein 12, starch and aNDF show — |
| Complete analysis (maize silage) | 14 rows; NFC 40.73, ADF/aNDF 63.40, uNDF/aNDF 23.12 |
| Incomplete analysis | 9 measured + 5 derived; missing shows —, protein 12.00 |
| Missing vs zero | dry hay starch `0`, incomplete starch `—` |
| Edit incomplete, save without filling blanks | blanks remain blank; list still — |
| Search `soia` | 1 row |
| Category Forage | 4 rows |
| Sort protein ascending | first row protein 7.04 |
| Availability toggle | true → false → true |
| Add and delete disposable feed | 10 rows → 9 rows |
| Owner / admin / consultant access | all open Feeds and see the Guide |
| Feeder sidebar / direct URL | Dashboard only; `/feeds` redirects |
| Guide sections | 5 headings; measured/derived fields and feeder no-access present |

## Defects / observations

- No functional defect in Feeds.
- Guide initially described feeder as able to view Feeds; corrected to no access before deployment.
- i18n cache issue fixed before this page (SECURITY-001 unrelated and still open).
- `uNDF` seed value for maize silage is 10.35 and aNDF 44.76; displayed ratio 23.12. The earlier hand estimate 23.13 was rounding, not a defect.

## Guide changes

- Fields now names all measured and derived nutrients.
- Missing vs zero rule added.
- Example changed to maize silage 77% moisture / 7% protein.
- Feeder role explicitly no access; all other page ROLES corrected in the same copy pass (Loading feeder wording corrected; revisit at page 9).
- PDF sync: Feeds field list and role wording need updating at final sync.

## Evidence

- [Imported list](../test-evidence/guide-test/feeds/imported.webp)
- [Incomplete analysis](../test-evidence/guide-test/feeds/incomplete-analysis.webp)
- [After tests](../test-evidence/guide-test/feeds/after-tests.webp)
- [Feeds Guide](../test-evidence/guide-test/feeds/feeds-guide.webp)

## Approval

Feeds pass ready for review; next page is Targets.
