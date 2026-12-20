# Loading — page 9

**Status:** PASS with one new high-severity defect; checkpoint: **FINISH** remaining pages per threshold.

## Data / actions

- Feeder `GT-Mario` added.
- GT-Lattazione confirmed 2,898 kg called; overdraw acknowledgement required; confirmed.
- GT-Manza draft saved with refusal 2, then confirmed after reload — created a second record and left the draft (LOADING-001).
- GT-Asciutta with GT-soia untracked: skip banner shown; confirmed; rebuilt soia item and posted skipped consumption.
- Inventory went negative for several feeds after confirmed overdraw loads.

## Tests

| Test | Result |
|---|---|
| Add feeder | GT-Mario created |
| Overdraw banner + acknowledgement | Shown; acknowledgement required by save path; confirmed |
| Confirm load | Posts tracked feeds; recent record `CONFIRMED` |
| Daily block | Second confirmation for GT-Manza disabled |
| Draft save | `DRAFT` row; refusal 2 stored |
| Reload + select group | Starts fresh form; draft not restored |
| Confirm after reload | Creates a second confirmed record; draft remains (LOADING-001) |
| Untracked feed | GT-soia banner; load confirmed with skipped line |
| Post skipped loads | Available; posted lines and reconciled stock |
| Negative stock | Displayed as “sotto zero di … kg” |
| Feeder access | Denied by route guard (Dashboard only) |

## Defects

- **LOADING-001 (High):** draft resume broken. Confirming after reload created a confirmed record while the 150 kg draft (refusal 2) remained. Root cause: `selectGroup()` always generates a new `feedingId` and does not load an existing draft. Guide removed the “keep for later/resume” implication.
- **Retro-post stock**: soia stock ended at −232 kg after recreating the item because the old ledger remained when the test item was deleted; this is a test-data artifact, not counted as a product defect. Reconcile logic worked from ledger.
- **Failure-action wiring partially exercised:** Acknowledge (`Nessuna scrittura necessaria`) on a synthetic dead failure succeeded (“Carico segnato come gestito manualmente”) and resolved it; synthetic doc deleted. Mark handled on the same synthetic failure returned “Operazione non riuscita” because the synthetic record had no post-failure inventory adjustments — a validation path, not a UI wiring defect. Retry all/single, write off and stale-scan banner remain unexecuted; backend handlers pass 81 tests.
- **Role gating verified with a synthetic dead failure (removed afterwards):** owner and farm admin see Retry all, Mark handled, Write off and Acknowledge; consultant sees none of those actions but can open Loading, select a group and see the Confirm control. Feeder is denied.

## Checkpoint decision

UI-discoverable high-severity count after Loading: **3** — SCENARIO-003, SCENARIO-004, LOADING-001. SECURITY-001 is security-integrity and excluded from this threshold. Rule: **3 or fewer → finish remaining pages; 4+ → pause.** Decision: **FINISH Accuracy, IOFC, Dashboard populated, then schedule fix cycle.** **Checkpoint finalized:** acknowledge action wiring verified; no new high-severity. Retry/write-off/stale-scan execution remains a coverage gap; backend handlers pass and role gating is verified.

## Guide changes

- Draft behavior now states drafts are not reopened; selecting a group starts a fresh form.
- Feeder no access; loading operated by owner/admin/consultant; feeder names are data.
- Overdraw acknowledgement, once/day, skipped/untracked and negative-stock wording aligned.

## Evidence

- [Overdraw confirmation](../test-evidence/guide-test/loading/overdraw-confirmed.webp)

## Approval

Loading pass ready for review; checkpoint says finish pages 10–12.
