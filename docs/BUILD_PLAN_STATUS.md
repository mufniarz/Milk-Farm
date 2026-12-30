# Build-plan status after the US launch

**Audited:** 30 December 2026, against the phased roadmap in
[BUSINESS_MODEL.md](BUSINESS_MODEL.md), the recorded decisions in
[phase0/README.md](phase0/README.md), and the code at commit `b2d054a`.

## Bottom line

The Phase 1 trial product and the Phase 2 billing foundation are live. The
gate report is now production-capable. What remains is a short list of
recorded commitments that were not built, the post-launch phases, and
business/operational work. The biggest launch constraint is **traffic**:
production has 0 external trials as of this audit.

## Recorded commitments still not implemented

| Item | Plan source | Current state | Risk / trigger |
|---|---|---|---|
| 90-day hashed-email trial cooldown | Phase 0 decisions: one trial per user **and** a 90-day cooldown per hashed normalised email | `functions/trial_identity.py` is a deliberate no-op returning `False`; `start_trial` calls the hook but stores no `trialIdentityUses`. Only `users/{uid}.trialUsedAt` blocks. | A person can get another trial with a different email/UID. Prioritise before meaningful traffic or if duplicate trials appear. |
| Per-IP throttling on `start_trial` | Same trial-abuse decision | No IP throttling or equivalent callable rate limit found. | Combined with the missing hash cooldown, signup abuse is not rate-limited. |
| Operator audit/override for trial identity | Same decision: operator-only script to clear a cooldown or `trialUsedAt` for a legitimate case | No script; `scripts/` has no trial-identity tool. | Support cannot clear a legitimate blocked user without direct Firestore edits. |
| One-off 7-day trial extension, audited | Phase 0 decisions | No operator script or audit trail; `trialEndsAt` is only set at creation. | Any extension is currently a manual data edit without a standard record. |
| Cancellation winback emails (+7/+30/+90 days) | Phase 0 decisions; also cancellation-specific messaging | `trial_email_content.py` covers the 10 trial milestones only. No cancellation, winback or invite email code exists. Cancellation does set `cancelledAt` and moves the farm to grace, so the data exists. | Cancelled customers get no winback sequence. This is separate from the approved trial-email sequence, which is fully configured. |
| Full cancellation/invite email set | Phase 1 plan: "10 emails ... plus cancel/invite emails" | Invite emails are blocked on Phase 3 (no invitation flow). Cancellation emails are absent. | Needed with member management and winback. |
| Public `/pricing` page | Phase 1.5 deliverable and a recorded launch prerequisite (rewrite or redirect the external dairy page; otherwise invitation-only) | `src/app/app.routes.ts` redirects `/pricing` to `/dashboard`; no pricing component exists. The launch report reclassifies the full page as Phase 5. | **Decision discrepancy:** production is open although this prerequisite was not met. Record an explicit waiver or ship a minimum page. Enterprise "Contact sales" also depends on it. |
| Self-service paid-plan upgrade/downgrade | Phase 2 exit scope: "upgrade/downgrade" | Checkout is intentionally limited to `trial`, `grace` or `dormant` farms. Active paid farms can only use the Portal, and the Portal configuration has `subscription_update` disabled. Webhooks can apply plan changes, but users cannot switch plans themselves. | Paid customers cannot self-service move between Starter and Professional. Decide whether this is deferred or is a Phase 2 gap. |
| Billing UI Karma specs | Report's residual coverage gap; Phase 2 UI | No frontend spec covers `billing-status`, plan picker, checkout/portal actions or `hasFeature` reactivity. Backend billing tests exist. | Code is live without UI regression coverage for the money path. |

## Phase status

### Live / complete in the current build

- Trial signup with UID idempotency, one-trial-per-user check, US attestation,
  sample data localized by language, deterministic sample recipe and trial
  expiry state.
- Trial banner, expiry gating, onboarding checklist, first-value tracking,
  server analytics, and the production-capable gate report with test-farm
  exclusions.
- The 10 approved trial emails (days 1, 3, 7, 13, 14, 21, 44, 90, 180, 365)
  via Gmail SMTP; marketing milestones require consent.
- Live Stripe Checkout, Customer Portal, signed webhook, plan/entitlement
  enforcement and the operator Enterprise plan path. Production is configured
  for live Stripe; staging is test mode.
- Shared production tenancy for new signups, trial expiry (trial → grace →
  dormant) and the nightly seat-limit recompute.

### Phase 1 / 1.5 residuals

- Trial-abuse controls and support overrides listed above.
- Cancellation emails and the public pricing page are not complete.
- The welcome email intentionally remains on the 6-hour scheduler (recorded
  decision, not a gap). Immediate signup-time delivery is not planned for the
  first cohort.
- The first real cohort still needs operational checks at day 3 and later:
  subsequent email milestones, trial expiry at day 14, first-value events and
  the 50-trial gate. These are not code gaps.

### Phase 2 — billing residuals

- No self-service plan switching between paid tiers.
- No live-card portal rehearsal: production Checkout reachability was verified
  in live mode, but the live purchase → portal → refund flow has not been
  completed. This is the "week-one portal rehearsal" in the launch report.
- Frontend billing specs are missing.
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

### Phase 4 — shared multi-tenant

New signups already use the shared production database. No migration path or
tooling for existing dedicated-customer Firebase projects is present in the
repo. That migration remains Phase 4; the plan says existing customers stay on
their current arrangements unless they choose to move.

### Phase 5 — onboarding and acquisition (not started)

The full guided onboarding wizard is not built; the Phase 1 checklist is the
current experience and is the recorded fallback. Help centre, case studies,
paid acquisition and the public pricing page (including an Enterprise
"Contact sales" path) are absent. The US traffic plan and channel choice are
business decisions and the real constraint on reaching the 50-trial gate.

## Legal, retention and operational residuals

- **Subprocessor disclosure mismatch (needs attention):** the privacy policy
  (English, Italian and in-app), DPA Annex 2 and in-app DPA all name **Resend**
  as the transactional-email subprocessor. Production and staging actually send
  trial email through **Gmail/Workspace SMTP**. Either update the disclosures
  to cover Google Workspace email (and remove Resend until activated) or
  switch to Resend before relying on the current wording. This is a documents
  decision for the lawyer/product owner, not a code change made here.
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
- Phase 3, full onboarding wizard, pricing page, help centre, case studies and
  acquisition (post-launch / after the gate).
- Dormant deletion job (24-month runway) and the separate app password.
- Resend activation (when volume warrants it).

## Immediate next actions

1. **Traffic:** choose and activate the US channel(s). Without traffic the
   funnel is technically ready but commercially silent.
2. **Before scaling volume:** implement the hashed-email cooldown, add
   per-IP/callable throttling, and add operator override/audit tooling.
3. **Decide the pricing-page prerequisite:** either record a waiver for the
   Phase 1.5 requirement or ship a minimum `/pricing` page with the three tiers
   and Enterprise contact path.
4. **Legal hygiene:** align the Resend/Gmail subprocessor disclosure with the
   active transport and schedule the outstanding legal review.
5. **Week-one rehearsal:** after the first real cohort exists, exercise
   day-3/day-7 email, the trial expiry transition, and the live paid portal
   purchase/refund flow.
