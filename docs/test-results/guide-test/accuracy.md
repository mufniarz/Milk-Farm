# Accuracy — page 10

**Status:** PASS with coverage gaps; awaiting review before IOFC.

## Tests

| Test | Result |
|---|---|
| Default 28-day view | 3 loads, 14 lines, one feeder |
| 7 / 28 / 90-day windows | All 14 lines; all test records are dated 20 Dec — window differences not demonstrable |
| Group filter GT-Lattazione | 8 lines, 1 load |
| Combined filter | 7 days + GT-Lattazione yielded 8 lines |
| Drafts excluded | GT-Manza orphaned draft not in 14 lines; confirmed GT-Manza load included |
| GT-Manza confirmed refusal | 0 (refusal 2 was on the excluded draft) |
| Confirmed-but-unposted | Included; CSV status/flags available |
| CSV export | Downloaded; 8 rows for GT-Lattazione; headers/totals match filtered view |
| CSV columns | date, group, feeder, feed, called, loaded, deviation, refused, status, isCorrection, hasOverdrawn, hasSkipped, hasRefusalError |
| Negative stock | No crash; hasOverdrawn flags; summary shows under-zero counts |
| Duplicate-date residue | No automatic duplicate-date anomaly; confirmed load included, draft excluded |
| Role owner/admin/consultant | View/export available |
| Feeder | `/accuracy` redirects |
| Guide | 5 sections; columns/flags documented |

## Coverage gaps / observations

- Three confirmed records were backdated via Admin SDK (12 Dec, 20 Nov, 21 Oct) to demonstrate windows: 14 / 22 / 38 lines.
- Refusals above loaded quantities (data-error exclusion) not present in test data; not exercised.
- Summary shows `3 / 0` under-zero/not-posted while CSV has hasSkipped flags; no defect established with this data — needs a cleaner skipped-load case to confirm counting.
- Duplicate-date GT-Manza state (LOADING-001 residue) is not flagged as an anomaly; one draft is excluded and one confirmed included. No anomaly categories exist beyond under-zero/not-posted counts; guide corrected.
- GT-soia −232 kg stock does not crash the report; it surfaces through overdrawn flags/counts, not deviation anomalies.

## Guide changes

- Corrected the “Anomalies” description to the actual under-zero / not-posted counts.
- Documented intake efficiency, worst feeds, weekly trend, CSV columns and flags.
- `check-i18n` clean (601 keys); 80 Karma; verify clean.

## Evidence

- [Accuracy default view](../test-evidence/guide-test/accuracy/accuracy-default.webp)
- [Filtered CSV](../test-evidence/guide-test/accuracy/accuracy-lattazione.csv)

## Approval

Accuracy pass ready for review; next page is IOFC.

**Known added:** LOADING-002 (failure-action UI coverage gap) and LOADING-003 (design intent for Mark handled rejection).
