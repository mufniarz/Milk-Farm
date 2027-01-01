# Operations — queue health, alerts and recovery

## Retry-scan heartbeat

`scheduled_feeding_retry` writes `system/feedingRetryScan` after every run:

- `lastRunAt` — server timestamp;
- `lastRunStatus` — `ok` or `error`;
- `docsScanned`;
- `error` on failure.

The loading sheet reads it. If open failures exist and the heartbeat is older
than 15 minutes (three missed 5-minute cycles) or the last status is `error`,
the sheet shows "retry scan is not running — inventory posting may be
delayed." A missing document is treated as stale.

This heartbeat is the minimum signal. It does not replace an alert.

## Alert IAM and channel

The script needs `roles/monitoring.alertPolicyEditor` and
`roles/monitoring.notificationChannelEditor` (or the specific
`monitoring.alertPolicies.create` / `monitoring.notificationChannels.create`
permissions), plus `roles/logging.viewer` if the operator needs to inspect the
underlying log entries. Grant them to the deployment account, then run the
script with an operator email.

The out-of-band alert is a precondition for the first invoice, not for the
free design-partner pilot. Owner: the farm operator. Blocker: operator email
and the Monitoring IAM grant; resolve at the first paying customer. The gate is **delivery**, not creation: cause one
synthetic error (or use a `--test` run once the script supports it) and
confirm the operator receives it. A policy that has never fired does not
satisfy the gate.

## Log-based alert (required console step)

Create a Cloud Monitoring log-based alert with:

```
resource.type="cloud_run_revision"
resource.labels.service_name="scheduled-feeding-retry"
severity>=ERROR
```

Route it to the operator's email or a Slack webhook. The alert fires when the
scheduled function throws, including the `FAILED_PRECONDITION` index failure
that silently disabled the scan in the first production deploy.

The helper `scripts/setup-monitoring-alert.sh` creates an email channel and
the log-based policy; run it once with an operator account that has
Monitoring Admin:

```
OPS_EMAIL=ops@example.com ./scripts/setup-monitoring-alert.sh
```

It has not been run in this session: the available service account lacks
Monitoring permissions and the operator email/channel is not configured.
Until it is run, the in-app heartbeat banner is the only signal.

## Scope of `system`

`system/feedingRetryScan` is a global singleton. It contains only scan
health, never farm data. The `system` collection is global-only; per-farm
state must stay under `farms/{farmId}`.

`scripts/check-firestore-indexes.cjs` is a repository guard: it proves the
repo carries the required indexes, not that the deployed project does. The
heartbeat is the production check; keep both.

## Deploy gate

1. `npm run verify` (includes `scripts/check-firestore-indexes.cjs`; the
   `feedingTriggerFailures.status` COLLECTION_GROUP override is required).
2. `firebase deploy --only firestore:indexes`, then confirm the scan indexes
   are READY.
3. `firebase deploy --only functions` (11 callables + trigger + scheduler).
4. `firebase deploy --only firestore:rules,hosting`.
5. Authenticated smoke: farm read, draft + confirm feeding, trigger posting,
   milk write/read, failure queue scan.

## Rollback

Keep the previous functions revision and the previous rules release. A
rollback of functions is a redeploy of the prior source revision; a rules
rollback is the prior rules file. There is no staging project; production is
the only environment and the smoke script is the gate.


## Failure retention

`functions/retention.py` (`should_expire_failure`) defines the 90-day rule:
resolved/dead failures expire, except `manual-adjustment` and `written-off`.
Scheduled cleanup is deployed in staging (`scheduled_failure_cleanup`) and
verified on 2026-11-27: expired resolved and expired dead documents were
deleted; `manual-adjustment`, `written-off` and young documents remained.
Smoke documents were removed.


## Alert delivery (2026-11-27)

- Operator email: `marcin.ufniarz@savvyworker.com`.
- Email channel: `projects/nicola-milk-farm/notificationChannels/14355749898937653947`.
- Alert policy: `projects/nicola-milk-farm/alertPolicies/14049935868585474179`
  (`Milk Farm feeding retry scan errors`, log-match on
  `scheduled-feeding-retry` severity >= ERROR, 300s rate limit).
- Synthetic ERROR log emitted to `scheduled-feeding-retry` at 2026-11-27
  23:45 UTC.
- **Owner:** `marcin.ufniarz@savvyworker.com` owns both the operator email and
  Monitoring IAM.
- **Delivery confirmed 2026-11-27:** operator received the “Log alert fired”
  email for incident `projects/nicola-milk-farm/alerts/0.ofhsi88rjivm`
  (openTime 2026-11-27T00:01:08Z). Alert delivery is closed.


## Production (2026-11-27)

The alert gate is **satisfied**: email channel, policy, synthetic incident and
inbox delivery are all confirmed. Production is still not created; that is now
an environment/decision item, not an alert blocker.


## CSV renderer of record (2026-11-27)

Accepted risk: **LibreOffice is the renderer of record for the CSV fixture.**
The file is correctly shaped for Excel `it-IT` (BOM, `;`, comma decimals) and
column splitting is verified. LibreOffice's CSV filter renders comma decimals
with a dot under its document locale, so it cannot prove Excel's decimal
display. The Excel `it-IT` open is deferred to first user acceptance; the file
must not be changed on the basis of the LibreOffice render.


## Builder DOM spec — accepted gap (2026-11-27)

Deferred to first user acceptance. Existing coverage: `ScenarioDraftController`
specs, `loadScenarioFlow` specs and `buildBuilderScenarioPayload` spec. There
is no mounted-panel DOM test for save/load/discard. DOM-level verification must
be added before any further builder UI change ships.


## PDF ship checklist

Before sending a generated guide PDF:

```bash
pdftotext <guide>.pdf - | grep -nE "Reqola|ledger registra il carico|Un solo ricetta" \
  && echo "FAIL: known typo present" || echo "text clean"
pdftotext <guide>.pdf - | grep -n "Regola pratica"
pdfinfo <guide>.pdf | grep Pages
```

Also check that no page contains only the header/footer (blank-page defect).
The current environment lacked `pdftotext`; the equivalent check used `pypdf`
to extract each page and assert:
- `Regola pratica` present, `Reqola` absent;
- 18 pages;
- no page under 120 characters;
- `Nessuna soluzione fattibile (impossibile)` on the calculation page.

## Gate report credentials and exclusions (30 Dec 2026)

`scripts/compute_gate_report.py` defaults to production project
`rationprofit-prod`. It authenticates as
`gate-report-reader@rationprofit-prod.iam.gserviceaccount.com`, a dedicated
read-only account with `roles/datastore.viewer` at project level and no other
project roles. The service account has **no key**: the organization enforces
`constraints/iam.disableServiceAccountKeyCreation`.

Production access is short-lived impersonation:

1. The operator signs in with `firebase login`; the script reads the Firebase
   CLI token file (repo `.firebase-config/configstore/firebase-tools.json`
   first, then the home configstore path), refreshes it using the public
   firebase-tools OAuth client constants, and requests a 600-second token for
   `gate-report-reader`.
2. The operator identity must hold `roles/iam.serviceAccountTokenCreator` on
   that service account. It is currently granted at service-account level only
   to `user:marcin.ufniarz@savvyworker.com`. The IAM Credentials API is
   enabled. New grants can take about a minute to propagate.

Run from the repository root with the Functions Python environment:

```bash
functions/venv/bin/python scripts/compute_gate_report.py \
  --start 2027-01-01 --end 2027-01-31 --format md
```

Operator test trials are not marked in the data, so exclude them explicitly
with repeatable `--exclude-farm FARM_ID` flags. Current production operator
trials are `farm-1hFtmrEyQSR7FBlK2hORzoNRiqw2` and
`farm-zZH4fqWM1aXHWyly27uhAYEerHs1`. For a first cohort starting in January
2027 those December trials fall outside the cohort window; if a report starts
on 30 Dec, exclude them. With a 30 Dec-only window the report shows 2 trials
without exclusions and 0 with both exclusions. The report includes `project`
and `excludedFarms` in JSON and Markdown.

Staging still uses the existing local staging service-account key:

```bash
functions/venv/bin/python scripts/compute_gate_report.py \
  --project nicola-milk-farm --start 2026-12-01 --end 2026-12-31
```

`--credentials PATH` overrides either default and refuses a key whose
`project_id` does not match `--project`. If production login fails, run
`XDG_CONFIG_HOME="$PWD/.firebase-config" npx firebase login` and retry.

## Trial email-hash cooldown (30 Dec 2026)

`start_trial` now records a trial-identity document in
`trialIdentityUses/{emailHash}` and rejects a new trial when the same
normalized email is inside the 90-day cooldown. The email is trimmed,
NFKC-normalized and case-folded before SHA-256; only the hash and
`lastTrialAt` are stored. The check runs before creation and the identity
write is included in the new-trial Firestore batch, so a failed trial commit
does not consume the cooldown. The collection is server-only (Admin SDK); no
client rule was added.

The control is prospective from the 30 Dec 2026 deploy: trials created before
then were not backfilled into `trialIdentityUses`. It blocks reuse of the same
normalized email across UIDs. It does **not** block a person using genuinely
different email addresses; per-IP throttling is still an open build-plan item.

There is no operator script yet for clearing a cooldown or `users/{uid}.trialUsedAt`
after a legitimate case. Until that tool exists, an operator must make a
reviewed Admin SDK edit and record the justification. For a legitimate email
cooldown exception, deleting the matching
`trialIdentityUses/{emailHash}` document lets the user retry; deleting
`users/{uid}.trialUsedAt` allows the same UID to start a trial again. Both are
manual data interventions, not a supported self-service path.

## Farm name and client-writable farm fields (30 Dec 2026)

The `/settings` page (visible to owner and farm admin) can rename the active
farm; the active name is displayed in the sidebar. Firestore client writes to `farms/{farmId}` are restricted to the
top-level fields `name` and `onboarding`; plan, planStatus, featureGrants,
currency, trial dates, billing state and ownerUid are Admin SDK / webhook-only.
The rule change is deployed to staging and production and covered by rules
tests. Any future field that a browser must write needs to be added to the
rule's affected-keys allowlist and to the rules tests.

The same page exposes the IOFC milk-price default. Saving it calls
`set_farm_milk_price`, which writes `farms/{farmId}.milkPricePerKg` and the
`farm.milk_price_changed` audit entry; it is restricted to owner and farm admin.
The sidebar **Plans & pricing** link opens `/pricing` for owner, farm admin and
consultant. Feeder accounts do not see it: a direct visit redirects to
Dashboard, the trial banner hides its Upgrade link, and `get_billing_status`
denies feeders. The public pricing page remains available when signed out.
Plan changes happen through the billing panel there, not in Settings.

Inviting and managing members is not implemented yet; `/settings` does not
yet provide a team or invitation flow. Self-service invitations remain Phase 3.

## Client write allowlists after the security audit (30 Dec 2026)

- `farms/{farmId}`: owner/farm-admin may change only `name` and `onboarding`;
  plan, trial dates, currency and feature grants are server-only.
- `users/{uid}`: the browser may change only login/profile-sync fields
  (`displayName`, `language`, `lastLoginAt`, auth-matching `uid`/`email`).
  `trialUsedAt`, `marketingConsent`, `trialEmailOptOutAt`, `usAttestationAt`,
  `createdAt` and `farmId` are server-owned. Email preferences need a callable.
- `analyticsEvents`: no client reads or writes. `record_trial_event` accepts
  only `feed_created`, `feed_imported`, `recipe_saved`, `group_created` and
  `targets_viewed`; `trial_started`, `trial_expired`, `trial_converted`,
  `subscription_active` and `first_own_recipe_saved` are server-only.
  `checkout_started` has no emitter and is classified server-only.
- Grace/dormant read-only lifecycle is enforced on feeds, recipes, recipe feed
  lines, groups, feeders, feedings and milk records.
- `/settings` requires `operatorGuard`: owner/farm admin edit, consultants can
  view read-only, feeders are redirected. The sidebar Settings link is only for
  owner/farm admin.

The exploit summaries and test evidence are in
[KNOWN_ISSUES.md](../KNOWN_ISSUES.md) and
[SECURITY_RULES_AUDIT.md](SECURITY_RULES_AUDIT.md). When adding any client-writable
field or collection, update the rule allowlist and its rules tests; add new
server-only analytics types to `SERVER_EVENT_TYPES`, never to the client list.

## Email preferences, checkout event and live billing state (30 Dec 2026)

- `set_email_preferences` is a self-service callable for the signed-in user. It
  writes only `users/{uid}.marketingConsent` and a server
  `marketingConsentAt` timestamp. If `trialEmailOptOutAt` is present (the user
  used the global unsubscribe link), marketing opt-in is rejected; Settings
  shows an opt-out message and a contact-support link instead of a toggle.
- `start_trial` now records `marketingConsentAt` at signup, and the unsubscribe
  handler updates it when a user unsubscribes from all emails.
- `create_checkout_session` records a best-effort, server-sourced
  `checkout_started` analytics event after a Checkout session is created. The
  gate report includes `checkout_started` in its server-reliable list and
  reports `checkoutStarted`; an analytics write failure does not block Checkout.
- The pricing billing panel now refetches when the farm document changes
  (`FarmContextService.farmRevision`), with a request-sequence guard. Trial
  banner and onboarding checklist already subscribe to the farm document.
- Deployed functions: `create_checkout_session`, `set_email_preferences`,
  `start_trial`, `email_unsubscribe`. No Firestore-rules change in this
  follow-up.

## Team management hardening and support notes (31 Dec 2026)

### Farm-deletion billing order is fail-closed

`request_farm_deletion` calls `billing.cancel_billing_for_farm` **before** the
Firestore transaction that sets `deletionScheduledAt` and revokes memberships.
A Stripe configuration/API failure or a manual-billing block raises before any
farm access is revoked. The regression test
`test_farm_deletion_aborts_when_billing_cannot_be_canceled` asserts that the
owner membership remains active, no deletion field is written and no email is
sent. The hard-delete job calls the cancellation helper again before purging a
claimed farm. Restoring a farm does not reactivate a canceled subscription.

The helper also verifies the Stripe customer's `metadata.app` and
`metadata.farmId` against the farm before canceling anything. A mismatched or
unverified customer aborts deletion for support follow-up instead of canceling
another farm's subscription.

This protects against the catastrophic ordering “access revoked, subscription
still billing,” but it is **not** a substitute for an integration rehearsal
against the live Stripe restricted key. The live account had no active
RationProfit subscriptions as of 31 Dec 2026, so the remaining validation is a
live test-farm checkout + deletion (or a test-mode run plus confirming the live
restricted key has `subscriptions:write` and Checkout-session expire
permissions). No such live rehearsal was performed during the team-management
build. Do this before the first paying-customer deletion; if the key lacks
permission, deletion will fail closed and support will need to adjust the key.

### Invitation email cap

Each farm is capped at **10 invitation emails per UTC day**, covering both new
invitations and resends. The counter is stored server-side in
`farms/{farmId}/teamState/main` (`invitationEmailDay`, `invitationEmailCount`)
and is incremented in the same transaction as the invitation create/extend, so
concurrent requests cannot exceed the cap. The 11th request returns
`RESOURCE_EXHAUSTED` with “Daily invitation email limit reached for this farm.
Try again tomorrow.” SMTP/provider failure after the commit still consumes the
attempt. The cap is per farm, not per user or IP; App Check and broader abuse
limits remain future work. An operator can reset the counter only as a
deliberate support exception.

### No-farm and removed-member support state

A removed member and an owner whose farm has been purged both end up
authenticated with no active farm. The app shell now shows a no-farm notice
with a support mailto link (for profiles without an active farm), and the
Settings no-farm card includes the same link. After the 30-day deletion window
the farm, its data and all memberships are gone, but the Auth/user account,
`trialUsedAt`, and the trial-identity cooldown remain. Such a user cannot start
a new trial through `/setup` and cannot buy a plan because Checkout needs an
existing farm. This is a known support gap: the only self-serve recovery is the
owner restore link within 30 days. After purge, support must handle the request
manually; a direct “new farm + paid subscription” flow is not built. The
no-farm notice should be used to route these users to support, not as a promise
that self-service recovery exists.

### Ownership-transfer billing-sync failure alert

When `sync_billing_owner_contact` cannot update the Stripe customer email after
an ownership transfer, the transfer and ownership change remain complete and
the new owner sees the warning state. Every such failure—including a returned
`updated: false` (for example a missing email) and a thrown exception—now emits
an ERROR log line with the marker:

```
OPERATOR_ALERT ownership_transfer_billing_sync_failed farm=<farmId> transfer=<token> new_owner=<uid> reason=<reason>
```

Create a Cloud Monitoring log-based alert for that marker (severity `ERROR`)
and route it to the operator, using the same channel/IAM process described in
“Alert IAM and channel” above. No such alert policy was configured during the
build; the existing monitoring setup was itself still awaiting operator
credentials. Until it is configured, the marker is operator-visible in Cloud
Logging but does not push a notification. The new owner is told to contact
support so the Stripe customer email can be corrected manually.

### Ownership-transfer Stripe error logging

The billing-contact update failure path is intentionally non-rolling-back: the
ownership swap commits first, then the Stripe customer email is moved on a
best-effort basis. A failed sync is not a reason to leave the farm in a half-
transferred state. Support should reconcile the Stripe customer email (and any
billing notices sent to the old owner) before treating the handoff as fully
complete.
