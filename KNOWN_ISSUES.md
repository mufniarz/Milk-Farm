# Known issues — security and authorization audit trail

This is the current record of security-relevant issues and why the rules are
strict. The historical guide-test issue archive is at
[docs/test-results/guide-test/KNOWN_ISSUES.md](docs/test-results/guide-test/KNOWN_ISSUES.md).

## [RESOLVED] ROLE-001 — Feeder login could not record feed loads (31 Dec 2026)

**Severity:** Product/authorization / High

**Status:** Resolved 31 Dec 2026; rules, hosting and the affected functions
deployed to staging and production.

The original 20 December role draft limited a feeder to Dashboard and Loading.
Later the same day, commits `82d8753` and `589315b` changed the feeder to
Dashboard-only, and `cd38564` restricted feeder reads. The invite UI continued
to offer "Feeder", so a real feeder account could sign in but could not record
what it fed.

On 31 December 2026 the original documented scope was restored:

- `/loading` uses `loadingGuard` for owner, farm admin, consultant and feeder;
  the sidebar shows Loading and the feeder Dashboard has a Loading shortcut.
  Feeds, Recipes, Scenarios, Groups, Inventory, Accuracy, IOFC, Targets,
  Settings and Team redirect a feeder to Dashboard.
- A feeder may read the Loading inputs (farm groups, recipes and recipe lines,
  inventory items, feeder names and feedings) plus the read-only failure queue.
  It can create a feeding draft, update a draft it created and confirm it only
  under its linked `feederId` and its own `createdBy`, while the farm is
  writeable. It cannot delete a feeding, edit a confirmed feeding, change
  `feederId`/`createdBy` or write any other operational collection.
- Each feeder login is linked to its own uid-keyed feeder name (`accountUid` =
  its uid), automatically created from its profile display name on the first
  Loading visit. The Feeder field is fixed to that name and the New feeder
  control is hidden. Operator-created feeder names remain for owner, farm admin
  and consultant when recording loads for people without logins. Adding or
  editing those other names, retrying or resolving posting failures, writing
  off, marking handled and acknowledging remain unavailable to a feeder. The
  failure queue (previously hidden) is now visible read-only to feeders; it is
  not writable.
- Feeding audit fields are now consistent for every writer: `createdBy` is the
  immutable original creator, `lastModifiedBy` is the latest saver/confirmer
  and `confirmedBy` is set once at confirmation. An operator can take over and
  confirm a feeder's draft while the feeder remains `createdBy`; the operator
  becomes `lastModifiedBy` and `confirmedBy`. The inventory trigger attributes
  posting rows and the `feeding.confirm` audit to `confirmedBy` (falling back
  to `createdBy` on legacy confirmed feedings).
- Loading now provides **Delete draft** to owner and farm admin (rules already
  allowed draft deletion for those roles) and **Retire feeder** to owner, farm
  admin and consultant for unlinked operator-created names. Retired names leave
  the new-load selector but remain available to historical loads and reports.
- **Feeds page access was not restored.** The original feeder matrix listed
  Feeds as no access; the pre-20 December ability to open it was the
  SECURITY-001 implementation gap. The feeder reading recipe/group/stock data
  for Loading does not grant a Feeds, Recipes, Groups or Inventory page.
- [ROLE_PERMISSIONS.md](docs/ROLE_PERMISSIONS.md) now records the original
  Dashboard + Loading scope, the historical Dashboard-only revision and this
  restoration. User guides are now Edition 1.6 / Edizione 1.6; the in-app
  Loading guide and Team role descriptions use the same model.

**Verification:** rules **54/54**, Karma **165/165**, backend **190 passed**
and `npm run verify` passed. Rules, hosting and the affected confirmation/retry
functions were deployed to staging and production. A staging test account was invited and accepted as
Feeder, saw Dashboard, Loading and Plans & pricing (pricing was visible to
feeders then; it was removed on 1 January 2027) and was redirected from
Feeds and Settings. After the identity lock it visited Loading with only an
operator-created "Morning Feeder" present; the app provisioned "Option A Test"
as its own uid-keyed feeder record, showed a disabled Feeder field with that
name, and the account confirmed a load whose saved record has `feederId` and
`createdBy` equal to its uid. The trigger ran and marked the untracked test
lines as not posted because the farm has no inventory items. A pre-lock load
still carries the historical operator-created feeder name; existing records
were not rewritten. After the audit fix, the feeder saved a draft and the owner
resumed and confirmed it; the saved feeding kept `createdBy` as the feeder uid
and recorded the owner in `confirmedBy` and `lastModifiedBy`. The
`feeding.confirm` audit entry was attributed to the owner. The owner then
deleted a separate feeder draft through the new Delete draft control and
retired an unlinked operator-created feeder name; it disappeared from the
new-load selector while "Morning Feeder" and the account-linked "Option A
Test" remained. The rules suite includes explicit negative tests that a draft
update cannot preset `confirmedBy` (even to the caller's own uid), that
`lastModifiedBy` must be the caller, and that a confirm with a different
confirmer is rejected. Loading now shows a specific reset message when another
session confirms or removes the open draft. On 1 January 2027, Plans & pricing
was removed from the feeder scope: the sidebar shows only Dashboard, Loading
and Logout, a direct `/pricing` visit redirects to Dashboard, the trial banner
hides its Upgrade link, and `get_billing_status` denies feeders. The backend
suite covers the feeder denial and consultant access. Hosting and that
callable were deployed to staging and production on 1 January 2027. Live
staging verification confirmed the feeder had only Dashboard, Loading and
Logout in its sidebar, had no Upgrade action, was redirected from `/pricing`
to Dashboard, and received permission denied from the callable; the owner
retained the pricing page and billing panel, and signed-out `/pricing` still
opened the public page.

**Residual:** if an operator had already created a feeder name for the same
person, that unlinked name is not automatically merged with the account-linked
record. Operators see both; the feeder sees only its own linked name. Operators
can retire the unlinked name from Loading, which hides it from new loads while
keeping history; automatic link/merge and hard deletion of feeder names are not
implemented. An account-linked feeder record also stays in the operator
selector after that membership is revoked and cannot be retired through the
current Retire feeder control; this accepted residual needs a separate
account-linked retirement path if it becomes a problem.

## [RESOLVED] SECURITY-002 — Farm update rule was too permissive (30 Dec 2026)

**Severity:** Security / High  
**Status:** Resolved and deployed to staging and production on 30 Dec 2026.

The `farms/{farmId}` update rule allowed an owner or farm-admin browser client
to write **any** field. Each of these was an independent path to free access:

- `plan` — self-upgrade to a higher paid plan;
- `featureGrants` — set `{all: true}` to unlock everything;
- `planStatus` — set `active` to bypass trial expiry;
- `trialEndsAt` — extend a trial indefinitely;
- `graceEndsAt` — make the grace period never end;
- `currency` — change the farm's billing/display currency.

**Fix:** client farm updates are limited to the top-level fields `name` and
`onboarding`; owner/farm-admin role, `ownerUid` immutability and name length
(1–100 characters) are still enforced. Plan, trial, billing, currency and
feature-grant fields are Admin SDK/webhook-only. This strict rule exists
because of SECURITY-002 — do not widen the allowlist without reviewing this
entry. The farm settings page exposes only `name` and the audited milk-price
callable.

**Tests:** rules suite **50/50**, including new assertions that plan,
planStatus, featureGrants and combined field tampering fail while name and
onboarding updates succeed.

**Discovery / exploitation:** found by code review during the farm-name
settings work, not by an existing test. Production had 0 external trials while
the rule was live; its three farms were operator-created trials. No evidence of
exploitation was found in the production data checked on 30 Dec 2026.

**Follow-up audit:** [docs/SECURITY_RULES_AUDIT.md](docs/SECURITY_RULES_AUDIT.md)

## [RESOLVED] SECURITY-003 — User profile writes were not field-whitelisted (30 Dec 2026)

**Severity:** Security / High  
**Status:** Resolved and deployed to staging and production on 30 Dec 2026.

The `users/{uid}` update rule only required the `farmId` to stay unchanged.
A browser client could also rewrite server-owned profile fields, including
`trialUsedAt` (the per-account trial marker), `marketingConsent`,
`trialEmailOptOutAt`, `usAttestationAt` and `createdAt`. The create rule had no
field allowlist either.

**Fix:** updates are limited to the login/profile-sync fields `uid`,
`displayName`, `email`, `language` and `lastLoginAt`. `uid` may only be set to
the authenticated UID; `email` may only be changed to the authenticated email;
`language` must be `en` or `it`. The farm assignment and all trial, consent,
opt-out and attestation fields are server-only. Create is limited to the same
self-service fields plus `farmId` for a farm owned by the user, with the email
matching the authenticated email.

**Consequence for future UI:** email preferences and display-name editing must
use a callable (or a future approved self-service rule) rather than arbitrary
client profile writes. The email-preference card now uses
`set_email_preferences`; display-name editing remains unimplemented and is
recorded in [docs/SETTINGS_INVENTORY.md](docs/SETTINGS_INVENTORY.md).

**Tests:** rules suite **50/50**, including allowed profile sync and rejected
trial/consent/farm/email/uid tampering plus create allowlist checks.

## [RESOLVED] SECURITY-004 — Server-owned analytics event types were client-writable (30 Dec 2026)

**Severity:** Security / High (gate-metric integrity)  
**Status:** Resolved and deployed to staging and production on 30 Dec 2026.

The `analyticsEvents` create rule allowed a browser client to write any
allowlisted type directly, including `trial_started`, `trial_expired`,
`trial_converted` and `subscription_active`. The generic
`record_trial_event` callable likewise accepted all allowed types, so a member
could submit a conversion event. That could corrupt the trial-conversion gate
metrics even without granting paid access.

**Fix:** all direct client writes to `analyticsEvents` are denied
(`allow create: if false`); all reads/updates/deletes were already denied. The
generic callable accepts only the five client-emitted types:
`feed_created`, `feed_imported`, `recipe_saved`, `group_created`,
`targets_viewed`. The other allowlisted types are server-owned:
`trial_started`, `trial_expired`, `trial_converted`, `subscription_active` and
`first_own_recipe_saved`; `checkout_started` is now emitted server-side by
`create_checkout_session`. The dedicated first-value callable still verifies
the recipe before emitting.

**Tests:** rules suite **50/50** and backend **147 passed**, including
rejection of every server-owned type through the generic callable and direct
client-write denial. Production analytics checked on 30 Dec 2026 had only
expected `server` and `stripe` sources.

## [RESOLVED] SECURITY-005 — Grace/dormant write gates were missing beyond feeds (30 Dec 2026)

**Severity:** Security / Medium (lifecycle enforcement)  
**Status:** Resolved and deployed to staging and production on 30 Dec 2026.

The documented read-only lifecycle for `grace` and `dormant` farms was enforced
on `feeds`, but not on other client-writable farm collections. A browser client
for an expired or cancelled farm could still create/update/delete recipes,
recipe feed lines, groups, feeders, feedings and milk records.

**Fix:** `isWriteableState(farmId)` is now required on every create/update/
delete path for those collections, maintaining the existing role and
farmId-immutability checks. `feeds` already had it. This does not grant paid
features; it enforces the read-only promise after trial expiry/cancellation.

**Tests:** rules suite **50/50**, including active-success and
grace/dormant-denial cases for each collection and recipe feed lines.

## Open security-adjacent items (not regressions)

- Per-IP trial throttling on `start_trial` is not implemented; the 90-day
  email-hash cooldown is live and blocks the same normalized email, not a
  genuinely different email. Invitation emails now have a per-farm cap of 10 per
  UTC day (new invites and resends), but there is still no per-user/IP limit or
  App Check enforcement.
- There is no operator-only script yet to clear a trial cooldown or
  `users/{uid}.trialUsedAt` for a legitimate exception.
- All six team-management capabilities shipped on 31 Dec 2026: invitations,
  acceptance, roster/seats (1A); role changes, member revocation and two-step
  ownership transfer (1B); owner-initiated farm deletion with a 30-day restore
  window and scheduled purge (1C). Membership, invitation, ownership-transfer,
  team-state, role and farm-deletion writes remain server-only; future team
  features must use callables/Admin SDK and must not add client writes to roles
  or status.
- Ownership transfer is billing-aware but not fully self-healing: if the farm
  has a Stripe customer, the billing contact email is updated after the
  Firestore transfer commits. A Stripe failure leaves the transfer complete and
  shows the new owner a warning to contact support; it does not roll back the
  ownership change. No live ownership transfer has been performed in
  production. All sync failures now emit an ERROR log marker
  (`OPERATOR_ALERT ownership_transfer_billing_sync_failed`); a log-based alert
  for that marker has not been configured.
- Marketing-consent self-service is implemented through
  `set_email_preferences` and the Settings email-preferences card. Accounts
  that used the global unsubscribe link (`trialEmailOptOutAt`) cannot re-enable
  email from Settings and are directed to contact support.
- Confirmed feedings are immutable to clients, and there is no correction UI
  for a confirmed quantity for any role. A wrong confirmation currently needs
  an operator inventory adjustment or support/Admin SDK intervention; a proper
  correction workflow remains an open product gap (not a feeder regression).
  Draft deletion is separate and is now available to owner/farm admin on
  Loading; confirmed feedings cannot be deleted or edited.
- The dormant-data deletion job is not implemented; the retention policy is
  recorded in [docs/legal/README.md](docs/legal/README.md).
- Owner-initiated farm deletion is not account deletion. User accounts, Stripe
  customers/invoices and webhook records, support communications and the
  separate trial-abuse hash remain after the scheduled farm purge; backups are
  overwritten on the normal cycle (up to 90 days). The public retention wording
  should be reviewed against this self-serve path. Deletion notifications use
  SMTP and are best-effort; a transport failure is logged and reported to the
  caller, but the request does not roll back. No live deletion was performed in
  production during implementation.
- A user whose farm was purged cannot self-serve a new trial or purchase: the
  Auth/user account remains with `trialUsedAt`, no active farm exists, and
  Checkout requires a farm. The no-farm UI now points to support, but a direct
  new-farm purchase flow is not built. Support handling is manual.
