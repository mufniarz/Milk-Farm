# Settings — current scope and candidates

**Audited:** 30 December 2026. The sidebar **Settings** page (`/settings`) is
for farm-scoped settings and is editable by the owner and farm admin; other
members see it read-only if they open it directly. All signed-in users have a
**Plans & pricing** sidebar link, which opens the billing panel on `/pricing`.
The duplicate Plan panel was removed from the dashboard.

## What Settings contains now

| Setting | Scope | Storage / API | Used by | Who edits |
|---|---|---|---|---|
| Farm name | Farm | `farms/{farmId}.name`, client update limited by rules to `name` and `onboarding` | Sidebar farm label and the Settings page itself | Owner / farm admin |
| IOFC milk price default | Farm | `farms/{farmId}.milkPricePerKg` via `set_farm_milk_price` callable (audit entry `farm.milk_price_changed`) | Default for new IOFC calculations | Owner / farm admin |

These are the only existing farm-level settings with a backing store today.
The milk-price default was previously editable only on the IOFC page; Settings
now exposes the same audited callable.

## Candidates for the next pass

### 1. Account profile

- **Display name** — `users/{uid}.displayName` and the Firebase Auth display
  name are set at registration, but there is no update method or UI. This is a
  good next Settings item because the dashboard greeting reads it.
  - Needs an Auth + Firestore update and a refresh of the user profile; the
    Firestore rules already allow non-farm profile fields to be updated.
  - Keep email read-only here; changing account email is a separate identity
    and verification flow.
- **Email address** — show read-only; changing it needs a re-verification flow.
- **Security** — for email/password accounts, a “Send password reset” action
  could reuse the existing reset flow. Google-only accounts should show their
  provider instead.

### 2. Email preferences

- **Marketing consent** — `users/{uid}.marketingConsent` is captured at signup
  and gates days 21+. Google signups always get `false`; there is no in-app way
  to change it.
- **Trial-email opt-out** — the signed unsubscribe link writes
  `trialEmailOptOutAt` and clears `marketingConsent`. There is no in-app view of
  the current state.
- An in-app Email preferences section would need a small callable or tightly
  scoped rule for consent changes, clear wording about transactional vs
  marketing mail, and should preserve the existing unsubscribe semantics. This
  is worth doing before marketing volume grows; do not implement it as a raw
  client write.

### 3. Language

- The UI language switch already exists in the toolbar and auth screens and is
  persisted per browser in `localStorage` (`rationprofit.lang`).
- `users/{uid}.language` is set at signup and used for sample-data seeding, but
  changing the toolbar language does not update the profile, and the trial email
  content is not currently localized from it.
- **Recommendation:** do not add a duplicate language control to Settings yet.
  First decide whether profile language should drive future email localization;
  then either make the toolbar update the profile or remove the unused profile
  assumption.

### 4. Team and invitations

- Members, invitations, roles, ownership transfer and farm deletion are Phase 3
  and are not implemented. Settings has no team section yet because there is no
  invitation flow to back it.
- When Phase 3 lands, Settings is the natural home for:
  - members and pending invitations, resend/revoke;
  - role changes (owner/farm admin/consultant/feeder);
  - seat usage and limits;
  - ownership transfer;
  - owner-initiated farm deletion with typed-name confirmation.

### 5. Read-only/contextual items (not editable settings)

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

### 6. Not yet backed by a feature

- Notification preferences (no notification system).
- Account deletion or self-serve data export (not implemented).
- Farm deletion / ownership transfer (Phase 3).
- Units such as `$/cwt` or `$/ton` (deliberately deferred; the app uses `$/kg`).

## Suggested order

1. **Account display name** — small, uses existing profile/Auth fields, makes
   the Settings page useful beyond the farm record.
2. **Email preferences** — small backend addition with real consent value.
3. **Team & invitations** — larger Phase 3 feature; this is also the direct
   answer to the current “how do we invite others?” gap.
4. Revisit language sync and data/privacy controls when email localization and
   account deletion/export are designed.
