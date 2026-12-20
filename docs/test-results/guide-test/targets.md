# Targets — page 3

**Status:** PASS; awaiting review before Recipe builder.

## Purpose

View workbook reference target ranges, compare the farm's ranges, and apply a documented override for the active animal group.

## Fields

| Field | Meaning |
|---|---|
| Animal group | Lactating, dry or heifer target set |
| Nutrient | Target nutrient or fibre ratio |
| Reference range | Read-only workbook values |
| Farm min / max | Editable by owner/admin; current farm range |
| Reason | Required explanation, at least 10 characters |
| Save | Stores override |
| Revert | Returns the nutrient to reference |
| Fibre warning | Advisory icon when a fibre minimum is below the reference floor |

## User types

- Owner, farm admin: edit all target rows; inputs and Save visible.
- Consultant: read-only; no inputs or Save buttons; hint says only owner/admin can change targets. Reason displays instead of inputs; Revert hidden.
- Feeder: no access; `/targets` redirects to Dashboard (UI check; SECURITY-001 applies to SDK rules).

## Data

- Tested on lactating group, `aNDF` row (reference 28–34).
- Temporary override 30–34 with reason “Allineamento con la razione test”; saved and survived reload.
- Temporary low override 20–34 with reason “Test avviso fibra sotto minimo”; fibre warning appeared.
- Reverted to reference; final override absent.
- Audit: 7 `aNDF` entries — sets and clears — with `actorUid`, `actorEmail`, `at`, `before`, `after`, action. Audit history is server-side and not shown in the UI.

## Tests

| Test | Result |
|---|---|
| Load 17 target rows, lactating | Pass |
| Short reason `<10` | Blocked; snackbar “Inserisci una motivazione di almeno 10 caratteri.” |
| Valid override | Saved; edit icon and Revert appear; survives reload |
| Farm min/max values | 30 / 34 accepted |
| Fibre warning | Advisory warning icon on low aNDF; save still succeeds |
| Revert | Removes override; warning gone; audit clear entry; `reason` is `reverted to reference` |
| Audit verification | Admin SDK query on `farms/guide-test-farm/auditLog` |
| Audit trail | Server entries show actor, time, before/after, reason |
| Owner edit | Inputs and Save on all rows |
| Farm admin edit | 34 inputs, 17 Save buttons |
| Consultant | 0 inputs, 0 Save buttons; read-only role hint; reason shown |
| Feeder | `/targets` redirects to Dashboard |
| Guide sections | 5 headings; Fields/Roles/Data present |
| Dry targets | 6 rows |
| Heifer targets | 6 rows |
| ADF low override | Fibre warning; reverted |

## Defects / observations

- No functional defect.
- UI validation and server validation both require at least 10 characters; UI blocks before submitting, server independently enforces it.
- Fibre warning is advisory: it does not block Save. It triggers when a fibre minimum is below the reference minimum on the current edit.
- Audit history has no UI; the Guide states it is server-side only. The report records the stored field names.
- Override was reverted; final state is reference.

## Guide changes

- Reference range now explicitly read-only; farm min/max explicitly editable only for owner/admin.
- Reason length and Save blocking documented.
- Fibre warning described as advisory.
- Audit entry and no on-page audit history documented.
- Feeder no access.
- Feeds derived formulas added: NFC, pectins, hemicellulose and ratios.
- `check-i18n` clean; 80 Karma tests pass.
- PDF sync: Targets reference/read-only wording, audit, and fibre advisory need updating.

## Evidence

- [Override + fibre warning](../test-evidence/guide-test/targets/override-warning.webp)
- [After revert](../test-evidence/guide-test/targets/after-revert.webp)
- [Consultant read-only](../test-evidence/guide-test/targets/consultant-readonly.webp)
- [Targets Guide](../test-evidence/guide-test/targets/targets-guide.webp)

## Approval

Targets pass ready for review; next page is Recipe builder.
