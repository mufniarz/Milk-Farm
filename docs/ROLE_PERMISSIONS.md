# Role permission intent — Milk Farm page testing

**STATUS: AWAITING APPROVAL** — v2, 20 December 2026.
Approval will replace this line with `STATUS: APPROVED by <name> on <date>` in a commit titled `Approve ROLE_PERMISSIONS.md`, before page 1.

This document is the intended access model, not a description of current code. It is the reference for page tests and Guide copy.

## Definitions

- **No access** means the page is not shown in the sidebar and a direct URL is redirected to Dashboard. It is not a read-only page.
- **View** means read-only; **Edit** means view plus create/update/delete.
- **Feeder** in this application is a **person name recorded on a load**, not a login that operates the Loading page. The loading sheet is operated by owner, farm admin or consultant. A feeder-role account exists only for Dashboard access in the current design.
- **Owner and Farm admin are identical within the 11 pages.** Owner-only capabilities (ownership transfer, farm deletion, billing, member management) are outside this page surface and this matrix.

## Intended matrix

| Page | Action | Owner | Farm admin | Consultant | Feeder |
|---|---|---|---|---|---|
| Dashboard | View counts and quick actions | View | View | View | View |
| Feeds | View feed library and analysis | Edit | Edit | Edit | No access |
| Feeds | Add/edit/import/delete/availability | Edit | Edit | Edit | No access |
| Recipes | View saved recipes | Edit | Edit | Edit | No access |
| Recipes | Open/duplicate/export/delete | Edit | Edit | Edit | No access |
| Recipe builder | Build/calculate/save recipe or scenario | Edit | Edit | Edit | No access |
| Scenarios | View/open/load/delete scenarios | Edit | Edit | Edit | No access |
| Groups | View | Edit | Edit | Edit | No access |
| Groups | Create/edit head count and active recipe | Edit | Edit | Edit | No access |
| Inventory | View stock, use and days of cover | Edit | Edit | Edit | No access |
| Inventory | Add item, delivery, correction | Edit | Edit | Edit | No access |
| Inventory | Register unposted loads | Edit | Edit | No | No access |
| Loading | View and enter called/loaded/refusal | Edit | Edit | Edit | No access |
| Loading | Save draft and confirm load | Edit | Edit | Edit | No access |
| Loading | Retry single failure | Edit | Edit | No | No access |
| Loading | Retry all | Edit | Edit | No | No access |
| Loading | Write off, mark handled, acknowledge | Edit | Edit | No | No access |
| Loading failure queue | View | View | View | View | No access |
| Accuracy | View/export | Edit | Edit | Edit | No access |
| IOFC | View/record/refresh | Edit | Edit | Edit | No access |
| IOFC | Save default milk price | Edit | Edit | No | No access |
| Targets | View reference and farm ranges | Edit | Edit | Edit | No access |
| Targets | Edit/revert overrides | Edit | Edit | No | No access |

## Rules vs intended (audit 20 December 2026)

`firestore.rules` is the current security boundary. Disagreements below are defects; rules changes are a separate security review, not mid-page hotfixes.

| Surface | Current rule | Intended | Disposition |
|---|---|---|---|
| Feeds read/write | Any farm member, including feeder | Owner/admin/consultant only | **Defect:** feeder can read and write via API. UI-navigation guard + rules fix. |
| Recipes read/write | Any farm member, including feeder | Owner/admin/consultant only | **Defect:** same. |
| Groups read | Any farm member | Owner/admin/consultant only | **Defect:** feeder can read. Writes already restricted. |
| Feedings (Loading) | Owner/admin/consultant only | Owner/admin/consultant only | Rules correct. **UI gap:** Loading page/nav not role-guarded for feeder. |
| Inventory read | Any farm member | Owner/admin/consultant only | **Defect:** feeder can read stock. |
| Targets read | Any farm member | Owner/admin/consultant only | **Defect:** feeder can read targets. |
| Scenarios read | Owner/admin/consultant | Owner/admin/consultant | Rules correct; nav still shows page to feeder. |
| Milk records/IOFC | Owner/admin/consultant | Owner/admin/consultant | Rules correct; UI guard exists. |
| Failure queue read | Owner/admin/consultant | Owner/admin/consultant | Rules correct. Retry UI is owner/admin only. |
| Failure queue write | Server-only | Server-only | Correct. |

### Scope decision requested

- **Recommended:** implement sidebar/route guards so feeder accounts see only Dashboard; fix rules in a separate security pass; do not test feeder against operational pages until guards exist.
- **Alternative:** support feeder logins on Loading. That requires a new feeder identity model (`feederUid`), rule changes, and a larger scoped task; it is not part of this 11-page test pass.

## Approved scope

If approved, page testing proceeds for owner, farm admin and consultant. Feeder checks are limited to Dashboard and confirming no operational access. Any remaining rule defects are recorded in `KNOWN_ISSUES.md` and scheduled separately; the Guide states intended access only.

## Approval

Pending product-owner approval before page 1 (Dashboard baseline).
