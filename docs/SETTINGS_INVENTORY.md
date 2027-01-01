# Settings — current scope and candidates

**Updated:** 1 January 2027. The sidebar **Settings** page (`/settings`)
contains farm-scoped settings editable by the owner and farm admin; consultants
can open it directly read-only, while feeders are redirected by
`operatorGuard`. It also contains a personal **Email preferences** card for the
signed-in user and, for owners/farm admins, a **Team** card for invitations,
members and seat usage. Owner, farm admin and consultant have a **Plans &
pricing** sidebar link, which opens the billing panel on `/pricing`. Feeder
accounts do not see the link or page, have no trial-banner Upgrade action, and
are denied by `get_billing_status`. The duplicate Plan panel was removed from
the dashboard.

## What Settings contains now

| Setting | Scope | Storage / API | Used by | Who edits |
|---|---|---|---|---|
| Farm name | Farm | `farms/{farmId}.name`, client update limited by rules to `name` and `onboarding` | Sidebar farm label and the Settings page itself | Owner / farm admin |
| IOFC milk price default | Farm | `farms/{farmId}.milkPricePerKg` via `set_farm_milk_price` callable (audit entry `farm.milk_price_changed`) | Default for new IOFC calculations | Owner / farm admin |
| Email preferences | Account | `users/{uid}.marketingConsent` + `marketingConsentAt` via `set_email_preferences` callable; `trialEmailOptOutAt` is the global unsubscribe marker | Trial email scheduler (marketing milestones); Settings | Signed-in user (any role that can open Settings) |
| Team, ownership and farm deletion | Farm | `invitations/{token}`, `ownershipTransfers/{token}`, `farmMembers/{farmId}_{uid}` and deletion fields on the farm via team callables; roster/seat data via `get_team`; restore links use `/restore-farm` | Roster, pending invites, roles, seat usage, ownership transfer and the owner Danger zone in Settings; acceptance/confirmation on `/accept-invite` and `/confirm-ownership`; restore page | Owner; farm admin for consultant/feeder invitations, roles and removal only |

The milk-price default was previously editable only on the IOFC page; Settings
now exposes the same audited callable. The account-level email preferences
card is described below. The Team card is a management surface, not a
preference; its current scope and remaining work are in section 3.

## Email preferences — implemented (30 Dec 2026)

- The Settings page now has an **Email preferences** card. It shows the
  signed-in user's `marketingConsent` and writes changes through the
  `set_email_preferences` callable; the callable writes only server-owned
  `marketingConsent` and `marketingConsentAt` fields.
- Users who declined marketing at signup (including Google signups) can opt in
  later, and can opt out with the same toggle. No client-side write to consent
  fields was added, and the rulesets continue to deny them.
- Accounts that used the global unsubscribe link (`trialEmailOptOutAt`) see an
  opt-out message instead of a toggle, with a contact-support link. The
  callable refuses marketing opt-in for those accounts. Re-subscribing after a
  global unsubscribe still requires contacting support.
- `start_trial` records `marketingConsentAt` at signup and the unsubscribe
  handler updates it on global opt-out.
- Live staging verification: marketing consent changed from false to true,
  saved with a server timestamp, and persisted after reload. A globally
  unsubscribed staging account showed the opt-out message and no toggle.
- **Recorded trade-off:** accounts that used the global unsubscribe link must
  contact support to re-opt-in. This is more protective than GDPR requires
  (withdrawal must be as easy as granting consent; it does not require opt-in
  parity). It prevents accidental re-enrollment. Revisit if support requests to
  receive email again become a pattern; an explicit re-consent confirmation in
  Settings could replace support mediation without silently re-enrolling users.

## Candidates for the next pass

### 1. Account profile

- **Display name** — `users/{uid}.displayName` and the Firebase Auth display
  name are set at registration, but there is no update method or UI. The
  dashboard greeting reads it, and the trial-email greeting has safe fallbacks
  for missing and email-address-like names. This is a nice-to-have, not urgent.
  - Needs an Auth + Firestore update and a refresh of the user profile. After
    the security hardening, client writes are limited to login/profile-sync
    fields (`displayName`, `language`, `lastLoginAt`, and auth-matching
    `uid`/`email`); server-owned trial and consent fields cannot be changed.
  - Keep email read-only here; changing account email is a separate identity
    and verification flow.
- **Email address** — show read-only; changing it needs a re-verification flow.
- **Security** — for email/password accounts, a “Send password reset” action
  could reuse the existing reset flow. Google-only accounts should show their
  provider instead.

### 2. Language

- The UI language switch already exists in the toolbar and auth screens and is
  persisted per browser in `localStorage` (`rationprofit.lang`).
- `users/{uid}.language` is set at signup and used for sample-data seeding, but
  changing the toolbar language does not update the profile, and the trial email
  content is not currently localized from it.
- **Recommendation:** do not add a duplicate language control to Settings yet.
  First decide whether profile language should drive future email localization;
  then either make the toolbar update the profile or remove the unused profile
  assumption.

### 3. Team and invitations

- **Implemented 31 December 2026 (team slice 1A):** the Team card is available
  to an active owner or farm admin. It shows seat usage, active members with
  role and join date, pending invitations with expiry, and an invite form.
  Pending invitations can be resent (same token, new 7-day expiry) or canceled.
  Only active memberships consume seats; pending invitations do not. The owner
  can invite a farm admin, consultant or feeder; a farm admin can invite only a
  consultant or feeder and cannot manage an owner-issued farm-admin invitation.
  Invites are blocked in grace/dormant/expired-trial states and at the plan's
  seat limit; acceptance checks the seat state again inside a transaction.
- **Acceptance:** `/accept-invite?token=...` works signed-out. An existing
  account signs in with the invited email; a new account uses an
  invitation-only Auth signup with no farm, no trial and no additional
  attestation. A signed-in account with the wrong email sees the invited address
  and a switch-account action. Acceptance creates/reactivates the membership,
  marks the invitation accepted, targets the new farm and updates the server
  owned active-farm profile field.
- **Seat limits:** Starter 3, Professional 10, Enterprise unlimited; trial and
  legacy are unlimited. These are active seats including the owner. The seat
  claim on `/pricing` and the dairy page is now backed by this implementation.
- **Implemented 31 December 2026 (team slice 1B):** member rows now offer
  `Change role` and `Remove` actions according to the caller's authority. The
  owner can change/remove any active non-owner except themselves; a farm admin
  can change/remove consultants and feeders only. Owners cannot remove
  themselves, and the owner role cannot be changed by these actions. Removal
  keeps the membership document with `status: 'revoked'`; inviting that email
  again reactivates the same document. Removing a member frees a seat and
  immediately clears a downgrade seat hold if the active count now fits; it
  also moves that member's active-farm profile to another active membership or
  clears it. Removing a pending ownership-transfer target is blocked until the
  transfer is canceled.
- **Ownership transfer:** owner-only. The owner sends a transfer request to an
  active non-owner member from the Team card. One transfer may be pending per
  farm. The target receives a seven-day email link (`/confirm-ownership`) and
  must sign in as the target account to confirm. The owner can resend or cancel
  while it is pending. Confirmation swaps the old owner to farmAdmin and the
  target to owner, updates `farms/{farmId}.ownerUid`, makes the farm the target's
  active farm and writes an audit entry. The farm's plan, trial dates and
  billing arrangements carry over; if a Stripe customer exists, its billing
  email is moved to the new owner's account email after the transfer commits.
  A Stripe failure is shown to the new owner as a warning rather than hiding
  the completed transfer.
- **Implemented 31 December 2026 (team slice 1C):** the owner-only Danger zone
  in Settings requires the exact farm name and an acknowledgement before
  deleting. The callable verifies ownership and name, cancels active Stripe
  subscriptions and open Checkout sessions (blocking manual-billing farms and
  directing them to support), revokes all active memberships immediately,
  cancels pending invitations and ownership transfers, schedules permanent
  deletion in 30 days, emails all active members and sends the owner a restore
  link. The owner is taken straight to the restore page after deletion; a
  separate tab shows normal Settings access is gone.
- **Restore and purge:** `/restore-farm` requires the owner account and the
  emailed token, and closes at the 30-day deadline. Restoring reactivates the
  memberships that were active at deletion, clears the deletion fields, restores
  the owner's active farm and makes the farm usable again. Canceled invitations,
  ownership transfers and subscriptions do not come back. A scheduled job
  (`farm_deletion_job`, every six hours) atomically claims due farms, rechecks
  billing, removes farm memberships, invitations, ownership-transfer records and
  user farm references, then recursively deletes the farm document and all
  subcollections. While deletion is pending, clients cannot read or rename the
  farm document.
- **Policy note:** the 24-month dormant-data deletion job for inactive farms is
  still a separate, unimplemented feature. Owner-initiated deletion is a
  customer deletion request; backups and billing/tax records follow the
  retention policy. Legal review should check the public retention wording
  against the new self-serve path.

### 4. Read-only/contextual items (not editable settings)

- **Currency** — USD/EUR is fixed at farm creation and must not be an editable
  setting after billing starts. Show it read-only if needed.
- **Plan and billing** — owner, farm admin and consultant use the sidebar
  **Plans & pricing** link (or the trial banner); plan changes belong in the
  pricing/billing panel, not Settings. Feeder accounts have no pricing link,
  billing information or Upgrade action.
- **Feed table columns** — currently persisted per browser in `localStorage`.
  A “reset column preferences” action could live here later, but it is not a
  high-value setting.
- **Legal & privacy** — Privacy, Terms, DPA and Retention links already exist in
  the sidebar footer; they can be repeated in Settings if a Privacy/Data section
  is added.

### 5. Not yet backed by a feature

- Notification preferences (no notification system).
- Account deletion or self-serve data export (not implemented).
- Units such as `$/cwt` or `$/ton` (deliberately deferred; the app uses `$/kg`).

## Suggested order

1. **Account display name** — small, uses existing profile/Auth fields; a
   nice-to-have rather than urgent.
2. **Full billing-frontend coverage** — checkout/portal callable paths and
   `hasFeature` reactivity; role/plan visibility is now covered.
3. Revisit language sync and data/privacy controls when email localization and
   account deletion/export are designed.
