# Settings — current scope and candidates

**Audited:** 30 December 2026. The sidebar **Settings** page (`/settings`)
contains farm-scoped settings editable by the owner and farm admin; consultants
can open it directly read-only, while feeders are redirected by
`operatorGuard`. It also contains a personal **Email preferences** card for the
signed-in user. All signed-in users have a **Plans & pricing** sidebar link,
which opens the billing panel on `/pricing`. The duplicate Plan panel was
removed from the dashboard.

## What Settings contains now

| Setting | Scope | Storage / API | Used by | Who edits |
|---|---|---|---|---|
| Farm name | Farm | `farms/{farmId}.name`, client update limited by rules to `name` and `onboarding` | Sidebar farm label and the Settings page itself | Owner / farm admin |
| IOFC milk price default | Farm | `farms/{farmId}.milkPricePerKg` via `set_farm_milk_price` callable (audit entry `farm.milk_price_changed`) | Default for new IOFC calculations | Owner / farm admin |
| Email preferences | Account | `users/{uid}.marketingConsent` + `marketingConsentAt` via `set_email_preferences` callable; `trialEmailOptOutAt` is the global unsubscribe marker | Trial email scheduler (marketing milestones); Settings | Signed-in user (any role that can open Settings) |

These are the only existing farm-level settings with a backing store today.
The milk-price default was previously editable only on the IOFC page; Settings
now exposes the same audited callable. The account-level email preferences
card is described below.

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

- Members, invitations, roles, ownership transfer and farm deletion are Phase 3
  and are not implemented. Settings has no team section yet because there is no
  invitation flow to back it.
- **Urgency:** invitations are not needed for solo farmers, and the first US
  cohort may be solo. The practical trigger is the first paying customer with a
  team (or a quiet week before traffic arrives if the team wants to start
  earlier). It is the biggest remaining feature, but not a traffic blocker.
- When Phase 3 lands, Settings is the natural home for:
  - members and pending invitations, resend/revoke;
  - role changes (owner/farm admin/consultant/feeder);
  - seat usage and limits;
  - ownership transfer;
  - owner-initiated farm deletion with typed-name confirmation.

### 4. Read-only/contextual items (not editable settings)

- **Currency** — USD/EUR is fixed at farm creation and must not be an editable
  setting after billing starts. Show it read-only if needed.
- **Plan and billing** — use the sidebar **Plans & pricing** link (or the trial
  banner); plan changes belong in the pricing/billing panel, not Settings.
- **Feed table columns** — currently persisted per browser in `localStorage`.
  A “reset column preferences” action could live here later, but it is not a
  high-value setting.
- **Legal & privacy** — Privacy, Terms, DPA and Retention links already exist in
  the sidebar footer; they can be repeated in Settings if a Privacy/Data section
  is added.

### 5. Not yet backed by a feature

- Notification preferences (no notification system).
- Account deletion or self-serve data export (not implemented).
- Farm deletion / ownership transfer (Phase 3).
- Units such as `$/cwt` or `$/ton` (deliberately deferred; the app uses `$/kg`).

## Suggested order

1. **Account display name** — small, uses existing profile/Auth fields; a
   nice-to-have rather than urgent.
2. **Full billing-frontend coverage** — checkout/portal callable paths and
   `hasFeature` reactivity; role/plan visibility is now covered.
3. **Team & invitations** — larger Phase 3 feature; start when a paying team or
   a quiet week before traffic makes it worthwhile.
4. Revisit language sync and data/privacy controls when email localization and
   account deletion/export are designed.
