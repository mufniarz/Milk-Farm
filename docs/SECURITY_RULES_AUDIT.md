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
  `get_invitation` preview, which requires a 256-bit invitation token. All
  mutating callables check an active owner or farm-admin membership.
- Owners may invite `farmAdmin`, `consultant` or `feeder`. Farm admins may
  invite only `consultant` or `feeder`. A farm operator cannot invite `owner`;
  ownership transfer is not implemented.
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
- Role changes, member revocation, ownership transfer and farm deletion are not
  implemented. They must remain callable/Admin-only writes; no client write to
  `farmMembers` or `invitations` should be added for them. Ownership transfer
  and deletion need their own audited, owner-only design.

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
