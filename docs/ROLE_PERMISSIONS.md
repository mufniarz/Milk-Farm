# Role permission intent — Milk Farm page testing

**STATUS: APPROVED by product owner on 20 December 2026 (review decision A).**

**REVISION 31 December 2026 (implemented): the feeder login is now
Loading-only. It can record and confirm feed loads. This supersedes the original
Dashboard-only feeder scope recorded in the historical section below.**

This document is the intended access model and the reference for page tests and
Guide copy. The post-launch addenda and Team management section record the
implemented team behavior that extends the original 11-page matrix.

## Definitions

- **No access** means the page is not shown in the sidebar and a direct URL is redirected to Dashboard. It is not a read-only page.
- **View** means read-only; **Edit** means view plus create/update/delete.
- **Feeder login** is a restricted farm role that can use Loading only: it
  records and confirms feed loads. The **feeder name** selected on a load is
  farm data maintained by owner, farm admin or consultant, separate from the
  signed-in account. Both are detailed under **Access summary** below.
- **Owner and Farm admin are identical within the 11 pages.** Owner-only capabilities (ownership transfer, farm deletion, billing) are outside this page surface and this matrix. Member management is also outside this page matrix; owners and farm admins have different invite rights, defined under **Team management** below.

## Access summary — feeder and consultant (implemented 31 December 2026)

This records the access enforced by the current UI guards and Firestore rules.
It is the plain-language reference for farm owners and team members. The
page-by-page matrix below remains the more detailed per-action reference. The
feeder Loading access was implemented on 31 December 2026; it is not a proposal.

### Feeder account (Loading-only, implemented 31 December 2026)

**Allowed**

- **Loading.** Select a group and an existing feeder name, enter
  called/loaded/refusal quantities, save drafts and confirm loads. The page
  reads the active recipe, its ingredient lines, stock quantities, feeder names
  and recent feedings to build and validate the load.
- **Dashboard.** A feeder-specific "Record feed loads" shortcut to Loading.
  Feed and recipe counts and the operator quick actions are not shown.
- **Plans & pricing.** Current plan status only; no checkout or billing-portal
  controls.
- Switching active farm when the account has more than one active membership.

**Not available**

- **Page access:** Feeds, Recipes, the recipe builder, Scenarios, IOFC,
  Accuracy, Groups, Inventory, Targets, Settings and Team. The sidebar hides
  them and direct URLs to those pages redirect to Dashboard.
- **Loading actions reserved to operators:** adding or editing feeder names
  (owner/farm admin/consultant); retrying or resolving posting failures, writing
  off, marking failures handled or acknowledging them, and deleting a feeding
  (owner/farm admin). A confirmed feeding cannot be edited by a client.
- **Team and billing:** inviting, resending/canceling invitations, changing
  roles, removing members, transferring ownership, deleting the farm, starting
  checkout or opening the billing portal.

**Feeder account is not the feeder name on a load.** On Loading, the
signed-in feeder account selects an existing name from the farm's feeder list.
That name is stored on the load as data. The account that creates a draft is
recorded in `createdBy`; the feeder name and the login remain separate
concepts.

**Support data reads.** To render and validate the loading sheet, the rules
allow a feeder to read farm groups, recipes (including recipe ingredient
lines), `inventoryItems`, feeder names and feedings. These reads do not grant
the Feeds, Recipes, Groups, Inventory or Targets pages, and the feeder cannot
write any of those collections. Inventory transaction history and target
overrides remain unreadable.

### Consultant

**Allowed**

- Dashboard counts and quick actions.
- Feeds, Recipes (including the builder), IOFC, Accuracy, Loading and Groups;
  Scenarios when the farm has that feature.
- Loading: enter called/loaded/refusal quantities, save drafts and confirm
  loads. The loading failure queue is visible.
- Inventory: view stock, add items, record deliveries and make corrections.
- Targets: read-only.
- Settings: read-only, reachable by direct URL but not shown in the sidebar.
  A consultant can still update their own email preferences.
- Plans & pricing: current plan status only; no checkout or billing-portal
  controls.

**Not available**

- Editing or reverting target overrides, or saving the default IOFC milk
  price.
- Loading recovery actions: retry single/all, write off, mark handled or
  acknowledge. Registering unposted inventory loads is also unavailable.
- Team: inviting or resending/canceling invitations, changing roles, removing
  members, transferring ownership or deleting the farm.
- Billing actions and any Settings editing.

Consultant access to Scenarios and Accuracy depends on the farm's feature
entitlements, and all operational writes depend on the farm being in a
writeable lifecycle state. A consultant is an operational role, not a
read-only reporting role.

### Implementation boundaries for the feeder role

- **Frontend:** `/loading` uses `loadingGuard`, which allows owner, farm admin,
  consultant and feeder. The sidebar shows Loading through `canLoad()` and the
  Dashboard shows a feeder-specific Loading shortcut. Other operational routes
  keep `operatorGuard`, which still redirects feeders to Dashboard. On Loading,
  feeder-name maintenance and failure-recovery actions are hidden from feeders.
- **Firestore:** feeder reads are limited to the Loading inputs and feedings.
  A feeder can create a feeding draft, update a draft and confirm it; it cannot
  delete a feeding, edit a confirmed feeding, or write any other operational
  collection. Writes still require an active membership and a writeable farm
  lifecycle state.
- **Server:** the feeding-confirmation trigger posts stock normally. Recovery
  callables (`retry_feeding_failures`, `mark_feeding_failure_handled`) remain
  restricted to owner/farm admin and are not exposed to feeders.
- **Existing accounts:** the invite role label "Feeder" now matches the access
  it grants. Existing feeder memberships take effect immediately; no invitation
  or role migration is required.

## Post-launch addendum (30 Dec 2026)

- **Settings page:** the new `/settings` page (farm name and IOFC milk-price
  default) follows the same access model. Owner/farm admin see the sidebar link
  and can edit; consultants have no sidebar link and can open the route
  read-only; feeders have no sidebar link and are redirected to Dashboard by
  `operatorGuard`. Team management was added later; see **Team management
  (31 Dec 2026)** below.
- **Billing:** the `/pricing` billing panel shows the current plan to active
  members but hides checkout and portal actions for consultants and farm
  admins; those callables are owner-only. The UI gating is covered by a
  `BillingStatusComponent` Karma spec.
- **Email preferences:** the Email preferences card is personal to the signed-in
  user and is not restricted by farm role. It is available to any role that can
  open Settings (owner, farm admin and consultant); feeders are still redirected
  from Settings by `operatorGuard`.

## Team management (implemented 31 Dec 2026)

The Settings → Team card is the team-management surface. It is available to an
active **owner** or **farm admin**; consultants and feeders have no Team access.
All member, invitation and seat data comes from server callables, not client
collection reads.

| Capability | Owner | Farm admin | Consultant | Feeder |
|---|---|---|---|---|
| Open Team, view active members, pending invitations and seat usage | Yes | Yes | No | No |
| Invite a farm admin | Yes | No | No | No |
| Invite a consultant or feeder | Yes | Yes | No | No |
| Resend or cancel a farm-admin invitation | Yes | No | No | No |
| Resend or cancel a consultant/feeder invitation | Yes | Yes | No | No |
| Accept an invitation for the invited email | Yes, if invited | Yes, if invited | Yes, if invited | Yes, if invited |
| Switch active farm when the account has more than one active membership | Yes | Yes | Yes | Yes |
| Change another active member's role | Yes: farmAdmin/consultant/feeder | Yes: consultant/feeder only | No | No |
| Remove another active member | Yes: any non-owner | Yes: consultant/feeder only | No | No |
| Transfer ownership | Initiates to an active non-owner; target must confirm | No | No | No |
| Delete the farm | Owner only; typed farm-name confirmation; 30-day restore window | No | No | No |

Rules enforced by the team callables:

- The owner role cannot be invited. An ownership transfer flow is required before
  a farm can have a different owner.
- An invitation is to one specific lower-case email and one role. A farm admin
  cannot invite another farm admin, resend or cancel an owner-issued farm-admin
  invitation, or manage a role above their own.
- Invitation emails are capped at **10 per farm per UTC day**, counting both new
  invitations and resends. This is an abuse control, not a seat limit; the cap
  is per farm (not per user or IP) and returns a retry-tomorrow error.
- Invites are blocked while the farm is read-only (grace, dormant, or an expired
  trial) and when active memberships have reached the plan's seat limit.
  Pending invitations do not use seats.
- Seat limits are Starter 3, Professional 10, Enterprise unlimited; trial and
  legacy are also unlimited. Only active memberships count. The accepting
  transaction re-checks the seat count and farm state before creating the
  membership.
- Accepting requires a signed-in account whose email matches the invitation.
  The attestation is per farm (collected when the farm was created); accepting
  never asks for a second attestation and never creates a trial farm.
- New invited accounts are Auth-only until they accept; the acceptance callable
  creates their profile and membership against the inviting farm.
- Active-farm selection is persisted in the server-owned `users/{uid}.farmId`
  through `set_active_farm`, which verifies active membership. The client listens
  to its own membership documents so role/status changes refresh the shell.
- Role changes are owner-managed for any non-owner, and farm-admin-managed only
  for consultants/feeders. Nobody can change their own role. The owner role is
  never changed by the role callable; ownership transfer is the only path.
- Removing a member sets `status: 'revoked'` and preserves the document for
  audit. The owner cannot remove themselves or another owner; a farm admin can
  remove only consultants/feeders. Re-inviting a revoked member reactivates the
  same membership document. Removing a member who is the target of a pending
  ownership transfer is blocked until that transfer is canceled. If the member's
  active farm was the revoked farm, their profile is moved to another active
  membership or cleared.
- Ownership transfer is a two-step, owner-initiated flow: one pending transfer
  per farm, a seven-day email link to the target, owner-side resend/cancel, and
  target confirmation while signed in as the target account. Confirmation swaps
  the old owner to farmAdmin and the target to owner in one transaction, updates
  `farms/{farmId}.ownerUid`, moves the target's active farm to the farm and
  writes an audit entry. If the farm has a Stripe customer, the billing contact
  email is updated to the new owner's account email after the commit; a Stripe
  failure is surfaced as a warning rather than a false failure.
- Farm deletion is owner-only and requires typing the current farm name exactly.
  The server verifies the owner and name, cancels active Stripe subscriptions and
  open Checkout sessions (manual-billing farms are blocked and directed to
  support), revokes every active membership immediately, cancels pending
  invitations and ownership transfers, and schedules permanent deletion in 30
  days. Members and the owner receive email notice; the owner receives the
  restore link, and only the owner can restore before the deadline. Restoring
  reactivates only the memberships that were active at deletion; canceled
  invitations, transfers and subscriptions are not restored. A scheduled job
  purges the farm document and all subcollections, memberships, invitations and
  ownership-transfer records after the window, and clears user active-farm
  pointers. While deletion is pending, clients cannot read or rename the farm
  document.

All six team-management capabilities are implemented. The separate 24-month
dormant-data deletion job is not part of this feature and remains open. Existing
client rules keep all membership, invitation, transfer, team-state, role and
farm-deletion writes server-only.

## Intended matrix

| Page | Action | Owner | Farm admin | Consultant | Feeder |
|---|---|---|---|---|---|
| Dashboard | View counts and quick actions | View | View | View | Loading shortcut only |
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
| Loading | View and enter called/loaded/refusal | Edit | Edit | Edit | Edit |
| Loading | Save draft and confirm load | Edit | Edit | Edit | Edit |
| Loading | Retry single failure | Edit | Edit | No | No access |
| Loading | Retry all | Edit | Edit | No | No access |
| Loading | Write off, mark handled, acknowledge | Edit | Edit | No | No access |
| Loading failure queue | View | View | View | View | No access |
| Accuracy | View/export | Edit | Edit | Edit | No access |
| IOFC | View/record/refresh | Edit | Edit | Edit | No access |
| IOFC | Save default milk price | Edit | Edit | No | No access |
| Targets | View reference and farm ranges | Edit | Edit | Edit | No access |
| Targets | Edit/revert overrides | Edit | Edit | No | No access |

For a feeder, **Edit** on the two Loading rows is limited to entering/updating a
draft and confirming it. It does not include deletion. Feeder Loading support
reads (groups, recipes, recipe ingredient lines, inventory items, feeder names
and feedings) are read-only inputs to the loading sheet, not page access to
those collections. The loading failure queue and recovery actions remain
unavailable to feeders.

## Historical rules vs intended (audit 20 December 2026 — superseded for feeder access)

This table is retained as the audit snapshot from 20 December 2026. It does not
describe the current feeder access, which was revised and implemented on
31 December 2026 as documented in the Access summary above. Current rules live
in `firestore.rules`, current tests in
`tests/rules/firestore.rules.test.mjs`, and the current security record in
[docs/SECURITY_RULES_AUDIT.md](SECURITY_RULES_AUDIT.md). The rows below use the
pre-revision feeder expectations.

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

## Revision history

- **20 December 2026 — initial draft (commit `823ca08`).** The feeder role was
  documented as limited to **Dashboard and Loading**: view the sheet, enter
  called/loaded/refusal quantities, save a draft and confirm. Retry, write-off
  and acknowledge were not granted. Feeds, Recipes, Scenarios, Groups,
  Inventory, Accuracy, IOFC and Targets were all documented as no access for a
  feeder.
- **20 December 2026 — later the same day (commits `82d8753` and `589315b`).**
  Before page testing began, the role was rewritten as Dashboard-only and the
  Loading rows were changed to no access. The UI guards from `589315b` enforced
  that version, and `cd38564` removed feeder reads from feeds, recipes, groups,
  inventory and targets. That Dashboard-only version is the approved scope
  recorded earlier in this file and remained in effect until 31 December.
- **31 December 2026 — original feeder access restored and implemented.** The
  feeder login can again use **Dashboard and Loading** as first documented on
  20 December. It can read the data the loading sheet needs, save a draft and
  confirm a load; recovery actions, feeder-name maintenance, Feeds, Recipes,
  Scenarios, Groups, Inventory, Accuracy, IOFC, Targets, Settings, Team and
  billing actions remain unavailable. The route guard, sidebar, Dashboard
  shortcut, Loading UI, Firestore rules and tests were changed to match that
  scope. The user guide (Edition 1.3 / Edizione 1.3) and Team role descriptions
  were updated. **No Feeds page access was restored**: Feeds was not in the
  original feeder permission table, and the pre-20 December ability to open it
  was the SECURITY-001 implementation gap, not an intended permission.

The original draft also showed Dashboard counts and quick actions for every
role. Those are not restored for a feeder: the same original table denies the
Feeds and Recipes those counts and quick actions depend on. A feeder's
Dashboard is the Loading shortcut only, as described in the Access summary.

The 31 December 2026 revision supersedes the Dashboard-only scope. Any future
feeder change should update this document, the user guide, the Team role
descriptions, the rules tests and
[docs/SECURITY_RULES_AUDIT.md](SECURITY_RULES_AUDIT.md) together.
