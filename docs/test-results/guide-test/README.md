# Guide test run — index

Status: through Groups PASS; awaiting review before Inventory. Open high-severity: SECURITY-001, SCENARIO-003, SCENARIO-004.

- Role intent: [docs/ROLE_PERMISSIONS.md](../../ROLE_PERMISSIONS.md) — approved 20 Dec 2026.
- Dashboard is one file, `dashboard.md`, with **Baseline** and **Populated** sections.
- Setup results go in `setup.md`.
- Each page report is the approval report for that page.
- Staging state is recorded here after each deploy: page, commit SHA, approval status.
- Emulator seed uses one farm and two users (owner + role under test) for failure/retry checks.
- Shared Guide labels are detected by string value type, not a hardcoded list.

## Feeder denial checklist (UI)

- [x] Dashboard — allowed
- [x] Feeds — redirect verified
- [x] Recipes — redirect verified
- [x] Recipe builder — `/recipes/new` and `/recipes/:id` redirect verified
- [x] Scenarios — redirect verified
- [ ] IOFC — pending
- [ ] Accuracy — pending
- [x] Loading — redirect verified
- [x] Groups — redirect verified
- [ ] Inventory — pending
- [x] Targets — redirect verified

## Checkpoint

After Loading (page 9), review the count and scope of open high-severity tickets in FIX_TICKETS.md and Known Issues before continuing pages 10–12.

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

Role checks: feeder is Dashboard-only and verifies denial on every other page (hidden sidebar, direct-URL redirect). Loading is operated by owner, farm admin or consultant; feeder names are load data only. UI checks do not close SDK access — see KNOWN_ISSUES.md SECURITY-001.

Staging reflects: page 7 Groups, commit `ffa8065` (deployed 20 Dec 2026), pending approval.
