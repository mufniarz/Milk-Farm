# Guide test pass — final summary

Date: 20 December 2026 · Staging `nicola-milk-farm` · 12/12 pages PASS

## Final gates

| Gate | Result |
|---|---|
| `npm run verify` | exit 0, build/verify clean |
| Karma | 80/80 SUCCESS |
| Backend pytest | 81 passed |
| Firestore rules | 22 passed, 0 failed |
| `check-i18n` | 602 keys both locales |

## Defects fixed during the pass

TARGET-001 (multi-override revert), BUILDER-001 (Calculate disabled), UX-001 (feeder quick actions), SCENARIO-005 (stale deleted row), I18N-001 (English infeasible status), duplicate suffix localization, scenario load base recalculation, plus guide/i18n cache-control and role guards.

## Open high severity — fix cycle

- **SCENARIO-003** — Variato/Diverged never computed.
- **SCENARIO-004** — loaded scenario changes not applied/displayed.
- **LOADING-001** — draft resume creates duplicate confirmed record and loses refusal.
- **SECURITY-001** — feeder SDK rules broader than intended (separate security pass).

## Medium/low / coverage

GROUP-001 dangling recipe reference; GROUP-002 no head-count edit; GROUP-003 no delete confirm; IOFC-001 missing no-recipe signal; LOADING-003 Mark handled design intent; SCENARIO-002 eligible-nutrient UX; native scenario prompt; DASHBOARD-001 load-latency zero state. LOADING-002 (retry/write-off/stale-scan UI) and IOFC-002 (save default, refresh, trend, role access) are fix-cycle smoke-test gaps.

## Test farm

Left populated for the fix cycle: 9 feeds, 3 recipes, 3 core groups + 2 temporary IOFC groups (GT-Discrepanza 5, GT-Senza razione), 1 scenario, confirmed/draft loads, target/inventory residue documented. Cleanup after the fix cycle and sign-off.

## Remaining deliverable

The PDF manuals have not been regenerated for all guide changes from this pass. They remain at the pre-test-pass edition. Sync and regenerate both languages before release; Scenarios must have Variato/load-delta removed, auth guide sections remain absent.

## Recommendation

Fix SCENARIO-003, SCENARIO-004 and LOADING-001 first; they are the core scenario/draft capabilities. Then security rules, medium/low product gaps and coverage smoke tests. Each fix needs targeted retest on its page.
