# Phase 0 — preflight report

Date: 27 December 2026 · Project `nicola-milk-farm` (service-account read)

## Farm audit (before migration)

| Item | Count |
|---|---:|
| Farms | 4 |
| Farms with an existing `plan` | 0 |
| Farms without `plan` | 4 |
| Farm memberships | 4 |
| Memberships by role | owner 4 |
| Memberships by status | active 4 |
| `system` documents present | `feedingRetryScan` only |

No farm had a non-legacy plan. The four farms are the existing data-preserving candidates for the `legacy` plan. Farm names and owner details are omitted from this report to keep it PII-free; they remain in Firestore and the pre-migration backup.

## Migration applied

Command: `node scripts/migrate-farm-plans.mjs --apply`

- Pre-migration backup: `.backups/2026-12-27-pre-plan-migration.json` (gitignored, durable on this machine; still private). The migration script also writes a timestamped copy under `.backups/` before any apply.
- Added `plan: 'legacy'`, `planStatus: 'active'`, `featureGrants` with both explicit feature booleans and the legacy sentinel `{ all: true }`, `legacyMigratedAt`, `legacyMigrationId: '2026-12-phase0'` to all four farms.
- The sentinel is deliberate: legacy farms automatically receive future features without another backfill migration. `all: true` plus explicit keys is the rule helper contract.
- Post-migration: **4/4 farms** have a legacy plan; 0 farms without a plan; 4 active legacy farms.
- No farm, owner, feed, recipe or membership was removed or renamed. Migration uses merge writes only.
- The script refuses to run against any project other than `nicola-milk-farm`, aborts if any farm already has a non-legacy plan, and verifies count/missing fields before exiting successfully.

This clears the hard gate before a rule that reads `plan` can deploy.


## Identity and deployment confirmation

- Owner confirmed on 27 Dec 2026 that the existing farms are mainly test data and there should be no live users at the moment.
- All 4 farms are in the single configured shared Firebase project `nicola-milk-farm`. No other Firebase project is configured in this repository; no external dedicated deployments were found in that scope.
- No farm is treated as a paying customer for migration purposes; all are `legacy` with full grants, and no billing relationship is assumed.
- Post-rerun check: 4/4 farms legacy, 4/4 have `featureGrants.all === true`.

## Feature flags and plan catalog seeded (27 Dec 2026)

`node scripts/seed-phase0-config.mjs --apply` wrote:

- `system/featureFlags`: `phase1Trial`, `phase2Billing`, `phase3Members`, `phase5Onboarding`, `phase5PricingPage`, `phase5Acquisition` all `false`; `version: 1`.
- `system/planCatalog`: trial (14 days, Professional features, 10 seats), starter (€39/€390, 3 seats), professional (€89/€890, 10 seats), enterprise (€199/€1,990, manual billing, unlimited), legacy (all features, no billing). All Stripe price IDs are null until Phase 2. Initial feature keys: feeds, recipes, formulation, targets, groups, inventory, loading, iofc, team; professional adds accuracy, scenarios, exports; enterprise/legacy use the `all` sentinel. Pricing remains subject to owner confirmation.
- `firestore.rules` now has `hasFeature(farmId, feature)` with `grants.all == true || grants[feature] == true`. It is groundwork only: existing collection rules are not feature-gated until the Phase 1 signup refactor gives new farms a plan. Existing legacy farms already have all grants.
- Rules test fixtures `farms/f1` and `f2` now include legacy plan fields. Existing 31 rules tests still pass.

## `planStatus` state machine (27 Dec 2026)

Single source for rules/fixtures before Phase 1 rules deploy:

| `planStatus` | Meaning | Writes |
|---|---|---|
| `trial` | Active 14-day trial | allowed while `request.time < trialEndsAt`, per grants |
| `active` | Paid subscription, legacy or enterprise/manual | allowed per `featureGrants` |
| `past_due` | Stripe payment retry/dunning | allowed per grants until Stripe cancels; cancellation then goes to `grace` |
| `grace` | Trial expired or subscription cancelled; 30-day read-only period | **denied**; reads allowed while grace period lasts |
| `dormant` | Grace ended | denied; data preserved and reads remain |

- Cancellation does **not** get its own status: it transitions paid plans to `grace` and sets `cancelledAt` for cancellation-specific messaging. `graceEndsAt` marks grace→dormant.
- Legacy: `plan: 'legacy'`, `planStatus: 'active'`, `featureGrants.all: true`.
- Enterprise manual: `plan: 'enterprise'`, `planStatus: 'active'`, `billing.manualBilling: true`, `featureGrants.all: true`.
- A trial expiry state is `plan: 'trial'` with `planStatus: 'grace'`; do not keep writing during grace.

## Register closed during the Phase 0→1 window

`system/featureFlags.phase1Trial` is `false`. The `/register` route now runs `trialSignupGuard`, which reads that flag and redirects to `/login` when it is not `true`. This prevents a new farm being created without a plan in the gap before the start_trial/entitlement refactor. `system/featureFlags` is publicly readable for the gate; it contains no user data. The login page still carries its static register link until the Phase 1 UI replaces it; the route itself is closed.

## `hasFeature` pilot and register gate (27 Dec 2026)

- `/register` now requires `system/featureFlags.phase1Trial === true` through `trialSignupGuard`; the flag is currently false. `system/featureFlags` is public-read (non-sensitive) so the guard works before sign-in. The login page’s static register link remains for now; clicking it redirects to `/login`.
- The `hasFeature(farmId, 'feeds')` check is now applied to feed create/update/delete as the first pilot feature gate. Existing legacy farms all have `all: true`; register is closed, so no new farm can lack grants.
- New rules tests: legacy `all: true` feed write succeeds; a farm with `featureGrants: { all: false, feeds: false }` feed write is denied. Rules tests now 33/33.
- Remaining feature-gated collections will use the same helper when their entitlement definitions are finalized; do not add a direct `grants[feature]` check.
- Remaining phase-state fixtures (active trial, grace, dormant, active paid, enterprise manual, cancelled, seat over limit) are not added yet.

## Google path and remaining farm-creation rules (27 Dec 2026)

- `AuthService.loginWithGoogle` now checks `phase1Trial` before creating a first farm. Existing Google users still sign in; a new Google Auth user is signed out with “Trial signup is not open yet.”
- Login page hides the “Register” link while the flag is false (it loads `system/featureFlags` on init).
- **Farm creation rules are still client-allowed in `firestore.rules`** (ownerUid must equal the caller; owner self-membership create). This was intentionally deferred to the Phase 1 `start_trial` refactor: with `/register` and first-time Google farm creation both closed there is no UI path, but a direct Firestore API call could still create a plan-less farm. Phase 1 must change BOTH farm create and owner self-membership create to server-only, and update the registration/membership rules tests then. Do not treat the register route guard as the security boundary.
- `hasFeature` comment warns that it checks entitlements, not lifecycle; Phase 1 gated writes must add `isWriteableState` (trial-in-time, active/past_due) and never rely on `hasFeature` alone.
- `system/featureFlags` public rule is a path-specific match, not a wildcard over `/system/*`; `planCatalog` and `feedingRetryScan` stay authenticated-read.
- Rules tests now 36/36: legacy allows all; all:true wins over feeds:false; empty grants and missing featureGrants deny.

## Plan-state fixtures and time handling (27 Dec 2026)

- Added fixtures in the rules-test setup: `f-trial-active`, `f-trial-grace`, `f-trial-dormant`, `f-starter`, `f-professional`, `f-cancelled`, `f-enterprise`, `f-seat-limit`, `f-preplan`; all have an owner membership.
- Trial timestamps use relative margins (24h future / past) because Firestore rules evaluate real `request.time`; no time mocking is used. State transitions (trial→grace→dormant) belong in scheduled-function tests, not rules tests.
- Test: pre-plan farm feed write is denied; Starter farm with the feeds grant is allowed. Rules tests 37/37.
- **Phase 1 test migration note:** making farm/owner-membership creation server-only will break existing rules tests that seed via the client SDK. Seed those farms via `testEnv.withSecurityRulesDisabled()` (Admin test env), not client SDK; budget for this rewrite.


## Phase 1 scope additions from legal review (27 Dec 2026)

- Add `dormantSince` to the farm document, set when `planStatus` transitions to `dormant`. Phase 1 does **not** automatically delete; the timestamp preserves the option for a later cleanup if counsel requires 12–24 months.
- Add a **post-trial email consent checkbox** to the new trial signup flow. Transactional emails during the trial (days 1–14) do not depend on it; post-trial emails (days 21, 44, 90, 180, 365) are gated by recorded consent. Add the field alongside `trialUsedAt` and the email-hash cooldown.
- The customer-facing retention summarised in the Privacy Policy is the document users are pointed to; the internal Data Retention Policy is not published.


## Phase 1/2 edge-case decisions (27 Dec 2026)

- **Google new-user consent:** Google remains available as a signup method; a new Google-created trial has `marketingConsent: false` (no post-trial emails) because there is no checkbox step. Existing Google users sign in normally. An in-app opt-in can be added later; email signup uses the checkbox. This is the safe default (option c), not a hidden consent.
- **Dormant timestamp field:** name is **`dormantSince`** (not `abandonedAt`); set when `planStatus` moves to `dormant`. No deletion job in Phase 1.
- **Trial→paid downgrade warning:** the Phase 2 upgrade flow must warn before a Starter purchase that scenarios, accuracy and exports are not included, that data is preserved and read-only until an upgrade. Grants must be recomputed atomically with the plan change — never leave `all:true` from the trial on a Starter plan.
- **Enterprise manual-billing location:** `manualBilling` lives on `farms/{farmId}/billing/account`, not on the farm doc. Rules check only `plan`/`planStatus`/`featureGrants` on the farm; the billing subcollection is server-only and `get_billing_status` exposes non-sensitive state. The Enterprise farm fixture seeds that subdocument.
- **`isWriteableState` matrix:** trial active (`planStatus=='trial' && request.time < trialEndsAt`) writable per grants; `active` and `past_due` writable per grants; `grace`, `dormant` and cancelled (represented by `grace` + `cancelledAt`) read-only. Legacy is writable through `all:true`. The helper is now in `firestore.rules` as Phase 1 groundwork; gated writes must use `hasFeature && isWriteableState` from Phase 1 onward.
- **Retention link:** Privacy Policy §6 now carries the customer-facing retention summary; no internal Data Retention Policy link remains in the customer-facing text.

## Phase 1A/1B scope decisions (27 Dec 2026)

- **Consent checkbox:** ships **unchecked** and does not block registration; `marketingConsent` is `true|false` and stored with the signup. Post-trial emails (day 21+) require exactly `true`. Google-created trials get `marketingConsent:false`.
- **Trial farm id:** deterministic `farm-${uid}`. `start_trial` is idempotent by that document id (and returns the existing farm if retry); no random-id ownerUid query needed.
- **First value is on Save Recipe, not Calculate:** event `first_own_recipe_saved` when a saved recipe uses at least one non-sample feed created/imported by the user. Calculate-only exploration does not count.
- **Checklist completion is event-based:** Import feeds = `feed_created`/`feed_imported` for a non-sample feed; Set targets = `targets_viewed` (reviewed, even with reference targets); First recipe = `first_own_recipe_saved`.
- **Trial emails are a scheduled poll function (every 6h):** due milestones derive from `trialStartedAt`; per-farm `trialEmailSent` map prevents duplicates across retries. Post-trial milestones require marketingConsent === true; invite emails use the same mail provider.
- **Phase split:** **1A** ships signup/trial shell (deterministic farmId, consent checkbox, trial state, sample data, countdown, expiry refresh, open register). **1B** ships measurement/retention (events, onboarding checklist, emails, conversion script, gate report, dormantSince).
- **`canWrite(farmId, feature)`** added and composed from `isMember && hasFeature && isWriteableState` (currently 4 gets). `isWriteableState` is now used on feed writes: active trial allowed; grace and dormant denied. Rules tests 38/38.
- A tighter two-get `canWrite` optimisation can follow once the lifecycle rule is exercised; correctness first.


## Phase 1A implementation confirmations (27 Dec 2026)

- **Trial-expiry transition job is in Phase 1A**, not 1B: scheduled every 6h; `planStatus: trial` with `trialEndsAt <= now` → `grace` (graceEndsAt = now + 30d); `grace` with `graceEndsAt <= now` → `dormant` and set `dormantSince`. `planStatus` never jumps while trial is still in time. Rule guard also denies late trial writes before the job runs.
- **`start_trial` order:** check `phase1Trial` flag → check `trialUsedAt` → if `farm-${uid}` exists return it (idempotent) → else create. A prior trial cannot be restarted by deterministic-id gaps. `trialUsedAt` is set in the same server transaction/batch as the new farm. Legacy users have no `trialUsedAt` and may start their first trial.
- **First value is store-once:** farm `firstOwnRecipeSavedAt` is set the first time a recipe with at least one non-sample user feed is saved. Activity events may still be appended per save for trace, but the checklist and gate use `firstOwnRecipeSavedAt != null`. Trial checklist step text/event uses this field; earlier `first_own_data_calculation` name is superseded.
- **`start_trial` checks the server-side `phase1Trial` flag** before anything else; the route guard is UX only. Flag false makes the callable refuse new trials while existing trials continue.
- **`marketingConsent` storage:** on the **user profile** (`users/{uid}.marketingConsent`), default `false`; the email scheduler checks `=== true` for post-trial milestones. `undefined` (legacy users) counts as no consent. The trial transactional days 1–14 do not require it.
- **Email scheduler decoupled from transition job:** it dates milestones from `trialStartedAt` and sends unsent due milestones regardless of whether `planStatus` has already flipped to grace. Emails are not used to decide state.
- **`sampleSeedVersion` is an integer.** `start_trial` retry skips only when `farm.sampleSeedVersion === CURRENT_SEED_VERSION`; future seed changes require an explicit migration, not retry-time re-seeding.

## Public-launch readiness (external actions, 27 Dec 2026)

These are not code tasks; they gate the `phase1Trial` flip or materially affect the launch funnel:

1. **EU representative (GDPR Art. 27)** — appoint and publish name/address/email in the Privacy Policy.
2. **Full operator address + Illinois filing number** — fill the `[to be provided]` fields in Privacy Policy and Terms.
3. **Italian translation review** — a legal translator must review the first-pass Italian Privacy Policy and Terms.
4. **Trial email sequence** — 10 emails (days 1, 3, 7, 13, 14, 21, 44, 90, 180, 365) plus cancel/invite emails. Blocked on a Resend account, verified sender and approved copy. Without it the trial works in-app but has no inbox nudge, weakening the funnel. **Update 30 Dec:** implemented, copy approved, and now sending via Gmail/Workspace SMTP (`EMAIL_PROVIDER=smtp`) on both projects; Resend remains the later transport option — see "Trial email system" and "Email transport" below.

## Phase 2 kickoff — gate-placement audit (do before writing billing code)

For each tier-gated feature, decide where the gate lives before writing code:

- Direct Firestore client write → gate in rules via `hasFeature`.
- Callable write → gate in the callable (rules cannot).
- Read/list/dashboard → gate in UI (+ rules if a read rule exists).
- Compute path (calculation, optimisation) → gate in the callable.

Concrete mapping to complete: `scenarios` (callable-written — rules are a no-op), `accuracy` (compute/UI), `exports` (generator/callable), `iofc` (Starter, not Professional).

## Phase 2A — gate-placement audit (27 Dec 2026)

Verified against the code (not assumed). Rule gates only work for direct client Firestore writes; callable/compute/UI paths gate elsewhere.

| Feature | Read path | Write path | Compute path | Gate belongs in |
|---|---|---|---|---|
| `scenarios` | client reads `farms/{farmId}/scenarios` | `save_scenario` / `delete_scenario` callables | client-side divergence | **callable (write) + rules read `hasFeature` + UI hide** |
| `accuracy` | client reads `feedings`/`loadings` (shared with Loading) | none | client-side aggregate | **UI only** (no server gate possible — underlying data is shared) |
| `exports` | client reads recipe/iofc data (already readable) | none | `export_recipe` callable (formatting only) | **UI only** (hide button/route) — data is already client-side |
| `ioFC` | client reads `milkRecords` | client `setDoc` milkRecords | client-side compute | **Starter — no gate** |
| `advancedTargets` | — | — | — | not tier-differentiated — **no gate** |

Consequence: `scenarios` is the only feature where a server-side gate is meaningful; `accuracy` and `exports` are client-computed/formatting over already-readable data, so they can only be UI-gated. Adding `hasFeature` to the `scenarios` rules read is the single rules change for 2A.

## Decisions adopted (29 Dec 2026)

- **`environment.prod.ts` stays tracked.** It contains only public Firebase web config, which ships in the browser bundle; real credentials stay in gitignored `firebase-service-account.json` and `functions/.env*`. `.gitignore` hardened; no secret values in tracked files or git history.
- **Stripe Tax: tax-exclusive prices.** Keep the default `tax_behavior` (USD → exclusive; tax added at Checkout). Automatic tax is enabled in `create_checkout_session`. Current registration: **US Illinois state sales tax only**; add further state registrations only when economic-nexus thresholds require it.
- **`/pricing` stays a redirect to `/dashboard` for now**; a dedicated pricing page is Phase 5 work.
- **Unit changes deferred:** stay with `$/kg` for milk and feed; `$/cwt` milk and `$/ton` feed remain later enhancements.
- **Enterprise stays manual** via `scripts/set_enterprise_plan.py`; no Enterprise product/price in Stripe.
- **EU/Italy remains a later launch:** the two Italian farms stay in staging for the farmer's testing; the EU representative, Italian translation review, and consumer-vs-B2B opinion remain deferred to a future EU/Italy public launch. The US-only Privacy Policy has no EU representative section; reinstate it when an EU offering exists.

## Staging test farms / EU position (29 Dec 2026)

- Staging (`nicola-milk-farm`) hosts two Italian test farms for a collaborator's validation work. They are not a public production offering; the production service (`rationprofit.savvyworker.com`) requires the US-location/business attestation and rejects EU public signups. EU-specific legal work (representative, Italian translation review, consumer-vs-B2B opinion) remains deferred to a future Italy production launch.
- **Fixed 29 Dec:** the public page `https://savvyworker.com/dairy.html` links "Open the live app" to production (`https://rationprofit.savvyworker.com`), not staging, and was rewritten for US-first RationProfit: English, 14-day trial CTAs, USD Starter/Professional pricing, no Path A copy, no staging link. Deployed and verified live (savvy-worker commit `421f7e7`).

## Accounting / tax notes (29 Dec 2026)

- **Illinois does not tax cloud-delivered SaaS.** The live test charge (Illinois billing address) correctly collected **$0** tax with Stripe Tax active; Stripe's tax engine returned "complete". Other states may tax SaaS — add registrations and monitor economic-nexus thresholds there; current registration is Illinois only.
- Refunding a charge returns the price but not Stripe's processing fee, so the $39 live E2E carried a small net fee cost.
- Rebranding: **RationProfit: Dairy Ration & Margin Balancer** is the app name everywhere in the product (shell, login/register, manifest, legal docs, public dairy page) — not merely the marketing page.

## Billing portal + cancellation verification (29 Dec 2026)

- Live and test Stripe Customer Portal configurations created with **subscription_update disabled** (no plan switching in Portal), subscription cancel **at period end**, payment-method update and invoice history enabled. `create_portal_session` passes the mode-specific configuration ID from `STRIPE_PORTAL_CONFIG_ID`.
- Portal/dashboard cancellation triggers `customer.subscription.deleted`: the webhook sets `planStatus: grace`, `cancelledAt`, `graceEndsAt` (now + 30 days), keeps plan grants. The existing expiry job transitions grace → dormant when `graceEndsAt` passes. New backend test covers the deleted → grace path.

## Verification round: expiry, portal config per environment, portal UI (29 Dec 2026)

- **Grace → dormant applies to cancelled paid subscriptions.** `trial_expiry_job` queries `where("planStatus", "==", "grace")` and `where("graceEndsAt", "<=", now)` — no `plan` filter — then sets `planStatus: dormant` and `dormantSince`. Added regression test `test_expiry_grace_to_dormant_applies_to_cancelled_paid_subscription` (Professional plan, `planStatus: grace`, past `graceEndsAt` → `dormant`, preserving plan and grants). Backend suite: **100 passed**.
- **Portal config ID per environment verified on the deployed functions** (Cloud Functions v2 API, `create_portal_session`):
  - `rationprofit-prod`: `STRIPE_MODE=live`, `STRIPE_PORTAL_CONFIG_ID=bpc_1UrtXLBk1I79MgRuaiCzrely`, `APP_URL=https://rationprofit.savvyworker.com`.
  - `nicola-milk-farm`: `STRIPE_MODE=test`, `STRIPE_PORTAL_CONFIG_ID=bpc_1UrtXLBNXQSQGozpBN6MBopu`, `APP_URL=https://nicola-milk-farm.web.app`.
  - Each config ID returns 200 with its own mode's Stripe key; cross-mode lookups return 404. Both configs have `subscription_update.enabled=false`, `subscription_cancel.enabled=true` (`at_period_end`), `payment_method_update.enabled=true`.
- **Portal UI (Stripe test mode, test config, synthetic test subscription):** the plan detail shows only **Cancel plan** and **Change payment method** — no "Update plan" / "Switch plan" control. The cancel review says "Your plan stays active until <period end>" (at period end). Sidebar has Overview, Wallet, History. Screenshots: `.backups/portal-test-mode-plan.png`, `.backups/portal-test-mode-cancel.png`.
- **Live portal (existing live test customer, live config, no active subscription):** portal loads with RationProfit branding; History shows the $39 invoice; Wallet shows the saved Visa ••••6341, Add payment method, Edit profile and billing address. No active subscription existed, so the live plan-detail screen (Cancel plan / no plan switch) was not shown; that final live check needs an active live subscription. **30 Dec decision:** test-mode portal evidence is accepted as sufficient for the flag flip; the live active-subscription portal check becomes a week-one rehearsal — see "Launch gate posture" below.
- **Live Checkout reachability:** the production app signed in as the test owner, showed the trial banner and plan picker, and Upgrade opened a live Stripe Checkout session (RationProfit Starter, automatic tax). The saved Visa was not offered — Checkout required full card details — so the live purchase/portal click-through could not be completed without the card/CVC. Stripe Adaptive Pricing defaulted to PHP (with a USD toggle) from this non-US sandbox IP; the farm's configured currency is USD. **Fixed 30 Dec:** Checkout now sets the farm's currency and explicitly disables Adaptive Pricing per session, and enables optional saved-card consent — see below.
  - All open Checkout sessions created for this check were expired; the temporary default-payment setting was cleared; the farm was left `trial/trial` with `billing/account` removed.
- **Test owner password rotated** after use (29 Dec 2026); the new password is only in gitignored `.backups/test-account-credentials.txt` (mode 600). The credential quoted in the chat transcript no longer works.

## Checkout currency, Adaptive Pricing and saved-card fix (30 Dec 2026)

- **Adaptive Pricing disabled per Checkout Session.** The live session created during the previous check had `adaptive_pricing.enabled: true`, and Stripe presented PHP to the non-US sandbox IP. `create_checkout_session` now passes `adaptive_pricing={"enabled": False}` and sets the session `currency` from the farm: `farm.currency` `USD` → `usd`, `EUR` → `eur`; missing or unexpected values fall back to USD (matching the app's default display currency). This explicitly overrides any Dashboard Adaptive Pricing default for every RationProfit Checkout session. All eight Stripe prices (starter/professional × monthly/annual, test and live) have USD base amounts and EUR `currency_options` at the same amounts.
  - **Test-mode verification:** an EUR session rendered €39.00 with no currency toggle; the session showed `currency: eur`, `adaptive_pricing: {enabled: false}`. The installed stripe Python SDK (17.2.0) serialized the new parameters correctly.
  - **Live verification after deploy:** production Checkout from the USD test farm rendered $39.00 with **no PHP and no currency toggle**; the created live session showed `currency: usd`, `adaptive_pricing: {enabled: false}`, and no `presentment_details`. No payment was made. The open session was expired, the newly created test customer deleted, and `billing/account` removed; the farm was left `trial/trial` (same `trialEndsAt`). Deployed `create_checkout_session` to both projects; deployed env remains `STRIPE_MODE=live`/prod and `test`/staging.
  - The in-app plan picker uses the same farm currency symbol (`FarmContextService.currencySymbol`) and the 39/89/390/890 amounts, so EUR farms show €39 in the app and Checkout now presents €39. The Stripe Dashboard Adaptive Pricing setting may still be on; the per-session parameter takes precedence for the app's Checkout sessions.
- **Saved cards at Checkout (real cause + fix).** `create_checkout_session` already passed `customer` and reused the stored `stripeCustomerId`; the reviewer's premise that `customer` was missing was not correct. The saved Visa was absent because Checkout saves subscription-mode cards with `allow_redisplay: limited`, while Checkout's default `saved_payment_method_options.allow_redisplay_filters` is `["always"]`. The existing card remains `allow_redisplay: limited`. **Fix:** pass `saved_payment_method_options={"payment_method_save": "enabled"}`. This shows Stripe's optional consent checkbox; cards customers opt to save get `allow_redisplay: always` and will be prefilled on future Checkout sessions with that customer. No override of `allow_redisplay` or the filter was made for the existing card — that would bypass the consent model and needs privacy review. Verified the live session now carries `payment_method_save: enabled`; the fresh test customer had no saved card (expected).
- **Backend tests:** 104 passed (new parameterized coverage for USD/EUR/missing/unknown farm currency, `adaptive_pricing.enabled=false`, `payment_method_save=enabled`, and reuse of `stripeCustomerId`).
- **Credential hygiene check:** `.backups/test-account-credentials.txt` is untracked (`git ls-files`), `.backups/` is ignored (`.gitignore:57`), and the file mode is 600.

## Launch gate posture (30 Dec 2026)

- **Test-mode portal evidence accepted as sufficient for the flag flip.** The live and test Customer Portal configurations have identical settings; the live portal loads and authenticates correctly without an active subscription, and the test-mode portal with a synthetic subscription verified no plan-switch control and at-period-end cancellation. The residual live active-subscription plan-detail screen is **not a pre-launch blocker**.
- **Week-one live rehearsal (not before flip):** the owner or a colleague completes a real Starter monthly purchase on the production test farm; the agent verifies Checkout → webhook → farm state (`plan: starter`, `planStatus: active`, grants) and opens Manage billing; the plan detail is checked for no plan-switch option and at-period-end cancellation; the owner cancels and refunds; the farm is reset to `trial/trial`, and the `customer.subscription.deleted` → grace path is confirmed. The restricted live key requiring human approval for refunds/cancellations is intentional — do not route around it.
- **Next priority before the flag flip is Resend + trial emails**, not the live portal rehearsal. Without the sequence the first cohort misses the welcome, trial-reminder, trial-ended and post-trial emails.

## Trial email system (30 Dec 2026)

- **Implemented and deployed:** `functions/trial_emails.py` defines `trial_email_job` (Cloud Scheduler every 6 hours, UTC, europe-west1); `functions/trial_email_content.py` holds ten English emails (copy approved 30 Dec); `functions/email_unsubscribe.py` provides signed unsubscribe links and the public HTTPS endpoint. Imports were added to `functions/main.py`. `trial_email_job` and `email_unsubscribe` are deployed to `nicola-milk-farm` and `rationprofit-prod`; the Cloud Scheduler jobs are ENABLED and target the deployed functions.
- **Sequence rules:** milestones day 1/3/7/13/14 (trial/onboarding; no marketing-consent requirement) and 21/44/90/180/365 (marketing; require `users/{uid}.marketingConsent === true`). The day-1 welcome is due at trial start; later milestones use +3/+7/+13/+14/+21/+44/+90/+180/+365 days from `farms.trialStartedAt`. The day-13 reminder is suppressed once the trial has ended. Farms with `convertedAt`, users with `trialEmailOptOutAt`, and users without an email are skipped. Successful sends are recorded as timestamps in `farms.trialEmailSent.<key>`.
- **Welcome timing correction (30 Dec):** the day-1 welcome was due 24 hours after signup; it is now due at trial start (next scheduler run). Later milestone offsets are unchanged. This aligns the welcome with the trial's first day and the Option A verification expectation.
- **Catch-up policy (30 Dec):** only the newest due eligible milestone is sent per farm per run; earlier due milestones are recorded as the string `skipped` in `farms.trialEmailSent.<key>` and never re-due. This prevents a late Resend configuration or scheduler outage from batching the welcome/feeds/recipe/expiry emails. Resend calls use a per-farm/trial-start/milestone `Idempotency-Key`; a failed newest send is not marked and retries on the next run, while earlier due milestones remain skipped. English-only for the US-first launch; Italian copy review is deferred.
- **Opt-out:** every email includes a signed unsubscribe link, `List-Unsubscribe` / `List-Unsubscribe-Post` headers, and the operator postal address. `email_unsubscribe` verifies an HMAC token using `EMAIL_UNSUBSCRIBE_SECRET`; GET shows a confirmation page without changing state; POST (the visible button and RFC 8058 one-click) sets `marketingConsent: false` and `trialEmailOptOutAt`. Live-tested on both projects with temporary users: GET 200 with state unchanged; POST 200 with opt-out recorded; temporary users deleted. `EMAIL_UNSUBSCRIBE_URL` is set to the deployed HTTPS function URL (`https://europe-west1-<project>.cloudfunctions.net/email_unsubscribe`); it is not a branded route.
- **Current state:** the deployed scheduler is **enabled** on both projects with `EMAIL_PROVIDER=smtp` (Gmail/Workspace SMTP, `smtp.gmail.com:587`). `EMAIL_FROM` and `SMTP_USER` are `marcin.ufniarz@savvyworker.com`; the SMTP sender adds display name `RationProfit`; `EMAIL_REPLY_TO` is the same monitored address. `RESEND_API_KEY` is not set; the Resend path remains implemented and selectable by setting `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` and a verified `EMAIL_FROM`. The live send results are below. Change `EMAIL_REPLY_TO` only to another monitored address; redeploy `trial_email_job` after env changes.
- **Config/secrets:** `EMAIL_UNSUBSCRIBE_SECRET` (distinct generated value per project) and `EMAIL_UNSUBSCRIBE_URL` are set in the gitignored `functions/.env` and `functions/.env.rationprofit-prod`; `functions/.env.example` documents the keys. `trialEmailSent` was added to the Farm model and `trialEmailOptOutAt` to the UserProfile model.
- **Review copies delivered (30 Dec):** ten rendered emails were sent to `marcin.ufniarz@savvyworker.com` through the existing Gmail/Workspace SMTP account configured in the separate `savvy-worker` project (`functions/.env.savvyworker-site`, `smtp.gmail.com:587`). The sender display name was `RationProfit`, Reply-To was the configured support address, and unsubscribe links used the review-only uid `email-review-only` so no real user could be opted out. Operator feedback: "The emails look good" — copy approved.
- **Copy (approved 30 Dec):** `functions/trial_email_content.py`; a generated review copy is in `docs/TRIAL_EMAIL_COPY.md`. Day-7 wording changed from "pass/fail checks" to "nutrient checks against each target" to match the app's warning-style checks. **Postal address:** operator confirmed on 30 Dec to keep the current Harwood Heights residential address in the footer; CAN-SPAM's valid physical postal address includes a current street address. No change made.
- **Verification:** backend **125 passed** at the SMTP provider change (new SMTP message/sender/dispatch and provider-specific config coverage); `npm run verify` and Karma **106/106** passed at that point. Live Gmail SMTP verification is recorded in "Email transport" below; final counts after the Option A fixes are backend **128** / Karma **107**.

## Email transport: Gmail SMTP now, Resend later (30 Dec 2026)

- **Provider selection:** `EMAIL_PROVIDER` selects `smtp` or `resend`. `smtp` requires `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS`; `resend` requires `RESEND_API_KEY`. Both require `EMAIL_FROM`, `EMAIL_REPLY_TO`, `EMAIL_UNSUBSCRIBE_SECRET`, `EMAIL_UNSUBSCRIBE_URL` and `APP_URL`.
- **Current transport:** both projects use `EMAIL_PROVIDER=smtp` with `smtp.gmail.com:587` (STARTTLS; port 465 uses implicit TLS), `SMTP_USER=marcin.ufniarz@savvyworker.com`, `EMAIL_FROM=marcin.ufniarz@savvyworker.com` (display name falls back to `RationProfit`) and `EMAIL_REPLY_TO=marcin.ufniarz@savvyworker.com`. The app password was copied from the existing `savvy-worker` site SMTP config into the gitignored RationProfit env files; no secret is in tracked files. Reusing that app password is acceptable for launch; a separate app password for RationProfit would allow independent revocation.
- **Live sends (30 Dec):** `trial_email_job` was redeployed to both projects; manual Cloud Scheduler runs logged `Trial email job (smtp): sent 1 across 1 farms; 0 errors` in each. Only the staging and production disposable test farms were eligible (`farm-FYYUnk...` staging, `farm-19fLl...` production), both owned by `marcinmu330+stripecheck@gmail.com`; both now have `trialEmailSent.day1` recorded. The operator should confirm receipt in that test inbox. The production scheduler remains enabled; later milestones send on the 6-hour schedule.
- **Gmail SMTP implementation details:** text + HTML alternatives, `List-Unsubscribe` / `List-Unsubscribe-Post` headers, signed unsubscribe links, and a deterministic `Message-ID` derived from the per-farm/trial-start/milestone idempotency key. Unlike the Resend path, SMTP has no provider-side `Idempotency-Key`; the scheduler sends first and then marks `trialEmailSent`, so a Firestore write failure after SMTP acceptance could produce a duplicate on retry (low-volume accepted). The Resend path remains unchanged with `Idempotency-Key`.
- **Gmail ceiling (not blocking):** Google Workspace Gmail SMTP is limited to approximately 2,000 messages/day for paid Workspace accounts (500/day for Workspace trials or personal Gmail); deliverability can degrade before the cap. That is comfortable for launch and first-cohort volume; switching to Resend with a domain-verified sender is the path when volume grows or deliverability problems appear.
- **App password coupling (follow-up):** the current SMTP credential is the same Workspace app password used by the savvy-worker site. Rotating or revoking it affects both products. A dedicated RationProfit app password in Google account settings, stored in both RationProfit env files as `SMTP_PASS`, is a hygiene follow-up; redeploy `trial_email_job` after replacing it. No secret incident.
- **Staging separation:** staging uses its own `APP_URL` and `EMAIL_UNSUBSCRIBE_URL`, so staging trial emails contain staging links. The test account received one day-1 email from each environment during the verification. This is expected internal-testing behavior; when the flag flips, staging trial flows send staging-link emails for internal verification.
- **Switch to Resend later:** set `EMAIL_PROVIDER=resend`, add `RESEND_API_KEY`, set `EMAIL_FROM` to a domain-verified sender, redeploy `trial_email_job`; no code change required.

## Option A bounded verification — staging (30 Dec 2026)

- **Signup:** staging `phase1Trial` was flipped true only for the signup window and restored false after each attempt. A fresh email/password account was created through `/register` (plus-address, USD). After the fixes below, fresh signup landed on `/dashboard` with `Trial ends in 14 day(s)`, `Welcome, Option A Test 3!`, the three-step checklist, and counts 8 feeds / 8 available / 1 recipe. Firestore confirmed `farm-{uid}` is `trial`, owner membership is active, `sampleSeedVersion` is 1, and the 8 feeds / 1 recipe (8 lines) / 1 group sample docs exist.
- **First value:** two user-owned feeds were added through the Feeds dialog. `onboarding.feedsImportedAt` and `targetsViewedAt` were set. The first feed event was dropped once when the Playwright browser was closed during a cold start; repeating the same UI action with the browser kept open recorded `feed_created` and the projection. "Option A First Recipe" was saved with the two non-sample feeds: recipe doc and feed lines stored, `farms.firstOwnRecipeSavedAt` set, `first_own_recipe_saved` recorded, and all three dashboard checklist steps show `done`.
- **Trial email:** the day-1 welcome was sent to the fresh account through Gmail SMTP; `trialEmailSent.day1` was recorded and the scheduler logged `sent 1 across 4 farms; 0 errors` (the two earlier signup-probe accounts were opted out; the older staging test farm had already received day 1).
- **Expiry:** discovered that the expiry job was failing in both staging and production with `FAILED_PRECONDITION: The query requires an index`. Added the missing `farms` composite indexes (`planStatus`+`trialEndsAt`, `planStatus`+`graceEndsAt`) to `firestore.indexes.json` and deployed them to both projects. Staging indexes reached READY; trial → grace (with `graceEndsAt` +30 days) and grace → dormant (with `dormantSince`) were then verified through `trial_expiry_job`. Production's expiry job now runs cleanly (`Trial expiry: 0 trial→grace, 0 grace→dormant` with its test farm still inside its trial).
- **Upgrade (Stripe test mode):** from the dormant dashboard, Upgrade opened test Checkout ($39 Starter monthly USD); completed with the 4242 test card and a US billing address. `checkout.session.completed` was processed; the farm became `plan: starter`, `planStatus: active` with Starter grants (scenarios/accuracy/exports false), `billing/account` stored customer/subscription/session IDs, and analytics recorded `trial_converted` + `subscription_active`. The dashboard showed `Starter`, `Active`, `1 / 3 seats`, `Manage billing`. Manage billing opened the test Customer Portal; the plan detail showed **Cancel plan** and **Change payment method**, no Update/Switch plan, and History. The test subscription was then cancelled via the Stripe test key; the cancellation webhook moved the farm to grace; six open test Checkout sessions were expired; the test owner was opted out of trial email.
- **Bugs fixed during Option A:** (1) day-1 welcome was due +24 hours; it is now due at trial start (later milestones unchanged). (2) Email signup's FarmContext loaded before `start_trial` created the membership and never reloaded; `AuthService.startTrial` now reloads the user profile after trial creation, and `register` passes `displayName` to `start_trial` so the profile has the name immediately. `AuthService.displayName` now prefers the reloaded profile over the stale auth snapshot. Verified with a fresh signup after the fix. (3) Missing composite indexes for both expiry-job queries, now added.
- **Google SSO:** verified live on staging after the email/password pass — see "Google SSO staging verification" below. Inbox receipt of the original test welcome emails remains an operator check.
- **Cleanup/state:** `phase1Trial` is false on staging and production; production `phase2Billing` remains true. Three disposable staging test accounts/farms remain from the verification (all opted out of trial email); the primary one is `starter`/`grace` after the test subscription cancellation. Their local credentials are in gitignored `.backups/optiona-account*.json`. Production received the signup and welcome-timing fixes in hosting and functions; its public signup flag remains false.
- **Tests:** backend **128 passed** (including an index regression test); Karma **107/107**; staging and production builds succeeded.

## Composite index audit (30 Dec 2026)

- Audited every Firestore query pattern in `functions/`, `scripts/` and the client services against `firestore.indexes.json`, then executed 21 application-equivalent query patterns (limit 1, read-only) against both staging and production with the server Firestore client. This step is necessary because the emulator does not enforce composite-index scope the way production does.
- Found one additional gap beyond the expiry indexes: `_handle_stripe_event`'s fallback `collection_group("billing").where("stripeSubscriptionId", "==", ...)` requires a `COLLECTION_GROUP_ASC` single-field index for `billing.stripeSubscriptionId`. Added a `fieldOverrides` entry (COLLECTION + COLLECTION_GROUP), deployed it to both projects, and confirmed it READY. The live audit now passes **21/21** query patterns on both staging and production.
- All other patterns passed on both projects, including the new `farms` expiry indexes, feeds/recipes/feedings/milkRecords/inventoryTransactions/scenarios/farmMembers/feeding-failure client queries, and the collection-group feeding-failure queries. Re-run this live audit whenever query shapes change.

## Google SSO production attempt (30 Dec 2026)

- Operator signed in with Google as `info@socialstarplus.com` on production. Production `phase1Trial` was (and remains) `false`; the intended gate in `AuthService.loginWithGoogle` signs the new Google Auth user out and the login page shows `Trial signup is not open yet.` (the error renders via `error()` in the login template).
- Firebase Auth has the resulting `google.com` user, but there is no `users/{uid}` profile, farm or membership. No trial was created, so the email scheduler had nothing to send. This is the gate, not an OAuth failure. The account can be reused after the flag is enabled: retry Google sign-in → `/setup` → attestation → `start_trial`. Production flag was not changed in this step.

## Google SSO staging verification (30 Dec 2026)

- Operator signed in with Google as `info@socialstarplus.com` on staging while `phase1Trial` was temporarily true. The new Google Auth user was routed to `/setup`; after confirming the US business attestation and clicking the setup action, `start_trial` created `farm-lrRuPqH6aQRc4WvDZ4vdodqSR1G3` with owner membership, display name, US attestation timestamp, `marketingConsent: false`, and sample data. A second Google sign-in at 10:43 UTC found the profile and exercised the existing-user path.
- No email arrived at first because the scheduler's next scheduled run was 15:46 UTC. A manual run at 10:46 UTC logged `sent 1 across 5 farms; 0 errors` and recorded `trialEmailSent.day1` for the new farm. Staging `phase1Trial` was then restored to false.
- **Setup UX fix:** the setup page now explains that confirming US business use creates the 14-day trial; the initial button reads "Start 14-day trial" and "Retry" only appears after a failed attempt. English and Italian strings updated.
- Production remained false at this point; it was opened later — see "Production launch gate opened" below. The orphan production Google Auth user can be reused.

## Sample data localization and second Google retry (30 Dec 2026)

- **Sample feeds now follow the user's language.** `sample_seed.py` maps the eight sample feeds to English names for `language: en` and keeps the original Italian names for `language: it` (the sample recipe and group names were already English). `start_trial` passes the stored signup language; `provision_test_farm.py` passes its `--language`. Sample recipe-line `feedName` values use the same localized names. Tests cover English and Italian seeding plus the default-English happy path.
- **Existing English trials migrated:** a one-off, idempotent migration renamed only `sample: true` feeds whose names still matched the Italian defaults, and updated matching recipe-line names. It changed **4 English staging farms, 32 feeds and 32 sample recipe lines**; it did not touch Italian-language farms, user-renamed feeds, or imported `GT-` feeds. Production had no sample-seeded (`sample: true`) farms, so no production data changed.
- **Second Google signup (`contentofamilia@gmail.com`):** the first attempt at 11:00 UTC created only a staging Auth user while `phase1Trial` was closed; no profile/farm existed. After sample localization, staging was reopened and the operator completed `/setup` at 11:20 UTC: owner membership and trial farm `farm-nmTrOMiWraPKvjNot8McHYoEnDU2` exist, `language: en`, `marketingConsent: false`, and the seeded sample feed is English (`Farm corn silage`). The earlier login hang was the gate, not the browser-extension/COOP/Firestore console lines.
- **State:** staging `phase1Trial` was restored to false at 11:23 UTC; production remained false at that point (opened later — see below). No welcome email was due at signup because the scheduler's next run was 16:46 UTC; a manual run at 11:23 UTC logged `sent 1 across 6 farms; 0 errors` and recorded `trialEmailSent.day1` for `contentofamilia@gmail.com` (and `info@socialstarplus.com` had been sent at 10:46 UTC). Inbox receipt remains the operator's check.

## Production launch gate opened (30 Dec 2026)

- With the pre-flip gates met — Google SSO verified on staging with two Google accounts, the welcome email confirmed received in staging, the live index audit at 21/21 on both projects, and English sample-data seeding/migration verified — production `phase1Trial` was set to **true**. Production `phase2Billing` remains true; staging `phase1Trial` is false.
- Verification: `https://rationprofit.savvyworker.com/register` loads the public registration form with name, farm, currency, email, password, US attestation, and Google sign-in. Public US signup is open.
- The orphan production Google Auth user for `info@socialstarplus.com` (no profile) can complete signup by retrying Google sign-in and finishing `/setup`. New trials seed English sample data.
- Remaining after the flip: week-one portal rehearsal (completed 30 Dec 2026; see below), US traffic plan, Resend when volume grows, billing UI specs, and the deferred Phase 3/unit/dormant-deletion items. The trial email scheduler is active in both projects.

## Production Google signups and welcome-email trigger (30 Dec 2026)

- After the production flag opened, two Google signups completed: `info@socialstarplus.com` created trial `farm-1hFtmrEyQSR7FBlK2hORzoNRiqw2` at 11:32 UTC, and `contentofamilia@gmail.com` created `farm-zZH4fqWM1aXHWyly27uhAYEerHs1` at 11:40 UTC. Both are `trial`, `language: en`, USD, with `sampleSeedVersion` 1 and English sample feeds.
- The production scheduler had last run at 09:25 UTC and was next due at 15:25 UTC, so both farms still had an empty `trialEmailSent` map immediately after signup. A manual `trial_email_job` run at 11:47 UTC logged `Trial email job (smtp): sent 2 across 3 farms; 0 errors`; both day-1 welcomes were accepted by Gmail SMTP. Inbox receipt is the operator's check.
- The scheduler poll interval (6 hours) means a welcome can take up to 6 hours unless manually triggered. Immediate signup-triggered welcome delivery remains a possible future improvement; no code change was made here.

## Launch operations decisions and first-week baseline (30 Dec 2026)

- **Welcome email cadence — decision: keep the 6-hour scheduler for the first cohort.** Do not add an instant signup-triggered welcome now. Revisit only if first-cohort return-rate data suggests timing matters; a US-friendly morning send may be preferable if instant delivery is ever added. No code change.
- **Production Google accounts:** `info@socialstarplus.com` and `contentofamilia@gmail.com` both completed `/setup`; each now has a production trial farm, owner membership and English sample data. The earlier "orphaned Google user" note for `info@socialstarplus.com` is resolved and no longer applies.
- **Production analytics baseline:** `analyticsEvents` has exactly **2** `trial_started` events, both from the operator Google trials on 30 Dec 2026 (`farm-1hFtmrEyQSR7FBlK2hORzoNRiqw2` and `farm-zZH4fqWM1aXHWyly27uhAYEerHs1`). The older email/password test farm has no `trial_started` event, so it is not counted. There are **0 external production trials**; all current production farms are operator-created.
- **Gate-report caveat before the first cohort review (resolved later the same day):** at baseline the script defaulted to staging project `nicola-milk-farm`, loaded the staging service-account key, and had no operator/test-farm exclusion. It was made production-capable and verified — see the next section. Local gcloud ADC is not used.

## Production gate-report credentials and exclusions (30 Dec 2026)

- **Credential setup:** added production service account `gate-report-reader@rationprofit-prod.iam.gserviceaccount.com` with only `roles/datastore.viewer` at project level. The org policy `constraints/iam.disableServiceAccountKeyCreation` is enforced, so no service-account key was created (and none exists). Production reports use short-lived impersonation through the operator's Firebase CLI login; the IAM Credentials API was already enabled.
- **Impersonation grant:** `user:marcin.ufniarz@savvyworker.com` has `roles/iam.serviceAccountTokenCreator` on that service account only. Grants took roughly a minute to propagate; the impersonated token lifetime is 600 seconds.
- **Gate report update:** `scripts/compute_gate_report.py` now defaults to `rationprofit-prod`, uses read-only impersonation for production, keeps the existing local staging key for `--project nicola-milk-farm`, validates anything passed via `--credentials` against `--project`, and adds repeatable `--exclude-farm FARM_ID`. JSON/Markdown now include `project` and `excludedFarms`.
- **Verification:** a production 30 Dec 2026 report returns `total: 2` (the two operator Google trials); with both operator farm IDs excluded it returns `total: 0`. Staging regression returned `total: 5`; a staging key rejected for the production project exits with the project-mismatch error. No data was modified by these report runs.
- **First-cohort use:** use a cohort start after 30 Dec (for example January 2027) or pass the two operator farm IDs to `--exclude-farm`. Operator credentials and usage are documented in `docs/OPERATIONS.md`. External production trials remain 0; the 50-trial gate has not started counting.

## Build-plan audit after the US launch (30 Dec 2026)

- The phase-by-phase audit is recorded in [BUILD_PLAN_STATUS.md](../BUILD_PLAN_STATUS.md). It distinguishes live functionality, recorded commitments not yet built, post-launch phases, deliberate deferrals and operational/legal follow-ups.
- The three priority fixes from that audit — subprocessor disclosure, public pricing page and email-hash cooldown — were completed later the same day; see below. Per-IP throttling and operator override/extension tooling, cancellation/winback emails, self-service paid-plan switching, and the Phase 3–5 work remain open.

## Post-launch fixes: disclosure, pricing page, email-hash cooldown (30 Dec 2026)

- **Legal disclosure corrected:** `docs/legal/PRIVACY_POLICY.md`, `PRIVACY_POLICY_IT.md`, `DPA.md` and the in-app English/Italian legal content now name Google Workspace SMTP for transactional email, and Resend was removed from the live disclosures and DPA Annex 2. The Privacy Policy "last updated" date was advanced to 30 Dec 2026. The in-app Italian legal set has no separate DPA, so `/dpa` in Italian continues to fall back to the English DPA. The lawyer and professional-translation reviews remain open, and the dormant-deletion job is still unimplemented.
- **Public pricing page shipped:** `/pricing` no longer redirects to the dashboard. The new bilingual public page shows the three live tiers — Starter **$39/month or $390/year**, Professional **$89/month or $890/year**, Enterprise **Custom / Contact sales** — with enforced seat limits and feature differences, a 14-day-trial CTA, and an Enterprise mailto link. Guests are routed to `/register`. Signed-in visitors now get the billing panel in-place (current plan, plan picker, upgrade and Manage billing actions) instead of being sent back to the dashboard. The page is reachable signed-out and inside the authenticated shell. This satisfies the plan's minimum public-pricing-page requirement; broader Phase 5 marketing content remains future work.
- **Email-hash cooldown implemented:** `functions/trial_identity.py` now trims, NFKC-normalizes and case-folds the email, stores SHA-256 at `trialIdentityUses/{emailHash}` with `lastTrialAt`, and blocks a new trial within 90 days with `FAILED_PRECONDITION`. `start_trial` checks before creation and includes the identity write in the same Firestore batch as the new farm/profile/membership/sample data. Only the hash and timestamp are stored. It applies to new trials from this deploy; existing trials were not backfilled. Per-IP throttling and the operator override/extension scripts are still open. The cooldown blocks reuse of the same normalized email across UIDs, **not** a genuinely different email address.
- **Verification and deployment:** backend **132 passed** (two new cooldown tests); Karma **110/110** (three new pricing tests); `npm run verify` passed. Hosting was deployed to staging and production; `start_trial` was deployed to both projects. Production `start_trial` is revision `start-trial-00006-jax` (updated 12:43 UTC). Staging and production browser checks confirmed all three pricing tiers, the correct trial/Enterprise links, the Italian switch, and the corrected privacy/DPA text with no Resend reference. Pricing screenshots: `.backups/pricing-staging.png`, `.backups/pricing-production.png` (gitignored).

## Post-launch UX follow-up: signed-in pricing, farm settings, rule hardening (30 Dec 2026)

- **Pricing no longer bounces signed-in users to the dashboard.** The signed-in `/pricing` page now embeds the existing billing panel, so the owner can see the current plan, choose Starter/Professional and monthly/annual, start the upgrade, or open Manage billing in-place. The hero CTA is "Manage your plan" and stays on the pricing page; signed-out visitors still get the trial CTAs. The signed-in hero subtitle now describes plan management rather than a trial. A staging trial owner verified the plan picker and the 12-second settle to "Free trial".
- **Farm settings shipped.** The new `/settings` route (nav item for owner and farm admin) lets the owner/admin rename the active farm, with validation (1–100 characters), loading/save/error states and success feedback. The route now uses `operatorGuard`: consultants may open it read-only, while feeders are redirected (the sidebar link was already owner/farm-admin only). The sidebar uses the existing "Settings" label and its header now displays the active farm name, updating immediately when a rename is saved. A staging owner renamed its disposable test farm through the UI, confirmed the sidebar updated, reloaded to confirm persistence, then restored the original name.
- **Farm-document write rule hardened.** While implementing rename, the existing farm update rule was found to let owner/farmAdmin browser clients rewrite any farm field, including `plan`, `planStatus`, `trialEndsAt`, `currency` and `featureGrants` — a billing/entitlement bypass. The rule now allows only `name` and `onboarding` updates, preserving the onboarding dismiss write; all plan/trial/billing/grants fields are Admin SDK/webhook-only. The change is deployed to staging and production. Rules tests: **42/42**, including owner/admin rename success and plan/status/grants/name-length denial plus consultant/feeder denial.
- **Invitations are still not implemented.** This was a direct user question; there is no invite button, email/accept flow, member list UI or invite callable. Signup creates only the owner membership and member creation is server-only. Self-service invitations remain Phase 3; an operator would have to provision an existing account via Admin SDK in the interim.
- **Verification and deployment:** Karma **112/112** (new pricing-panel and farm-settings specs), rules **42/42**, `npm run verify` passed; backend remained **132 passed** (no function code changed). Hosting and rules were deployed to staging and production. Staging browser checks: login → signed-in pricing stayed on `/pricing`, billing panel and plan picker rendered, no public header or round-trip CTA; farm rename saved and restored; production guest pricing and the `/settings` → `/login` unauthenticated redirect checked. Signed-in pricing screenshot: `.backups/pricing-signed-in-trial-staging.png` (gitignored).

## Post-launch cleanup: dashboard, pricing navigation, settings scope (30 Dec 2026)

- **Dashboard cleaned up:** the duplicate Plan/billing card (`mf-billing-status`) was removed from the dashboard; plan comparison and plan actions now live in one place, `/pricing`. The trial banner's Upgrade link and the sidebar link continue to reach it.
- **Pricing navigation added:** the sidebar now has a **Plans & pricing** item for every signed-in user. On `/pricing` the owner's billing panel remains in-page (no dashboard round-trip).
- **Settings expanded:** alongside the farm name, `/settings` now exposes the IOFC milk-price default. It uses the existing `set_farm_milk_price` callable (0–100 validation, owner/farmAdmin only, `farm.milk_price_changed` audit entry), and shows the value read-only to other roles. The page subtitle now covers identity and calculation defaults.
- **Settings audit:** [SETTINGS_INVENTORY.md](../SETTINGS_INVENTORY.md) records what Settings contains (farm name, IOFC milk-price default) and what should come next. Recommended order: in-app email preferences first (needs a consent-safe callable), then account display name (existing Auth/Firestore fields, small), then team/invitations (Phase 3; trigger is the first paying team). It also explains why toolbar language should not be duplicated yet, that currency is immutable, and that plan/billing stays on `/pricing`.
- **Verification and deployment:** Karma **113/113** (new milk-price settings test), `npm run verify` passed; no backend or rules changes in this pass. Staging browser checks: dashboard had 0 billing components/cards; sidebar **Plans & pricing** navigated to `/pricing` and showed the trial owner's plan picker; Settings headings were "Farm name" and "IOFC milk price default"; milk price `0.53` saved with "Milk price saved." and persisted after reload. The disposable staging farm's milk-price field was removed afterward. Hosting was deployed to staging and production. Screenshots: `.backups/dashboard-clean-staging.png`, `.backups/settings-staging.png` (gitignored).

## Security write-rule audit and hardening (30 Dec 2026)

- **SECURITY-002 (farm updates):** recorded as `[RESOLVED]` in the new root [KNOWN_ISSUES.md](../../KNOWN_ISSUES.md), with the six exploit paths and why the strict `name`/`onboarding` allowlist must not be widened. [BUILD_PLAN_STATUS.md](../BUILD_PLAN_STATUS.md) now has a matching security section; the full collection-by-collection pass is in [SECURITY_RULES_AUDIT.md](../SECURITY_RULES_AUDIT.md).
- **SECURITY-003 (user profiles):** the `users/{uid}` update rule was not field-whitelisted, so a client could rewrite `trialUsedAt`, `marketingConsent`, `trialEmailOptOutAt`, `usAttestationAt` and similar server-owned fields. Update is now limited to `uid` (only auth UID), `displayName`, `email` (only auth email), `language` (`en`/`it`) and `lastLoginAt`; create has its own safe-field allowlist plus farm ownership. All trial/consent/attestation fields are server-owned.
- **SECURITY-004 (analytics integrity):** direct client `analyticsEvents` writes and generic-callable server event types were possible. The Firestore collection is now server-written only, and `record_trial_event` accepts only the five client-emitted types (`feed_created`, `feed_imported`, `recipe_saved`, `group_created`, `targets_viewed`). `trial_started`, `trial_expired`, `trial_converted`, `subscription_active` and `first_own_recipe_saved` are server-owned; at that point `checkout_started` had no emitter and was classified server-only (an emitter was added in the follow-up below).
- **SECURITY-005 (lifecycle enforcement):** `isWriteableState` was only enforced on feeds. Recipes, recipe feed lines, groups, feeders, feedings and milk records now require it on create/update/delete, while retaining role and farmId-immutability checks. `farmMembers` is confirmed create/update/delete-denied; scenarios write is denied and reads stay feature-gated.
- **Role checks and greeting fallback:** the billing panel hides checkout/portal actions for consultants and farm admins (Karma spec added; server callables remain owner-only). `/settings` now uses `operatorGuard`, and its sidebar link remains owner/farm-admin only. `_first_name` already fell back to "there" for empty names; it now also avoids using an email-address display name as the first name, with tests for the helper and HTML/text greeting fallbacks.
- **Verification and deployment:** backend **144 passed**; rules **47/47**; Karma **116/116**; `npm run verify` passed. Rules, hosting and the affected functions (`record_trial_event`, `trial_email_job`) were deployed to staging and production. The live production ruleset was read back and contains the profile allowlist, server-only analytics rule and lifecycle-gated recipes (ruleset `410f3800-88b1-4a3d-b44f-88e01cd73136`); production functions updated to `record-trial-event-00002-qax` and `trial-email-job-00005-vut`. Production still had only 3 operator-created trials; its analytics events had only `server` and `stripe` sources. No evidence of exploitation found; the exposure window was before external traffic started.
- **Still open at that point:** per-IP trial throttling; operator scripts to clear cooldown/`trialUsedAt` and grant audited extensions; in-app email preferences (implemented in the follow-up below); invitations/member management; full billing UI specs; US traffic plan.

## Follow-up audit: coverage depth, checkout funnel, live state and email preferences (30 Dec 2026)

- **Write protection is create + update + delete, not update-only.** Recipes, recipe feed lines, groups, feeders, feedings, milk records and feeds all gate create, update and delete on `isWriteableState` (plus role and farmId-immutability checks). The rules suite now tests update/delete denial in grace and dormant for every one of those collections, not only creates.
- **Previously unlisted paths confirmed:** `system/featureFlags` is public-read/write-false; `system/planCatalog` falls under the write-false `system/{docId}` rule; `farms/{farmId}/billing/account` and top-level `invitations/{token}` have no matching allow and are default-denied; `targetOverrides` and `auditLog` are write-false; a feeding's `farmId` is immutable. Explicit denial tests were added for these paths.
- **Test depth:** SECURITY-003 now individually asserts `trialUsedAt`, `marketingConsent`, `trialEmailOptOutAt`, `usAttestationAt`, `createdAt`, `marketingConsentAt` and `farmId`, plus auth-mismatched email/uid and invalid language; SECURITY-002 covers all six farm billing fields plus ownerUid and combined payloads.
- **`checkout_started` has an emitter now:** `create_checkout_session` writes a server-sourced `checkout_started` event after Stripe creates the session (best-effort so analytics cannot block Checkout). The event carries plan, cycle and session ID. The gate report includes `checkout_started` in its server-reliable list and prints a `checkoutStarted` funnel count. Backend tests assert the event; production gate report ran successfully with the new metric (0 operator-cohort checkouts at baseline).
- **Live plan-state reactivity:** `hasFeature` is signal-backed from the farm-document listener; the trial banner and onboarding checklist already subscribe to the farm document. The billing panel was the gap — it loaded status only on active-farm changes. It now refetches when `FarmContextService.farmRevision` changes, with a sequence guard against stale responses. Live staging test changed a trial farm to grace and back while `/pricing` was open: billing status and banner both updated without reload, then restored.
- **Email preferences implemented:** the new `set_email_preferences` callable lets the signed-in user set `marketingConsent` and writes `marketingConsentAt` in one transaction. The Settings Email preferences card calls it; accounts with `trialEmailOptOutAt` see an opt-out message, not a toggle, and the callable refuses marketing opt-in for them. `start_trial` records `marketingConsentAt` at signup and the unsubscribe handler updates it on global opt-out. Live staging test saved consent false→true, confirmed the timestamp and persistence across reload, and confirmed the global-opt-out UI. Re-subscribing after a global unsubscribe remains a support action.
- **Verification and deployment:** backend **147 passed**; rules **50/50**; Karma **118/118**; `npm run verify` passed. Hosting and functions `create_checkout_session`, `set_email_preferences`, `start_trial` and `email_unsubscribe` were deployed to staging and production. Production revisions: `create-checkout-session-00005-cab`, `set-email-preferences-00001-zap`, `start-trial-00007-siz`, `email-unsubscribe-00002-voh`. Firestore rules were unchanged in this follow-up. Live staging test data was restored.
- **Docs updated:** [SECURITY_RULES_AUDIT.md](../SECURITY_RULES_AUDIT.md) now includes the extra paths, write-shape confirmation, test depth, funnel signal and reactivity. [SETTINGS_INVENTORY.md](../SETTINGS_INVENTORY.md) marks email preferences implemented and reorders remaining candidates: account display name, full billing-frontend coverage, then invitations.
- **Still open:** global-unsubscribe re-opt-in self-service (currently contact support); per-IP trial throttling; operator override/extension scripts; full billing-frontend specs for checkout/portal calls and feature reactivity; Phase 3 invitations; US traffic plan.

## Correction: live purchase and refund happened on 29 Dec 2026 (30 Dec 2026)

- Stripe's **live** account contains a real purchase for the production test farm `farm-19fLlVAbYwgWvWM4wRbdneHuwS02`: checkout session `cs_live_bgGCS5AQ5L5jcyfrQ2v8sEONu9vnvbR7pX74h92mvdAJobYvYXA2lbbSrR` completed and paid at **05:43:55 UTC on 29 Dec**, with a $39.00 charge `ch_3UrtCNBk1I79MgRu1mc6yUsy`. Subscription `sub_1UrtCQBk1I79MgRuwveJBvq7` ran from 05:43:50 to 05:52:54 UTC. The app recorded `trial_converted` and `subscription_active` from Stripe at 05:44 UTC.
- The charge was **fully refunded** ($39.00, refund `re_3UrtCNBk1I79MgRu1BCtN26D`, succeeded at 05:52:55 UTC) with credit note `cn_1UrtL8Bk1I79MgRuO1J6Gm1r`. The farm is currently `trial/trial` with `billing/account` absent, which is why the in-app state alone did not show the earlier purchase.
- **Record correction:** earlier phrasing that the live purchase → refund flow had not been completed was inaccurate. That statement described a separate live Checkout reachability session with no payment; the 29 Dec live purchase and refund are verified. No further checkout/webhook/refund test is needed for the live payment path.
- **Live portal rehearsal completed 30 Dec 2026:** the earlier unconfirmed item was the live Customer Portal with an **active** subscription. The operator made a second live purchase — $39 Starter monthly on the Contento Familia farm `farm-zZH4fqWM1aXHWyly27uhAYEerHs1` (subscription `sub_1UsOTuBk1I79MgRunLiqJYyh`, created 15:07:59 UTC) — and confirmed the **Manage billing** link works live. The webhook moved the farm to `starter/active`, recorded `subscription_active`, and the pricing page wrote two server-sourced `checkout_started` events. The subscription was canceled at 15:14:44 UTC, the charge `ch_3UsOTsBk1I79MgRu1ObAqG4x` was fully refunded ($39.00; refund `re_3UsOTsBk1I79MgRu1DDh9Gvd` succeeded 15:16:47 UTC), and the app moved the farm to `starter/grace` at 15:16:49 UTC with `graceEndsAt` 2027-01-29. The 29 Dec live purchase/refund was also complete. No further purchase is needed for the live portal rehearsal.
- **Design notes recorded from the review:** the email-preferences trade-off (global-unsubscribe re-opt-in requires support; explicit re-consent could replace it later) is in [SETTINGS_INVENTORY.md](../SETTINGS_INVENTORY.md); the broad `farmRevision` billing-refetch note is in [SECURITY_RULES_AUDIT.md](../SECURITY_RULES_AUDIT.md).
