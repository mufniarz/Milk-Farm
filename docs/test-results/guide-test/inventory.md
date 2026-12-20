# Inventory — page 8

**Status:** PASS with coverage gaps; awaiting review before Loading.

## Data

- 9 feed items created (one per feed): reorder 7 days, location Silo A, unit cost 0.20.
- GT-fieno secco delivery 1,272 kg against daily use 318 kg → **4.0 days**.
- GT-melasso correction +100 kg → 100 kg on hand, 1.7 days.
- Negative correction −150 kg from 100 kg was rejected (would make stock negative).
- Alert: **8 items under 5 days**; GT-Foraggio incompleto shows n/d (no daily use in active rations).

## Tests

| Test | Result |
|---|---|
| Add items via UI | 9 items |
| Daily use from active recipes | Mais silage 1,352 kg; fieno 318 kg; etc. |
| Delivery | 1,272 kg persisted; 4.0 days; reload confirmed |
| Urgent alert threshold | 4.0 days included; 8 items under 5 days |
| Positive correction | +100 kg persisted; melasso 100 kg / 1.7 days |
| Negative correction guard | −150 kg rejected; on-hand unchanged |
| Post skipped loads | Button visible for owner/admin; no skipped-load records to exercise |
| Consultant | 9 rows; add and adjust available; **no Post skipped loads** |
| Feeder | `/inventory` redirects to Dashboard |
| Guide | 5 sections; thresholds, n/d, negative guard and role notes present |

## Gaps / not covered

- **Untracked feed:** all 9 feeds have inventory items; untracked-feed behavior not tested here. Loading page will confirm.
- **Overdraw:** negative stock cannot be produced by correction; must be tested by a confirmed load exceeding stock on Loading.
- **Post skipped loads with actual skipped records:** button presence checked; no records to post.
- **Retro post success path** deferred to Loading/failure tests.

## Guide changes

- Days-of-cover thresholds and n/d explanation.
- Correction cannot make stock negative; overdraw explained via loading.
- Owner/admin only for Post skipped loads.
- `check-i18n` clean (598 keys); 80 Karma; verify clean.

## Evidence

- [Inventory list at zero](../test-evidence/guide-test/inventory/inventory-zero.webp)
- [Alerts and stock after tests](../test-evidence/guide-test/inventory/inventory-alerts.webp)

## Approval

Inventory pass ready for review; next page is Loading.
