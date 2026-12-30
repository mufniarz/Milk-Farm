# Build-plan status after the US launch

**Audited:** 30 December 2026 against the phased roadmap in
[BUSINESS_MODEL.md](BUSINESS_MODEL.md) and the recorded decisions in
[phase0/README.md](phase0/README.md). Updated the same day after the legal
disclosure correction, public pricing page and email-hash cooldown shipped, and
after the follow-up security write-rule audit.

## Bottom line

The Phase 1 trial product and the Phase 2 billing foundation are live. The
gate report is now production-capable. What remains is a short list of
recorded commitments that were not built, the post-launch phases, and
business/operational work. The biggest launch constraint is **traffic**:
production has 0 external trials as of this audit.

The three priority fixes from the first audit — subprocessor disclosure,
pricing page and email-hash cooldown — are now shipped.

A follow-up write-rule audit also found and fixed three more client-write
gaps beyond the farm rule; see [Security write-rule audit](#security-write-rule-audit-30-dec-2026).

## Recorded commitments still not implemented

| Item | Plan source | Current state | Risk / trigger |
|---|---|---|---|
| Per-IP throttling on `start_trial` | Trial-abuse decision: cooldown per email **plus** per-IP throttling | No IP throttling or equivalent callable rate limit found. The new email-hash cooldown blocks reuse of the same normalized email across UIDs only. | A person using genuinely different email addresses is not rate-limited by the hash cooldown. Add before meaningful traffic; choose thresholds carefully to avoid blocking shared farm/office IPs. |
| Operator audit/override for trial identity | Same decision: operator-only script to clear a cooldown or `trialUsedAt` for a legitimate case | No script; `scripts/` has no trial-identity tool. Cooldown records can now exist in `trialIdentityUses`. | Support cannot clear a legitimate blocked user without direct Firestore edits. |
| One-off 7-day trial extension, audited | Phase 0 decisions | No operator script or audit trail; `trialEndsAt` is only set at creation. | Any extension is currently a manual data edit without a standard record. |
| Cancellation winback emails (+7/+30/+90 days) | Phase 0 decisions; also cancellation-specific messaging | `trial_email_content.py` covers the 10 trial milestones only. No cancellation, winback or invite email code exists. Cancellation does set `cancelledAt` and moves the farm to grace, so the data exists. | Cancelled customers get no winback sequence. This is separate from the approved trial-email sequence, which is fully configured. |
| Full cancellation/invite email set | Phase 1 plan: "10 emails ... plus cancel/invite emails" | Invite emails are blocked on Phase 3 (no invitation flow). Cancellation emails are absent. | Needed with member management and winback. |
| Self-service paid-plan upgrade/downgrade | Phase 2 exit scope: "upgrade/downgrade" | Checkout is intentionally limited to `trial`, `grace` or `dormant` farms. Active paid farms can only use the Portal, and the Portal configuration has `subscription_update` disabled. Webhooks can apply plan changes, but users cannot switch plans themselves. | Paid customers cannot self-service move between Starter and Professional. Decide whether this is deferred or is a Phase 2 gap. |
| Billing UI Karma specs | Report's residual coverage gap; Phase 2 UI | The new `BillingStatusComponent` spec covers plan-picker/Manage-billing visibility for owner versus consultant/farmAdmin and the trial/paid branches. Checkout/portal callable calls and `hasFeature` reactivity still lack frontend specs; backend billing tests exist. | Lower residual risk on the role-gating path, but the billing UI still lacks full regression coverage. |

## Security write-rule audit (30 Dec 2026)

- **[RESOLVED] SECURITY-002 — farm update rule was too permissive.** Owners/farm-admins could write any farm field, including `plan`, `planStatus`, `trialEndsAt`, `graceEndsAt`, `featureGrants` and `currency`. Client writes are now limited to `name` and `onboarding`; all billing/entitlement fields are server-only. **Rules 50/50.**
- **[RESOLVED] SECURITY-003 — user profile writes were not field-whitelisted.** A browser could rewrite `trialUsedAt`, `marketingConsent`, `trialEmailOptOutAt`, `usAttestationAt` and other server-owned profile data. Updates are now limited to login/profile-sync fields; create has its own allowlist and farm-ownership check. **Rules 50/50.**
- **[RESOLVED] SECURITY-004 — server-owned analytics event types were client-writable.** Direct client analytics writes were possible and the generic `record_trial_event` callable accepted conversion/lifecycle types. `analyticsEvents` is now server-written only and the generic callable accepts only the five client-emitted types. **Backend 147, rules 50/50.**
- **[RESOLVED] SECURITY-005 — grace/dormant write protection was missing beyond feeds.** Recipes, recipe feed lines, groups, feeders, feedings and milk records were still client-writable in read-only lifecycle states. They now require `isWriteableState`, with regression tests. **Rules 50/50.**
- **Coverage confirmations (30 Dec follow-up):** lifecycle gating applies to create, update and delete for every affected collection (feeds, recipes, recipe feed lines, groups, feeders, feedings, milk records), with per-collection create/update/delete tests. `users/{uid}` tests cover `trialUsedAt`, `marketingConsent`, `trialEmailOptOutAt`, `usAttestationAt`, `createdAt`, `farmId`, `email`, `uid` and `language`. `system/featureFlags`, `system/planCatalog`, farm `billing/account`, `targetOverrides`, `auditLog` and top-level `invitations` writes are denied and tested.
- **Funnel and live-state follow-ups:** `checkout_started` is now emitted server-side by `create_checkout_session` and included in the gate report (`checkoutStarted`). The billing panel refetches on farm-document changes via `farmRevision`; the trial banner and onboarding checklist already subscribe to the farm document. Live staging verification moved a trial farm to grace and back without reload, updating both the pricing panel and banner.
- **Email preferences:** the Settings email-preferences card now uses `set_email_preferences` for marketing consent (`marketingConsent` + `marketingConsentAt`); signup/unsubscribe timestamps are recorded, and globally unsubscribed accounts see a message and are blocked from marketing opt-in at the callable.
- Full exploit summaries, evidence and open security-adjacent items: [KNOWN_ISSUES.md](../KNOWN_ISSUES.md). Collection-by-collection audit: [SECURITY_RULES_AUDIT.md](SECURITY_RULES_AUDIT.md). No external production trials existed during the exposure window; production analytics showed only expected `server` and `stripe` sources.

## Phase status

### Live / complete in the current build

- Trial signup with UID idempotency, one-trial-per-user check, US attestation,
  sample data localized by language, deterministic sample recipe and trial
  expiry state.
- Trial banner, expiry gating, onboarding checklist, first-value tracking,
  server analytics, and the production-capable gate report with test-farm
  exclusions.
- 90-day email-hash trial cooldown for new trials: SHA-256 of the normalized
  email is stored with `lastTrialAt` in `trialIdentityUses/{hash}`, and the
  check + record are part of the trial creation flow. It applies prospectively
  from 30 Dec 2026; existing operator trials were not backfilled.
- Public `/pricing` page with the three live tiers, USD monthly/annual prices,
  trial CTAs and an Enterprise contact-sales email. It is bilingual (English
  and Italian) and works signed-out. Signed-in visitors now get the billing
  panel in-place (current plan, plan picker, upgrade and Manage billing)
  instead of a round-trip CTA back to the dashboard. All signed-in users have a
  **Plans & pricing** sidebar link; the duplicate Plan card was removed from
  the dashboard.
- Farm settings (`/settings`) for owner and farm admin: rename the active farm,
  or change the IOFC milk-price default (the existing audited
  `set_farm_milk_price` callable). Consultants can open the route read-only;
  feeders are redirected by `operatorGuard`. The active name is shown in the
  sidebar and updates immediately after saving. The farm update rule was
  narrowed to `name` and `onboarding`, closing a browser-side path that could
  otherwise rewrite plan, trial, currency or feature grants.
- Settings also includes the personal Email preferences card for marketing
  consent via `set_email_preferences`; the global unsubscribe state is
  respected. Settings scope and the next candidates (account display name,
  full billing-frontend coverage, team/invitations) are recorded in
  [SETTINGS_INVENTORY.md](SETTINGS_INVENTORY.md).
- The 10 approved trial emails (days 1, 3, 7, 13, 14, 21, 44, 90, 180, 365)
  via Gmail SMTP; marketing milestones require consent.
- Live Stripe Checkout, Customer Portal, signed webhook, plan/entitlement
  enforcement and the operator Enterprise plan path. Production is configured
  for live Stripe; staging is test mode.
- Shared production tenancy for new signups, trial expiry (trial → grace →
  dormant) and the nightly seat-limit recompute.

### Phase 1 / 1.5 residuals

- Trial-abuse residuals: per-IP throttling and operator override/extension
  tooling remain. The email-hash cooldown shipped.
- Cancellation emails are not complete. The public pricing page shipped on
  30 Dec 2026.
- The welcome email intentionally remains on the 6-hour scheduler (recorded
  decision, not a gap). Immediate signup-time delivery is not planned for the
  first cohort.
- The first real cohort still needs operational checks at day 3 and later:
  subsequent email milestones, trial expiry at day 14, first-value events and
  the 50-trial gate. These are not code gaps.

### Phase 2 — billing residuals

- No self-service plan switching between paid tiers.
- **Live purchase and refund verified 29 Dec 2026 (record corrected 30 Dec):**
  the production test farm completed a live $39 Starter Checkout. The webhook
  recorded `trial_converted` + `subscription_active`, the subscription was
  canceled nine minutes later, and the charge was fully refunded with a credit
  note. The remaining rehearsal item is the **live Customer Portal while a
  subscription is active** — the recorded live-portal check was done without an
  active subscription, test-mode portal evidence was accepted for launch, and
  no portal call was logged during the active window.
- A BillingStatus role/plan-action spec was added; checkout/portal callable
  behavior and `hasFeature` reactivity still lack frontend specs.
- Stripe handles payment retries/dunning; the app maps `past_due` and keeps
  grants until cancellation → grace. No separate dunning implementation is
  required by the plan as written.

### Phase 3 — member management (not started)

Invitations, pending-invite acceptance/expiry/resend, member list UI, role
changes, revoke, ownership transfer and owner-initiated farm deletion have no
implementation. The data model already has `invited`/`active`/`revoked`
member statuses, roles, `invitedBy`, an owner membership, and the
`seatLimitExceeded` nightly recompute. The `phase3Members` flag is unused in
the app. This phase is explicitly post-launch.

There is currently **no self-service way to invite anyone**: signup creates
only the owner membership, member creation is server-only, and the settings
page covers only the farm name and IOFC milk-price default. A manual Admin SDK
membership edit is the only interim path and is not a substitute for an
invitation flow.

Solo trials do not need invitations. The practical urgency trigger is the
first paying customer with a team, or a deliberately chosen quiet window before
traffic arrives if the team wants to start the Phase 3 build earlier.

### Phase 4 — shared multi-tenant

New signups already use the shared production database. No migration path or
tooling for existing dedicated-customer Firebase projects is present in the
repo. That migration remains Phase 4; the plan says existing customers stay on
their current arrangements unless they choose to move.

### Phase 5 — onboarding and acquisition (not started)

The full guided onboarding wizard is not built; the Phase 1 checklist is the
current experience and is the recorded fallback. Help centre, case studies,
paid acquisition and broader marketing/pricing content beyond the new minimum
public `/pricing` page are absent. The US traffic plan and channel choice are
business decisions and the real constraint on reaching the 50-trial gate.

## Legal, retention and operational residuals

- **Subprocessor disclosure (resolved 30 December 2026):** the privacy policy
  (English, Italian and in-app), DPA Annex 2 and in-app DPA now name **Google
  Workspace SMTP** for transactional email and no longer list Resend. This
  corrects the live mismatch; the earlier wording remains in git history.
  Lawyer review of the revised wording is still part of the legal review.
- **Dormant-data deletion job:** the retention policy promises deletion or
  anonymisation 24 months after dormancy. `dormantSince` is recorded, but no
  deletion/anonymisation job exists. The runway is long; the legal commitment
  is live.
- **Legal review:** the legal README records that a qualified lawyer should
  review the finalized English terms and that the Italian translations need a
  professional review. The EU representative item applies only if/when the
  service is offered in the EU/EEA.
- **Separate RationProfit SMTP app password:** still a hygiene follow-up.
  RationProfit reuses the savvy-worker Workspace app password.
- **Resend switch:** code supports `EMAIL_PROVIDER=resend`; production uses
  Gmail SMTP. Plan says switch when volume approaches Gmail/deliverability
  limits (~500+/month or ~2,000/day Workspace cap). No code change needed.

## Deliberately deferred by recorded decisions

- Immediate welcome email at signup.
- `$/cwt` milk and `$/ton` feed units (stay on `$/kg` until US users ask).
- Referral program (no attribution field or half-feature).
- Phase 3, full onboarding wizard, broader marketing/pricing content beyond
  the minimum live `/pricing` page, help centre, case studies and acquisition
  (post-launch / after the gate).
- Dormant deletion job (24-month runway) and the separate app password.
- Resend activation (when volume warrants it).

## Immediate next actions

1. **Traffic:** choose and activate the US channel(s). Without traffic the
   funnel is technically ready but commercially silent.
2. **Before scaling volume:** add per-IP/callable throttling and operator
   override/audit tooling. The email-hash cooldown is live, but it does not
   stop genuinely different email addresses.
3. **Legal:** schedule the outstanding lawyer review and plan the dormant-data
   deletion work before the 24-month retention deadline.
4. **Week-one rehearsal:** the live purchase, conversion webhook, cancellation
   and full refund already happened on 29 Dec 2026. Only the live Customer
   Portal with an active subscription remains unconfirmed. For the first real
   cohort, also check day-3/day-7 email and the trial expiry transition.
