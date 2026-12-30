# Role permission intent — Milk Farm page testing

**STATUS: APPROVED by product owner on 20 December 2026 (review decision A).**

This document is the intended access model and the reference for page tests and
Guide copy. The post-launch addenda and Team management section record the
implemented team behavior that extends the original 11-page matrix.

## Definitions

- **No access** means the page is not shown in the sidebar and a direct URL is redirected to Dashboard. It is not a read-only page.
- **View** means read-only; **Edit** means view plus create/update/delete.
- **Feeder** in this application is a **person name recorded on a load**, not a login that operates the Loading page. The loading sheet is operated by owner, farm admin or consultant. A feeder-role account exists only for Dashboard access in the current design; current access is documented under **Access summary** below.
- **Owner and Farm admin are identical within the 11 pages.** Owner-only capabilities (ownership transfer, farm deletion, billing) are outside this page surface and this matrix. Member management is also outside this page matrix; owners and farm admins have different invite rights, defined under **Team management** below.

## Access summary — feeder and consultant (implemented 31 December 2026)

This records the access enforced by the current UI guards and Firestore rules.
It is the plain-language reference for farm owners and team members. The
page-by-page matrix below remains the more detailed per-action reference.

### Feeder account (current role)

**Allowed**

- The restricted Dashboard summary. Operational counts and quick actions are
  not shown.
- Plans & pricing: current plan status only. There are no checkout or
  billing-portal controls for this role.
- Switching active farm when the account has more than one active membership.

**Not available**

- Feeds, Recipes, the recipe builder, Scenarios, IOFC, Accuracy, Loading,
  Groups, Inventory and Targets. The sidebar hides them and direct URLs
  redirect to Dashboard. The loading failure queue is also unavailable.
- Settings and Team.
- Recording, confirming, retrying or writing off a load; inviting, removing
  or changing team members; ownership transfer; farm deletion; starting
  checkout or opening the billing portal.

**Feeder account is not the feeder name on a load.** On Loading, an owner,
farm admin or consultant selects a name from the farm's feeder list. That name
is stored on the load as data and is not a login. A feeder-role account is a
separate, restricted login and cannot record loads in the current build.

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

### Proposed Loading-only feeder role (not implemented)

The product review recommends making a feeder login able to record what they
fed. **That role does not exist yet.** The current feeder role remains
Dashboard-only. The proposed target scope, pending product approval, is:

- allow a signed-in feeder-role account to use Loading to view the current
  draft, enter called/loaded/refusal quantities, save a draft and confirm a
  load, with the read-only farm data needed to render that flow;
- keep Feeds, Recipes, Scenarios, IOFC, Accuracy, Groups, Inventory, Targets,
  Settings and Team unavailable, and keep failure retry, write-off and
  unposted-inventory recovery with owner/admin;
- add explicit attribution for the signed-in feeder on a load (for example a
  `feederUid` or equivalent) and the matching Firestore rules/callable checks,
  tests and migration plan.

No such permission model, rules change or invite-role migration has been
implemented. The invite screen and user guide therefore describe the current
Dashboard-only access until that work is approved and shipped.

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

Approved. Page testing proceeds for owner, farm admin and consultant. Feeder checks are limited to Dashboard and confirming no operational access. UI sidebar/route guards were added before page 1. Rule defects are tracked in [KNOWN_ISSUES.md](../KNOWN_ISSUES.md) (SECURITY-001 and subsequent audit entries) and scheduled separately; the Guide states intended access only.

## Approval

Approved 20 December 2026. UI guards cover the navigation path; rules remediation tracked as SECURITY-001.
