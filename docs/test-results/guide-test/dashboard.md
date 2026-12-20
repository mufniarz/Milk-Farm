# Dashboard — page 1

**Status:** baseline PASS; populated pass pending.

## Purpose

Overview of the active farm: total feeds, available feeds, total recipes, and three quick actions.

## Fields

| Field/action | Meaning |
|---|---|
| Total feeds | All feeds in the active farm library |
| Available feeds | Feeds enabled for ration formulation |
| Total recipes | Saved recipes in the active farm |
| New Recipe | Opens `/recipes/new` |
| Manage Feeds | Opens `/feeds` |
| View Recipes | Opens `/recipes` |

## User types

- Owner, farm admin, consultant: Dashboard plus operational pages.
- Feeder: Dashboard only. Sidebar shows only Dashboard; direct URLs to Feeds, Recipes and Loading redirect to Dashboard. This is a UI check; Firestore still permits some feeder SDK reads/writes under SECURITY-001.

## Data

- Test farm `Guida Test - Cascina Verde`: 0 feeds, 0 available feeds, 0 recipes at baseline.
- Counts are scoped to the active farm.
- Quick actions are navigation only; they do not create data.

## Tests

| Test | Expected | Actual |
|---|---|---|
| Owner login and dashboard load | `/dashboard`, counts 0/0/0 | Pass |
| Guide opens | Five sections (Fields, Who can use it, Data, Steps, Tips) | Pass |
| Dashboard guide explains zero start | “A new farm starts at 0 feeds and 0 recipes…” | Pass |
| Feeder sidebar | Dashboard only | Pass |
| Feeder guide visible | Yes, explains feeder-only access | Pass |
| Feeder direct `/feeds` | Redirect `/dashboard` | Pass |
| Feeder direct `/recipes` | Redirect `/dashboard` | Pass |
| Feeder direct `/loading` | Redirect `/dashboard` | Pass |
| Farm admin login and dashboard load | `/dashboard`, full sidebar | Pass |
| Consultant login and dashboard load | `/dashboard`, full sidebar | Pass |
| New Recipe action | Opens `/recipes/new` | Pass |
| Manage Feeds action | Opens `/feeds` | Pass |

## Defects / observations

- No page defect.
- Guide translation cache: i18n JSON was cached for one hour, so guide copy could be stale after deploy. Fixed in `de4a7c3` with `Cache-Control: no-cache` for `/assets/i18n/**`; verified fresh copy served.
- SECURITY-001 remains: feeder SDK access to Feeds/Recipes/Groups/Inventory/Targets is broader than intent. UI guard verified only.

## Guide changes

- Added Fields, Who can use it and Data sections (with shared section headings).
- Dashboard: counts start at 0; feeder is Dashboard-only; sidebar step is role-aware.
- Exact EN/IT content checked with `check-i18n`; 80 Karma tests pass.

## Evidence

- [Owner Dashboard + Guide](../test-evidence/guide-test/dashboard/baseline-owner.webp)
- [Feeder Dashboard](../test-evidence/guide-test/dashboard/baseline-feeder.webp)

## PDF sync

- Dashboard section: note zero start and feeder Dashboard-only wording at final sync.
- Fields added since previous PDF: total feeds, available feeds, total recipes, quick actions (already present conceptually; role wording changed).

## Approval

Baseline pass ready for review. Populated dashboard checks run after page 11.

## Populated pass

| Check | Result |
|---|---|
| Owner Dashboard | 9 total feeds, 9 available, 3 recipes (after data load; an early 3.5 s read still showed 0) |
| Feeder Dashboard | 9/9/3; quick actions 0; sidebar only Dashboard |
| Guide | 5 sections; zero-start wording remains correct for a new farm |
| Navigation | Quick actions tested in baseline; counts do not change navigation |

Observation: the owner count cards populated only after ~9 s in one headless run while the feeder populated faster; not treated as a data defect, but initial load latency is worth monitoring.
