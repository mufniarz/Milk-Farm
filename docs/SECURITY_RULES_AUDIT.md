# Firestore write-rule audit — 30 December 2026 (team follow-up 31 December)

## Scope and method

Every `match` / `allow` in `firestore.rules` was reviewed for:

1. who can write (role, ownership, authentication);
2. which fields/values can be written (field allowlists, immutable identity,
   valid state transitions);
3. entitlement and lifecycle checks;
4. whether the write should be server-only instead.

The generic `functions/analytics.py` callable and the client write sites were
included because a rule can be safe while a callable still trusts a browser.
The rule-set was small: farms, farm subcollections, feeds, recipes, users,
farmMembers, analyticsEvents and (since the team-management release) an explicit
server-only `invitations/{token}` rule. The team follow-up is recorded at the end
of this document.

## Findings fixed

1. **[RESOLVED] SECURITY-002 — farm field tampering**
   `farms/{farmId}` allowed owner/farm-admin clients to write any field (plan,
   featureGrants, planStatus, trialEndsAt, graceEndsAt, currency). Fixed by
   allowlisting `name` and `onboarding`, keeping role and ownerUid checks, and
   validating the name length.
2. **[RESOLVED] SECURITY-003 — user profile field tampering**
   `users/{uid}` allowed arbitrary non-farm fields. Fixed with an update/create
   allowlist; trial, consent, opt-out, attestation and creation fields are
   server-owned.
3. **[RESOLVED] SECURITY-004 — client-trusted server analytics**
   Direct client analytics writes and generic-callable server event types were
   possible. Fixed by making `analyticsEvents` server-written only and limiting
   `record_trial_event` to the five client-emitted event types.
4. **[RESOLVED] SECURITY-005 — missing lifecycle gates**
   Grace/dormant read-only enforcement existed only on feeds. Added
   `isWriteableState(farmId)` to recipes, recipe feed lines, groups, feeders,
   feedings and milk records, with regression tests.

## Write-rule matrix

| Path | Client write? | Guard / notes | Lifecycle gate | Audit |
|---|---|---|---|---|
| `system/featureFlags` | No | Public read; write false; client `phase2Billing` changes denied | n/a | OK; denial test added |
| `system/{docId}` (including `planCatalog`) | No | Authenticated read; write false; client pricing-catalog changes denied | n/a | OK; denial test added |
| `nutrients`, `animalGroups`, `animalGroups/targets` | No | Write false | n/a | OK |
| `farmMembers/{memberId}` | No | Create/update/delete false; callables/Admin SDK only | n/a | OK; update/delete denial tests added |
| `farms/{farmId}` | Yes, tightly | Owner/farm-admin; affected keys only `name`/`onboarding`; ownerUid immutable; name 1–100 | Not applied to name/onboarding (non-billing) | Fixed SECURITY-002 |
| `farms/.../billing/{docId}` | No | No matching allow rule; default-deny | n/a | OK; denial test added |
| `farms/.../targetOverrides`, `auditLog` | No | Write false | n/a | OK; denial tests added |
| `farms/.../groups/{id}` | Yes | Owner/admin/consultant | Yes | Fixed SECURITY-005 |
| `farms/.../feeders/{id}` | Yes | Owner/admin/consultant create/update; owner/admin delete; farmId must match path | Yes | Fixed SECURITY-005 |
| `farms/.../feedings/{id}` | Yes | Owner/admin/consultant; create draft, update draft→draft/confirmed, farmId immutable, delete owner/admin & draft only | Yes | Fixed SECURITY-005; farmId-immutability test added |
| `farms/.../scenarios/{id}` | No | Write false; reads feature-gated for `scenarios` | n/a | OK; already tested |
| `farms/.../milkRecords/{id}` | Yes | Owner/admin/consultant create/update; owner/admin delete; farmId must match path | Yes | Fixed SECURITY-005 |
| `farms/.../feedingTriggerFailures`, `inventoryItems`, `inventoryTransactions` | No | Write false | n/a | OK |
| `feeds/{feedId}` | Yes | Owner/admin/consultant; `hasFeature('feeds')`; farmId immutable on update | Yes (already) | OK |
| `recipes/{recipeId}` | Yes | Owner/admin/consultant; create/update/delete; farmId immutable on update | Yes | Fixed SECURITY-005; cross-farm move test added |
| `recipes/.../feeds/{lineId}` | Yes | Role from parent recipe's farmId | Yes (new) | Fixed SECURITY-005 |
| `users/{uid}` | Yes, tightly | Self only; create/update field allowlists; email only auth email; uid only auth uid; language enum | n/a (profile) | Fixed SECURITY-003 |
| `analyticsEvents/{eventId}` | No | All client read/write denied; server callables/jobs only | n/a | Fixed SECURITY-004 |
| top-level `invitations/{token}` | No | Explicit `allow read, write: if false`; server callables/Admin SDK only | n/a | OK; read/create/update/delete denial tests added |

## Intentionally unchanged / residual

- `farmMembers` is fully server-only; no client can change a role or status.
- `scenarios` is callable-written and read-feature-gated; rules tests cover both.
- Recipe/feed farmId immutability was already correct and remains tested.
- Recipes, groups, feeders, feedings and milk records do **not** check
  per-feature grants beyond their roles. All current plans include these
  features (Starter includes groups/loading/IOFC/recipes); role + lifecycle are
  enforced. If a future tier removes one, add `hasFeature`.
- Name/onboarding updates on the farm are allowed regardless of billing state;
  they do not change entitlements.
- Client-emitted analytics events (`feed_created`, etc.) are still explicitly
  client-reported and can be spammed by an active member; they are not
  conversion/gate-truth events. Server-owned types are rejected.
- Per-IP throttling and operator override scripts remain open product/security
  items (see KNOWN_ISSUES.md and BUILD_PLAN_STATUS.md). Marketing-consent
  self-service is implemented; globally unsubscribed accounts must contact
  support to resubscribe. Team-management 1A is implemented; the remaining team
  features are listed in the follow-up below.

## Coverage confirmations (30 Dec follow-up)

- **Write-protection shape is create + update + delete, not update-only.**
  `recipes`, `groups`, `feeders`, `feedings`, `milkRecords` and `feeds` use
  explicit `allow create`, `allow update` and `allow delete` branches, each
  requiring `isWriteableState(farmId)` where applicable. Recipe feed lines use
  `allow write` (which covers all three operations) with the lifecycle gate on
  the parent recipe's farm. Tests now assert create, update and delete denial
  for grace and dormant on every one of those collections (plus active-trial
  success while still writeable).
- **System and remaining paths confirmed:** `system/featureFlags` and
  `system/{docId}` (including `planCatalog`) are write-denied, not
  client-writable. `farms/{farmId}/billing/account` has no matching allow and is
  default-denied. `targetOverrides` and `auditLog` are write-denied. Feeding
  `farmId` is immutable on update (test added). Top-level `invitations/{token}`
  has no rule and is default-denied. Client tests cover each of these paths.
- **Test depth added:** SECURITY-003 now asserts each server-owned field
  individually (`trialUsedAt`, `marketingConsent`, `trialEmailOptOutAt`,
  `usAttestationAt`, `createdAt`, `marketingConsentAt`, `farmId`), plus
  auth-mismatched `email`/`uid` and invalid `language`, not just one
  representative field. SECURITY-002 explicitly covers `plan`, `planStatus`,
  `featureGrants`, `trialEndsAt`, `graceEndsAt`, `currency`, `ownerUid`, a
  combined field payload and the empty-name case.

## Funnel and live-state follow-ups (30 Dec follow-up)

- **`checkout_started` emitter:** `create_checkout_session` now writes a
  server-sourced `checkout_started` analytics event after a Checkout Session is
  created, with farm, plan, cycle and session ID. The write is best-effort so
  analytics failure cannot block Checkout. The gate report now includes
  `checkout_started` in its server-reliable list and reports a `checkoutStarted`
  funnel count.
- **Live plan-state reactivity:** `hasFeature` is signal-backed from the farm
  document listener. The trial banner and onboarding checklist already
  subscribed to the farm document directly. The billing panel was the gap: it
  loaded status only when the active farm changed. It now reads a
  `farmRevision` signal from `FarmContextService` and refetches on farm-document
  emissions, with a request-sequence guard against stale responses. This was
  verified live on staging by changing a trial farm to grace while `/pricing`
  was open (the panel and banner both updated), then restoring trial.
  - **Efficiency note:** `farmRevision` is intentionally broad — any farm
    document change refetches billing status. That is negligible at current
    volume; if farm-document update volume grows, split it into per-field-family
    revision signals (plan/planStatus/featureGrants for billing, name for the
    sidebar, onboarding for the checklist). The sequence guard stays necessary
    regardless of trigger scope.

## Test and deployment evidence

- Rules suite: **50/50** (up from 47; added update/delete, default-deny and
  immutability assertions).
- Backend suite: **147 passed** (added consent callable, checkout-funnel event
  and timestamp tests).
- Karma: **118/118** (added email-preferences save/opt-out coverage).
- `npm run verify`: passed.
- Deployed 30 Dec 2026 to staging and production. Production Firestore rules
  were unchanged this follow-up (the ruleset from the prior round was read
  back). The affected functions (`create_checkout_session`,
  `set_email_preferences`, `start_trial`, `email_unsubscribe`) were deployed to
  both projects; production revisions are `create-checkout-session-00005-cab`,
  `set-email-preferences-00001-zap`, `start-trial-00007-siz` and
  `email-unsubscribe-00002-voh`.
- Live staging verification additionally confirmed marketing consent saves and
  persists via `set_email_preferences`, a globally unsubscribed account sees no
  marketing toggle, and trial→grace→trial changed both the trial banner and
  pricing billing panel without reload.
- Production baseline checked the same day: 3 farms, all operator-created
  trials; analytics events have only `server` and `stripe` sources; no external
  trials and no evidence of exploitation found.

## Team-management follow-up (31 December 2026)

### Boundary

- `invitations/{token}` is explicitly `allow read, write: if false`. Clients
  cannot list, preview, create, update or delete invitations through Firestore.
  The invitation preview and every invite action use callables backed by the
  Admin SDK, which bypasses these rules. Rules tests now assert read, create,
  update and delete denial for an authenticated owner and unauthenticated read
  denial.
- `farmMembers` remains client-write-denied. Reads remain self or owner/farm
  admin as before. The Team roster is assembled server-side by `get_team` for an
  active owner/farm admin only.
- `users/{uid}.farmId` remains server-owned. `set_active_farm` verifies an
  active membership before updating it; acceptance sets it in the same
  transaction that creates/reactivates the membership.
- The invitation record is the only place a pending invite exists. Pending
  invitations are not `farmMembers` documents, so they do not count as seats and
  cannot be mistaken for access by the existing membership rules.

### Authorization and seat enforcement

- Every team callable requires authentication, except the public
  `get_invitation` preview, which requires a 256-bit invitation token. The
  invitation-management callables check an active owner or farm-admin
  membership. Invitation acceptance is validated by the invitation token plus
  the matching authenticated email; ownership confirmation is validated by its
  token plus the target's authenticated UID and email (and an active non-owner
  membership).
- Owners may invite `farmAdmin`, `consultant` or `feeder`. Farm admins may
  invite only `consultant` or `feeder`. A farm operator cannot invite `owner`;
  ownership transfer is a separate, two-step owner callable flow.
- Farm admins can resend/cancel only consultant/feeder invitations. The
  owner-issued farm-admin invitation is read-only to them, enforced in the
  callable rather than only by hiding buttons.
- Invites and resends require the farm to pass the same lifecycle rule intent as
  `isWriteableState` (legacy, active/past_due, or a trial still inside its end
  date). Grace, dormant and expired-trial farms cannot invite. Cancel remains
  available so an admin can remove a pending link without waiting for expiry.
- The seat limit is `SEAT_LIMITS[plan]` (Starter 3, Professional 10; Enterprise,
  trial and legacy unlimited). Only active memberships are counted. Sending is
  blocked when the active count is already at the limit; pending invitations do
  not count.
- Acceptance re-checks the invitation status/expiry, invited email, farm
  lifecycle, existing membership state, active seat count, and the accepting
  user profile inside one Firestore transaction. All reads precede the writes.
  The transaction creates/reactivates `farmMembers/{farmId}_{uid}`, marks the
  invitation accepted, updates/creates the user profile and writes the audit
  entry. Concurrent acceptances cannot exceed the last seat; a two-thread
  emulator test asserts exactly one of two acceptances wins the final seat.
- Revoked memberships are preserved. If an operator-provided revoked document
  exists, acceptance reuses that document and clears the revocation fields
  instead of creating a duplicate. No member-revoke callable or UI is exposed
  yet.

### Acceptance, attestation and switching

- Acceptance requires a signed-in account whose Auth email matches the
  lower-cased invitation email. Mismatches are rejected server-side; the client
  shows the invited address with a switch-account action.
- The attestation is per farm. Invite acceptance never collects a second
  attestation and never creates a trial farm, trial identity record or sample
  data. A new invited account is created without `trialUsedAt`; the acceptance
  callable creates its profile and membership against the inviting farm.
- On acceptance the profile's active farm becomes the inviting farm. The
  multi-farm switcher persists through the same server-owned field, and accepts
  only memberships with `status == active`.
- `FarmContextService` listens to the signed-in user's own membership documents
  and reloads permissions on role/status changes. Server rules remain the
  enforcement boundary; this listener only prevents stale UI.

### Invitation email

- Invitations use the existing Google Workspace SMTP transport and the same
  sender/reply-to configuration as the trial sequence. The email contains the
  farm, role, invited email, expiry, a 7-day acceptance link and explicit
  "ignore this email" wording.
- The transport supports an optional unsubscribe URL. Affected trial/marketing
  sends still include `List-Unsubscribe` and `List-Unsubscribe-Post`;
  transactional invitations omit both because a UID-based unsubscribe token
  cannot be produced for an invitee who has no account. Unit tests cover both
  paths. Invitations are not marketing consent records.
- The invite link contains the token in the query string. The token is 256-bit,
  single-use once accepted, invalidated by cancel and expires after seven days.
  Anyone holding the link can see the farm name, role and invited email through
  the public preview; acceptance still requires the matching signed-in email.
  The public preview never returns the token, farm data or membership data.

### Residual items

- No App Check or per-IP rate limiting was added. These callables follow the
  existing app's pattern. If invitation abuse appears, rate-limit `send_invitation`
  by actor/farm and consider App Check for callables.
- Auth email verification is not separately required by the existing product's
  auth stack. Invitation acceptance relies on possession of the emailed 256-bit
  link plus a matching Auth email. Revisit if email ownership assurance needs to
  increase across the app.
- Role changes, member revocation, ownership transfer and farm deletion were
  not implemented in the 1A release. Role changes, revocation and ownership
  transfer shipped in the 1B follow-up below. Owner-initiated farm deletion
  shipped in the 1C follow-up and is a callable/Admin-only, audited, owner-only
  design.

### Verification and deployment

- Backend **162 passed** (14 team tests plus the transactional email-header
  test); rules **51/51**; Karma **132/132**; `npm run verify` passed.
- Staging live verification exercised the complete journey: owner invite
  (`emailSent: true`), pending list, wrong-account mismatch, invitation-only
  new account via the token, landing on the inviting farm, and owner roster with
  two active members and no pending invite.
- The seven team functions are ACTIVE in production and the production
  Firestore ruleset is `ec4d2e2d-da40-44f1-acdc-4bba4c850a06`; the public
  invalid-token smoke test returns `NOT_FOUND`. Staging and production hosting
  include the new Team and `/accept-invite` UI. The savvy-worker dairy page's
  team-seat claims were restored in commit `396083a` and verified live.

## Team-management 1B follow-up (31 December 2026)

### Boundary and rules

- Added explicit `allow read, write: if false` rules for top-level
  `ownershipTransfers/{transferId}` and the farm subcollection
  `farms/{farmId}/teamState/{docId}`. Both are Admin-SDK/callable-only.
  `ownershipTransfers` holds one-purpose 256-bit confirmation tokens; the
  transfer preview is public by token and all state changes are callables.
  `teamState/main` is an internal serialization document and is never exposed.
- `farmMembers` client writes remain false. Role changes, removal and ownership
  transfer all use Admin SDK transactions with audit entries. No client write
  was widened to accommodate them.
- Rules tests are now **52/52**, including explicit read, create, update and
  delete denials for the new server-only paths.

### Role changes and removal

- `update_member_role` accepts only active owner/farm-admin callers. The owner
  can set a non-owner active member to farmAdmin/consultant/feeder; a farm admin
  can operate only on consultants/feeders and only assign consultant/feeder.
  Neither can change their own role, change the owner role, or target a
  non-active member. The owner role is changed only by ownership transfer.
- `revoke_member` accepts only active owner/farm-admin callers. The owner can
  revoke any active non-owner except themselves; a farm admin can revoke only
  consultants/feeders. The owner cannot be revoked through this callable, and
  self-removal is blocked. The membership document is preserved with
  `status: 'revoked'`, `revokedAt`/`revokedBy`; re-inviting that email
  reactivates the same document.
- Removing a member who is the target of a still-pending ownership transfer is
  blocked (`Cancel the pending ownership transfer before removing this
  member`). After the transaction commits, the downgrade seat hold is recomputed
  immediately so a freed seat clears the hold and reapplies current-plan grants
  where applicable.
- If the removed member's profile active farm is the removed farm, the profile
  is moved to another active membership or the field is cleared. This is a
  server-owned `users/{uid}.farmId` write; a client cannot change another
  user's profile.

### Ownership transfer

- `initiate_ownership_transfer` is active-owner-only and requires
  `farms/{farmId}.ownerUid == caller` plus an active owner membership. The
  target must be an active non-owner member with an email; one pending transfer
  per farm. The token is 256 bits, expires after seven days, and is stored as
  `ownershipTransfers/{token}` with farm/from/to/email/status/expiry fields.
  Resend (owner only) extends expiry and reuses the token; cancel (owner only)
  marks it revoked. A second pending transfer is rejected; expired pending
  documents are marked expired when a new one is created.
- A per-farm `teamState/main` revision is read and incremented inside the
  initiation transaction so two concurrent initiations cannot both create a
  pending transfer. The same document serializes seat-changing accept/revoke
  transactions; concurrent acceptance of the last seat cannot exceed the limit.
- `confirm_ownership_transfer` requires a signed-in account whose UID and email
  match the transfer target. It transactionally re-reads the transfer (status
  and expiry), the farm, both memberships, the target profile and all farm
  memberships. It requires exactly one active owner (the current owner), the
  target to be active and non-owner, and the farm's ownerUid to match. It then
  swaps the old owner to farmAdmin, promotes the target to owner, updates
  `farms/{farmId}.ownerUid`, moves the target's active farm to this farm, marks
  the transfer accepted and writes an audit entry. Replays fail; a pending
  transfer cannot be confirmed after cancel/expiry or after the farm/target
  state no longer matches.
- The emailed link goes to `/confirm-ownership?token=...`. Signed-out targets
  are sent through `/login?returnUrl=...`; login accepts only same-app absolute
  paths (not protocol-relative) before returning them to the confirmation page.
  Attestation and plan/trial dates carry over with the farm; no new trial or
  attestation is created.
- **Billing contact handoff:** after the Firestore commit, if a Stripe customer
  exists, `sync_billing_owner_contact` updates the Stripe customer email to the
  new owner's account email. The farm's subscription, payment method, plan and
  trial dates stay with the farm and carry over. Stripe failure is logged and
  returned as a warning to the confirmation page; it does not roll back or
  disguise the completed ownership transfer. The helper is unit-tested with
  mocked Stripe; a farm without a Stripe customer is a no-op.

### Ownership and billing residuals

- No App Check or per-IP rate limiting was added to team callables.
- Invites and transfer confirmations rely on possession of a 256-bit emailed
  link plus a matching authenticated email. Email verification is not separately
  enforced by the existing auth stack.
- Ownership transfer of a trial farm changes `ownerUid`, so future schedulers
  that resolve the owner from that field will address the new owner. Operators
  should keep that in mind when reading trial-email evidence. The one pending
  transfer and active-target invariants are enforced at confirm time.
- If Stripe contact sync fails, the new owner sees a blocking warning state
  instructing them to contact support; the Firestore transfer is complete and
  the transfer record retains the accepted state. Support should reconcile the
  Stripe customer email before assuming billing notices reached the new owner.
- Farm deletion shipped in the 1C follow-up below. The 24-month dormant
  deletion job remains separate and unimplemented.

### Verification and deployment

- Backend **174 passed**; rules **52/52**; Karma **146/146**; `npm run verify`
  passed. The 1B tests cover role/removal permissions, self and owner
  protection, preserved revoked documents, reactivation on re-invite, immediate
  seat-hold release, profile active-farm cleanup, ownership request/preview,
  one-pending enforcement, resend/cancel/expiry, confirmation role/ownerUid
  swap, billing sync success/failure, and the pending-transfer removal guard.
- Staging live rehearsal (31 Dec): promoted the existing team E2E member from
  consultant to farm admin; the target's already-open browser gained the
  Settings nav and Team controls without reload. The owner initiated a transfer
  (`emailSent: true`); a fresh browser opened `/confirm-ownership`, clicked
  Sign in, returned via `/login?returnUrl=...`, confirmed, and landed on the
  dashboard. The target's open browser gained owner-only controls and the old
  owner's open browser lost them immediately (both matched `ownerUid`). The new
  owner removed the former owner through the UI: the roster dropped to one
  member, the former owner's open browser lost the farm/team card and showed
  "No farm is available", and no pending transfer remained.
- Production 1B functions are ACTIVE and the production ruleset is
  `767a8405-4608-414c-bcbc-5285d69a903a`; the public invalid-token ownership
  preview returns `NOT_FOUND`, and the live `/confirm-ownership` route and bundle
  are present. No production ownership transfer, role change or member removal
  was performed during verification. The staging test farm is now owned by the
  team E2E test account; the former test owner was removed from that staging
  farm only.

## Team-management 1C follow-up: owner-initiated farm deletion (31 December 2026)

### Boundary and rules

- Farm deletion adds owner-only `request_farm_deletion`, public `get_farm_restore`
  (token preview) and authenticated `restore_farm` callables, plus the scheduled
  `farm_deletion_job`. All farm data, membership and token writes use callables
  or the Admin SDK; no client write was added.
- The `farms/{farmId}` read and update rules now require
  `resource.data.get('deletionScheduledAt', null) == null`. Once deletion is
  scheduled, clients cannot read or rename the farm document even if they know
  the farm id (the former owner's ownerUid match is no longer sufficient).
  Reads of farm subcollections already require active membership; all active
  members are revoked at soft-delete. Rules tests are **53/53**.
- The soft-delete request sets `deletionScheduledAt`,
  `deletionRequestedAt`, `deletionRequestedBy`, `deletionRestoreToken` and
  `deletionSubscriptionCanceled` on the farm. These are Admin-only fields; no
  client allowlist includes them.

### Request authorization and billing

- `request_farm_deletion` requires an active owner membership, the current
  `farm.ownerUid`, an exact match of the typed current farm name, an email
  configuration and no existing deletion schedule. The transaction rechecks the
  owner membership and ownerUid before writing.
- Stripe cancellation runs before the Firestore mutation:
  `cancel_billing_for_farm` lists the farm customer's subscriptions and cancels
  every non-terminal subscription, expires open Checkout sessions, and blocks
  manual-billing accounts. A Stripe/config failure raises and aborts deletion
  before Firestore state changes, so a farm is not access-revoked while billing
  is still active. If the Firestore transaction fails after a successful Stripe
  cancellation, the owner may retry; the Stripe cancellation is not reversible
  but no farm access is lost unexpectedly by the billing step itself.
- The owner-only Danger zone requires an acknowledgement checkbox in the UI. The
  callable itself only trusts the typed name plus owner identity; UI state is
  not a security boundary. The owner can restore through the emailed token and
  the immediate restore page redirect.

### Revocation, notification and restore-token handling

- The request transaction marks every active membership revoked with
  `revokedForFarmDeletion: true`, `revokedReason: "farm_deletion"`, revokedAt
  and revokedBy, revokes every pending invitation and pending ownership
  transfer, bumps the team-state revision, and writes an audit entry. The
  owner's membership is included, so no role retains operational access.
- Post-commit helpers move active-farm pointers for those members to another
  active membership or clear them, and send service notices to every active
  member and the owner. SMTP failures are logged/returned; they do not roll back
  a completed deletion. The owner notice contains a 256-bit restore token and is
  the durable recovery path; the UI also immediately routes the owner to the
  restore page.
- `get_farm_restore` exposes only the farm name, owner email/name, scheduled
  deletion date and subscription-canceled flag to a holder of the token. It
  rejects missing/restored/expired/purge-started farms. `restore_farm` requires
  the signed-in UID to equal `farm.ownerUid`, the token to match, now to be before
  `deletionScheduledAt`, and no `deletionPurgeStartedAt`.
- Restore runs in a transaction that reads the farm, owner profile, team-state
  and all farm memberships. It reactivates only memberships carrying
  `revokedForFarmDeletion: true`, clears their revocation/deletion fields,
  clears the deletion fields on the farm, moves the owner's active farm back,
  bumps the team-state revision, writes an audit entry and recomputes the seat
  hold. Pending invitations/ownership transfers and canceled subscriptions are
  deliberately not restored.

### Hard-delete job

- `farm_deletion_job` runs every six hours in `europe-west1`. It scans farms with
  `deletionScheduledAt <= now`. `hard_delete_farm` first atomically claims each
  due farm by setting `deletionPurgeStartedAt` in a transaction. A restore that
  commits before the claim clears `deletionScheduledAt` and prevents deletion;
  after the claim, restore is rejected. Re-running the job on a claimed farm is
  idempotent and can finish an interrupted purge.
- The job re-runs `cancel_billing_for_farm` before purging. A Stripe failure
  leaves the farm claimed and retries next run; the farm is past its restore
  window either way. Manual-billing farms would also be skipped for support
  intervention, though the request callable already blocks them.
- After billing is cleared, the job deletes top-level `farmMembers`,
  `invitations`, `ownershipTransfers` and `analyticsEvents` documents for the
  farm, clears `users/{uid}.farmId` references, then recursively deletes
  `farms/{farmId}` and all its subcollections (including feeds, recipes,
  billing/account, auditLog, teamState, inventory, etc.). It logs counts and
  errors to Cloud Logging.
- Residual data after a hard delete: user accounts remain (they are not account
  deletion), Stripe customers/invoices and Stripe webhook records remain for
  billing/tax obligations, trial email lookup hashes follow their own 90-day
  retention, and Cloud Firestore backups are overwritten on the normal backup
  cycle (up to 90 days per the retention policy). Operator-initiated support
  communications and legal holds follow their own retention periods. This is
  consistent with handling owner deletion as a deletion request; the public
  retention wording should still be reviewed by counsel.
- Trial-sequence emails are suppressed while `deletionScheduledAt` is set
  (`plan_due_milestones` returns no milestones). This prevents “day N” trial
  emails during the deletion window. The separate 24-month dormant deletion job
  remains unimplemented and is not called by this feature.

### Verification and deployment

- Backend **186 passed**; rules **53/53**; Karma **154/154**; `npm run verify`
  passed. Tests cover typed-name and owner checks, manual-billing blocking,
  billing/checkout cancellation and failure, member/owner notifications,
  immediate full access revocation, cancellation of pending invites/transfers,
  restore before/after expiry, restoration of only active-at-deletion
  memberships, purge-claim idempotency, deletion of all farm records including
  analytics, and user farm-reference cleanup. Trial-email suppression is tested
  separately.
- Staging live rehearsal (31 Dec): the owner saw the Danger zone, the Delete
  button stayed disabled for a wrong name and became enabled only for the exact
  name plus acknowledgement, deletion returned `notificationsSent: 1` and
  `notificationsFailed: 0`, the owner was routed to `/restore-farm`, a separate
  tab’s `/settings` redirected to `/dashboard` with no sidebar farm, and
  restoring via the token page returned the sidebar farm and restored owner
  roster. The staging test farm was restored and remains owned by the team E2E
  test account. No production deletion was performed.
- Production functions `request_farm_deletion`, `get_farm_restore`,
  `restore_farm` and `farm_deletion_job` are ACTIVE; `trial_email_job` is active
  with the deletion guard. The production ruleset is
  `30065919-0692-49e6-b4f3-b9da87b93d31`; both `farm_deletion_job` and
  `trial_email_job` Cloud Scheduler jobs are ENABLED at the six-hour cadence.
  The live invalid restore preview returns `FAILED_PRECONDITION`, and the live
  `/restore-farm` route and bundle are present.

## Post-completion hardening (31 December 2026)

### Invitation-email abuse cap

- Both `send_invitation` and `resend_invitation` now consume from a server-only
  **10 invitation emails per farm per UTC day** counter on
  `farms/{farmId}/teamState/main` (`invitationEmailDay`,
  `invitationEmailCount`). The check and increment run in the same transaction
  as the invitation create/extend, so concurrent calls cannot exceed the cap.
  Resends are included; otherwise an owner could bypass a send-only cap by
  repeatedly resending one invitation. The 11th request returns
  `RESOURCE_EXHAUSTED` and no email is sent.
- Failed validation (wrong role, duplicate, seat limit, read-only farm) happens
  before the quota increment and does not consume an email. A committed
  invitation whose SMTP/provider send fails still consumes the attempt.
- The cap is per farm, not per user or IP, and is not App Check. An attacker
  controlling multiple farms or accounts can still multiply the allowance;
  App Check/per-user throttling remains future work. The counter is in a
  server-only document; clients cannot read or write it.

### Billing-deletion ordering and rehearsal status

- The deletion request calls `cancel_billing_for_farm` before the Firestore
  transaction. Stripe/config failure or manual billing raises before any
  membership/deletion field is written; the regression test asserts that the
  owner remains active, no deletion is scheduled and no email is sent. The
  purge job re-cancels before hard delete. This is fail-closed, not the
  “access revoked while Stripe keeps billing” ordering.
- `cancel_billing_for_farm` retrieves the stored Stripe customer and verifies
  `metadata.app == "rationprofit"` and `metadata.farmId == farmId` before any
  subscription is touched. A corrupted/mismatched billing reference aborts
  deletion instead of canceling another farm's subscription. All live
  RationProfit customers observed on 31 Dec 2026 had matching metadata.
- The remaining uncertainty is live Stripe integration: the production account
  uses a restricted live key and the live account had **no active RationProfit
  subscriptions** at the time of this review. A live test-farm checkout +
  deletion rehearsal has not been performed. If the restricted key lacks
  subscription-cancel or Checkout-session-expire permission, deletion will fail
  closed and need operator correction before a paid customer can delete a farm.
  Do not treat the mocked Stripe tests as evidence of live-key permissions.

### Operator alert for ownership-transfer billing sync failures

- All `sync_billing_owner_contact` failures after an ownership transfer now
  emit an explicit ERROR log marker:
  `OPERATOR_ALERT ownership_transfer_billing_sync_failed` with farm, transfer
  and new-owner identifiers and the reason. This includes non-exception
  `updated: false` results (for example a missing email), not only thrown
  errors. The user-facing warning remains and does not roll back ownership.
- A Cloud Monitoring log-based alert for this marker has **not** been configured
  yet. The operations note in [OPERATIONS.md](OPERATIONS.md) gives the marker
  and routing requirement. Until configured, it is visible in Cloud Logging but
  does not push an operator notification.

### No-farm support path

- An authenticated account with no active farm (removed member, or owner after
  the farm purged) now sees a shell-wide notice with a support mailto link; the
  Settings no-farm card includes the same link. This is a support affordance,
  not a self-service recovery. After the 30-day deletion window the Auth/user
  account remains, `trialUsedAt` and the abuse cooldown remain, and the user
  cannot start a new trial or buy a plan without an existing farm. Direct
  purchase/new-farm flow remains a product gap. Legal/public wording and backup,
  Stripe and user-account retention caveats still require counsel review.

### Tests and deployment

- Backend **188 passed** (new invitation-cap, customer-linkage and operator-alert tests); rules
  **53/53**; Karma **155/155** (new no-farm support-link test); `npm run verify`
  passed. `send_invitation`, `resend_invitation` and
  `confirm_ownership_transfer` plus hosting were deployed to both projects.
  Staging live check confirms the no-farm banner and support mailto link render
  for a staging account with no active membership. No live Stripe rehearsal was
  performed.

## Feeder Loading-only restoration (31 December 2026)

### Why this changed

The first role-permission draft on 20 December 2026 (commit `823ca08`) limited
a feeder login to **Dashboard and Loading**: view the loading sheet, enter
called/loaded/refusal quantities, save a draft and confirm, with no retry or
write-off and no access to Feeds, Recipes, Scenarios, Groups, Inventory,
Accuracy, IOFC or Targets. Later the same day, commits `82d8753` and `589315b`
rewrote the role as Dashboard-only; `cd38564` then removed feeder reads from
feeds, recipes, groups, inventory and targets.

On 31 December 2026 the original documented feeder scope was restored and
implemented. The pre-20 December ability of feeder accounts to open Feeds was
not a documented permission — routes then checked sign-in but not role, and
several rules allowed any farm member to read or (for feeds/recipes) write.
That was the SECURITY-001 gap. It remains closed: **the feeder still has no
Feeds, Recipes, Scenarios, Groups, Inventory, Targets, Settings or Team page**.
The only added reads are the read-only inputs needed to render Loading.

### UI and route boundary

- `/loading` now uses `loadingGuard`, which allows owner, farm admin, consultant
  and feeder. Every other operational route and `/settings` still use
  `operatorGuard`, which redirects a feeder to Dashboard.
- The sidebar shows Loading through `canLoad()` for all four active roles. For a
  feeder the sidebar contains only Dashboard, Loading and Logout. The Dashboard
  shows a feeder-specific "Record feed loads" shortcut
  and does not load the operator counts or quick actions or the trial onboarding
  checklist.
- `/pricing` uses `pricingGuard`: it allows signed-out visitors to read the
  public pricing page and redirects an authenticated feeder to Dashboard.
  Owner, farm admin and consultant keep access. The trial banner keeps its
  trial or read-only status text for feeders but hides the Upgrade link.
  `get_billing_status` also checks the active membership role and accepts only
  owner, farm admin or consultant; a feeder calling it directly receives
  permission denied.
- On Loading, a feeder cannot see the New feeder control. Its Feeder field is
  fixed to its account-linked feeder name; a hint says the name is linked to
  the account and cannot be changed there. It auto-provisions its own
  uid-keyed feeder record (`accountUid` = uid) from its profile display name
  on first use if no linked record exists; the effective display name is
  trimmed before the email-local-part and "Feeder" fallbacks. Operator-created
  feeder names remain available to owner/farm admin/consultant.
- A feeder can select a group, enter quantities under its linked name, save
  drafts and confirm loads it created. It sees posting failures read-only: the
  failure banner, failed-load marker and retry-scan warning are visible, but
  recovery buttons are owner/farm-admin only. The failure queue and heartbeat
  are subscribed for every active role; `canRetry` gates the actions.
- The Feeder selector lists only active names. Operators can add a feeder name
  and retire (deactivate) a selected, unlinked operator-created name. Retired
  names remain available for historical rows/reports but disappear from
  new-load choices; account-linked names cannot be retired from this control.
- Owner and farm admin see **Delete draft** when the form is on a saved draft;
  it asks for confirmation and deletes only that draft. Consultant and feeder
  never see it.
- `addFeeder`, `retireFeeder`, `deleteDraft`, `retryFailures` and `markHandled`
  also guard the action in the component, in addition to visibility.

### Firestore rules boundary

- **Added reads for feeder:** `farms/{farmId}/groups`, `recipes/{recipeId}` and
  `recipes/{recipeId}/feeds`, `farms/{farmId}/inventoryItems`,
  `farms/{farmId}/feedings`, and `farms/{farmId}/feedingTriggerFailures`.
  `farms/{farmId}/feeders` was already readable by any active member. These are
  the inputs Loading needs to build the sheet, validate stock, see failures and
  resume a draft.
- **Unchanged denials:** top-level `feeds`, `inventoryTransactions`,
  `targetOverrides`, `scenarios`, `milkRecords`, `auditLog`, Team/invitation data
  and all membership/enrolment writes remain unavailable to a feeder. Role
  changes, ownership transfer and farm deletion remain server-callable only.
- **Feeder-name self-create:** a feeder-role client may create only
  `farms/{farmId}/feeders/{uid}` with its own `accountUid`, active true, a
  bounded name and only the allowed feeder fields. Operators alone maintain
  other feeder names. Feeders cannot update or delete feeder names. The rules
  permit owner/admin deletion of a feeder record, but the current UI exposes
  only adding and retiring unlinked names.
- **Feeding writes and audit fields:** every client create must set
  `createdBy` and `lastModifiedBy` to the caller and `confirmedBy` to null.
  Every update must keep `createdBy` unchanged and set `lastModifiedBy` to the
  caller; `updatedAt` is the timestamp of the latest save/confirm. A draft
  update cannot set `confirmedBy`; changing status to confirmed
  requires `confirmedBy` to be the caller's uid and previously unset. After
  confirmation, no client edit is possible. Owner/admin/consultant may resume
  and confirm any draft; a feeder may only use its linked `feederId` and
  continue a draft it created. Delete remains owner/farm-admin and draft only.
  A feeder cannot write groups, recipes, recipe lines, inventory or targets.
- **Posting attribution:** `_post_feeding_inventory` (trigger and retry helper)
  attributes consumption ledger rows and the `feeding.confirm` audit to the
  feeding's `confirmedBy`, falling back to `createdBy` for older confirmed
  records. The original creator remains on the feeding.
- **Recovery:** `retry_feeding_failures` and
  `mark_feeding_failure_handled` still require owner/farm admin in the backend
  callables. Feeders can read the failure queue for status but have no recovery
  UI or callable access.

### Verification and deployment

- Rules tests are **54/54**. The updated tests prove a feeder can self-create
  only its own linked feeder name, can create and confirm a feeding only with
  its linked `feederId` and own `createdBy`, cannot spoof either field, cannot
  complete an operator-prepared draft, cannot delete a draft or edit a
  confirmed feeding, and cannot write the underlying groups/recipes/inventory.
  A feeder can read the failure queue but cannot write it. The `createdBy`
  field is immutable in every writer's updates; an operator takeover of a
  feeder draft succeeds, keeps the feeder as creator and records the operator
  as `confirmedBy` and `lastModifiedBy`. Dedicated negative tests attempt to
  preset `confirmedBy` on a draft (including to the caller's own uid), set
  `lastModifiedBy` to a different account, and confirm with a different
  confirmer; all are rejected. The tests also keep the grace/dormant,
  scenarios, milk records, targets, audit, team and membership boundaries
  covered.
- Karma is **165/165** including the Loading role tests for auto-provisioning,
  the own-name filter, read-only failure visibility with no recovery buttons,
  operator-only feeder-name maintenance/recovery, Delete draft and Retire
  feeder visibility, feeder selection persisting after confirmation and the
  whitespace display-name fallback and the confirmed/removed-elsewhere reset
  messages. `npm run verify` passed. The backend suite
  is **190 passed**, including a test that a confirmation's inventory ledger
  and audit attribution follow `confirmedBy` rather than the feeder creator.
- **Deployed:** Firestore rules, hosting and the affected functions
  (`on_feeding_confirmed`, `scheduled_feeding_retry`,
  `retry_feeding_failures`) to `nicola-milk-farm` and `rationprofit-prod`. No
  billing function or environment file changed.
- **Staging end-to-end after the identity lock:** the same disposable test
  account (`N140qjCGMrUoMVPob9a4QfmCnvS2`) logged in as Feeder on Option A Test
  Farm. With only the operator-created "Morning Feeder" present, its first
  Loading visit auto-created `farms/{farm}/feeders/N140qjCGMrUoMVPob9a4QfmCnvS2`
  named "Option A Test" with `accountUid` equal to its uid. The Feeder field
  rendered disabled with "Option A Test" and did not offer "Morning Feeder".
  The account created and confirmed a load for a second test group. The saved
  feeding has `feederId = N140qjCGMrUoMVPob9a4QfmCnvS2`, `createdBy` the same
  uid, 8 lines, `status = confirmed`, and the trigger set `inventoryPostedAt`.
  The test farm has no inventory items, so the trigger listed the lines as not
  posted. The account's earlier pre-lock load still carries the historical
  operator-created `feederId` (xMhKQyAItQKsJjV2SQFB) and its uid in
  `createdBy`; existing records were not rewritten.
- **Staging end-to-end audit and controls:** after the audit fix, the feeder
  saved a draft on a new group and the owner resumed and confirmed it. The
  saved feeding has `createdBy` still the feeder's uid, `confirmedBy` and
  `lastModifiedBy` the owner's uid, and the `feeding.confirm` audit entry has
  `actorUid` = the owner. The owner then deleted a separate feeder-created
  draft with the new Delete draft control (the draft document was gone) and
  retired a disposable operator-created feeder name with Retire feeder (the
  record remains with `active: false` and disappeared from new-load choices).
  The operator dropdown still shows the linked "Option A Test" and the
  pre-existing unlinked "Morning Feeder". The concurrent-session path was also
  exercised live: while the feeder held an open draft, the owner confirmed it
  through the API; the feeder's stale Save draft was rejected, the specific
  "This load was confirmed by someone else" message appeared, the form reset,
  and the linked feeder identity stayed selected.
- **Residual:** an operator-created feeder name that already existed for the
  same person is not automatically merged with the account-linked record.
  Operators can retire the unlinked name from Loading, hiding it from new
  loads while keeping it for history/reports. Linking a name to an account or
  hard-deleting a feeder name from the UI is not implemented. An
  account-linked feeder record also stays in the operator selector after its
  membership is revoked and cannot be retired through the current Retire
  feeder control; a separate account-linked retirement path remains a small
  open edge.

### Feeder pricing access correction (1 January 2027)

- **Route and UI:** `FarmContextService.canViewPricing` is false only for the
  feeder role. The sidebar wraps its Plans & pricing link in that signal, so a
  feeder's sidebar contains only Dashboard, Loading and Logout. The trial
  banner keeps its trial/read-only status text for feeders but wraps its
  Upgrade link in the same signal. The public pricing page and its start-trial
  CTA are unchanged for signed-out visitors.
- **Direct URL:** `/pricing` uses `pricingGuard`. Anonymous visitors are
  allowed through. For a signed-in user, the guard waits for farm context and
  redirects a feeder to `/dashboard`; owner, farm admin and consultant remain
  allowed. No Firestore rule changed.
- **Callable:** `get_billing_status` requires an active membership whose role
  is owner, farmAdmin or consultant. A feeder receives **PERMISSION_DENIED**;
  checkout and billing-portal callables remain owner-only. A backend test
  denies a feeder and confirms a consultant can read the plan and seat count.
  Backend **190 passed** (up from 189).
- **Verification:** rules **54/54** (unchanged), Karma **165/165**, backend
  **190 passed**, `npm run verify` passed, `check-i18n` passed (940 keys) and
  the spec typecheck passed. Both user guides were regenerated and verified as
  Edition 1.6 / Edizione 1.6.
- **Live staging:** the feeder account logged in and its sidebar contained
  exactly Dashboard, Loading and Logout, with no pricing link. Its visible
  "Trial ends in 12 day(s)" banner had zero Upgrade links. Direct `/pricing`
  ended at `/dashboard`, and a direct authenticated call to
  `get_billing_status` returned HTTP 403 `PERMISSION_DENIED`. The owner's
  sidebar still had Plans & pricing, its banner had the Upgrade link, direct
  `/pricing` stayed there with the billing panel and Manage your plan button,
  and the callable returned HTTP 200 with plan `trial`. A fresh signed-out
  context loaded `/pricing` at that URL with the start-trial CTA and no Manage
  plan button.
- **Deployed:** hosting and `get_billing_status` to `nicola-milk-farm` and
  `rationprofit-prod`. Production smoke loaded
  `https://rationprofit-prod.web.app/pricing` (HTTP 200, start-trial CTA
  present); an unauthenticated production call to `get_billing_status`
  returned HTTP 401 `UNAUTHENTICATED`.
