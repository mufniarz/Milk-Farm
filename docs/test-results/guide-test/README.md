# Guide test run — index

Status: setup / awaiting role-permission approval. No page has been tested yet.

- Role intent: [docs/ROLE_PERMISSIONS.md](../../ROLE_PERMISSIONS.md) — pending approval.
- Dashboard is one file, `dashboard.md`, with **Baseline** and **Populated** sections.
- Setup results go in `setup.md`.
- Each page report is the approval report for that page.
- Staging state is recorded here after each deploy: page, commit SHA, approval status.
- Emulator seed uses one farm and two users (owner + role under test) for failure/retry checks.
- Shared Guide labels are detected by string value type, not a hardcoded list.

## Page order

1. Dashboard (baseline)
2. Feeds
3. Targets
4. Recipe builder
5. Recipes
6. Scenarios
7. Groups
8. Inventory
9. Loading
10. Accuracy
11. IOFC
12. Dashboard (populated)

Staging reflects: no test deploy yet.
