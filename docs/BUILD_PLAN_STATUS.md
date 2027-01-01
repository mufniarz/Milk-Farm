# Build-plan status after the US launch

**Updated:** 31 December 2026 against the phased roadmap in
[BUSINESS_MODEL.md](BUSINESS_MODEL.md) and the recorded decisions in
[phase0/README.md](phase0/README.md). The 30 December audit covered the legal
disclosure correction, public pricing page, email-hash cooldown and security
write-rule follow-up; this update adds the 31 December team-management 1A
release.

## Bottom line

The Phase 1 trial product and the Phase 2 billing foundation are live. The
gate report is now production-capable. What remains is a short list of
recorded commitments that were not built, the post-launch phases, and
business/operational work. The biggest launch constraint is **traffic**:
production has 0 external trials as of this audit.

The three priority fixes from the first audit — subprocessor disclosure,
pricing page and email-hash cooldown — are now shipped.

Team management slices 1A, 1B and 1C (invitations, acceptance, roster and seat
enforcement; role changes, member revocation and ownership transfer; and
owner-initiated farm deletion with a 30-day restore window) are live in staging
and production.

A follow-up write-rule audit also found and fixed three more client-write
gaps beyond the farm rule; see [Security write-rule audit](#security-write-rule-audit-30-dec-2026).

## Recorded commitments still not implemented

| Item | Plan source | Current state | Risk / trigger |
|---|---|---|---|
| Per-IP throttling on `start_trial` | Trial-abuse decision: cooldown per email **plus** per-IP throttling | No IP throttling or equivalent callable rate limit found. The new email-hash cooldown blocks reuse of the same normalized email across UIDs only. | A person using genuinely different email addresses is not rate-limited by the hash cooldown. Add before meaningful traffic; choose thresholds carefully to avoid blocking shared farm/office IPs. |
| Operator audit/override for trial identity | Same decision: operator-only script to clear a cooldown or `trialUsedAt` for a legitimate case | No script; `scripts/` has no trial-identity tool. Cooldown records can now exist in `trialIdentityUses`. | Support cannot clear a legitimate blocked user without direct Firestore edits. |
| One-off 7-day trial extension, audited | Phase 0 decisions | No operator script or audit trail; `trialEndsAt` is only set at creation. | Any extension is currently a manual data edit without a standard record. |
| Cancellation winback emails (+7/+30/+90 days) | Phase 0 decisions; also cancellation-specific messaging | `trial_email_content.py` covers the 10 trial milestones only. No cancellation or winback email code. The transactional team invitation email shipped on 31 Dec 2026. Cancellation does set `cancelledAt` and moves the farm to grace, so the data exists. | Cancelled customers get no winback sequence. This is separate from the approved trial-email sequence, which is fully configured. |
| Full cancellation/invite email set | Phase 1 plan: "10 emails ... plus cancel/invite emails" | Invite emails shipped 31 Dec 2026: transactional team invite with farm/role details, a 7-day signed-token link and no UID-based unsubscribe header. An ownership-transfer confirmation email shipped in slice 1B. Cancellation emails are still absent. | Cancellation/winback messaging remains open. |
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
  instead of a round-trip CTA back to the dashboard. Owner, farm admin and
  consultant have a **Plans & pricing** sidebar link; since 1 January 2027 a
  feeder does not (direct `/pricing` redirects to Dashboard and the trial
  Upgrade link is hidden). The public page still works signed out. The
  duplicate Plan card was removed from the dashboard.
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
  full billing-frontend coverage, farm deletion) are recorded in
  [SETTINGS_INVENTORY.md](SETTINGS_INVENTORY.md). Team invitations and the roster
  shipped on 31 Dec 2026, followed by roles, removal and ownership transfer; see
  Phase 3 below.
- The 10 approved trial emails (days 1, 3, 7, 13, 14, 21, 44, 90, 180, 365)
  via Gmail SMTP; marketing milestones require consent.
- Live Stripe Checkout, Customer Portal, signed webhook, plan/entitlement
  enforcement and the operator Enterprise plan path. Production is configured
  for live Stripe; staging is test mode.
- **Live billing rehearsal completed 30 Dec 2026:** operator confirmed the
  Manage billing link works on the live Customer Portal with an active
  subscription. The $39 Starter subscription was canceled and fully refunded;
  the webhook moved the Contento Familia farm to grace/read-only. An earlier
  29 Dec live purchase on the production test farm was also fully refunded.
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
- A BillingStatus role/plan-action spec was added; checkout/portal callable
  behavior and `hasFeature` reactivity still lack frontend specs.
- Stripe handles payment retries/dunning; the app maps `past_due` and keeps
  grants until cancellation → grace. No separate dunning implementation is
  required by the plan as written.

### Phase 3 — member management (1A, 1B and 1C shipped)

**Shipped 31 December 2026 — team slice 1A:**

- **Invite by email:** the Settings → Team card lets an owner invite a farm
  admin, consultant or feeder; a farm admin can invite only consultants and
  feeders. A farm admin cannot resend or cancel an owner-issued farm-admin
  invitation. Invites are blocked in grace/dormant/expired-trial states and when
  active memberships reach the plan seat limit.
- **Invitation lifecycle:** pending invitations live in `invitations/{token}`,
  not as `farmMembers` with a special status. They expire after seven days,
  resend reuses the token with a fresh expiry, cancel marks the invitation
  revoked, and re-inviting after expiry creates a new token. Pending invitations
  do not consume a seat.
- **Acceptance:** `/accept-invite?token=...` supports existing accounts and an
  invitation-only new account without creating a trial farm or asking for a
  second attestation. The signed-in email must match the invitation email; a
  mismatch shows the invited address and a switch-account action. The
  accepting transaction re-reads the invitation, farm state, active seat count,
  existing membership and profile, then creates/reactivates the membership,
  marks the invitation accepted, updates the profile's active farm and writes an
  audit entry.
- **Roster and seats:** Settings shows active members, roles, join dates,
  pending invitations, expiry/resend/cancel actions and seat usage. Seat limits
  are enforced at invite and acceptance; only active memberships count. Starter
  is 3 active seats, Professional 10, Enterprise unlimited; trial and legacy are
  unlimited. The `/pricing` seat claims and the dairy page now reflect a live
  feature.
- **Multi-farm behaviour:** an existing account with memberships in several
  farms can switch farms from the sidebar. The selection is persisted through
  the server-owned `users/{uid}.farmId` via `set_active_farm`; acceptance of an
  invitation lands on the inviting farm. The client listens to its own
  memberships so a role or status change refreshes permissions without reload.

**Verification and deployment:** backend **162 passed** (14 new team tests and
one transactional-email header test), rules **51/51**, Karma **132/132**, and
`npm run verify` passed. Live staging verification created a pending invite,
observed `emailSent: true`, verified the wrong-account mismatch warning, then
created an invitation-only account through the emailed token and confirmed the
new account landed on the inviting farm while the owner's roster showed two
members and no pending invite. The seven callables, explicit invitation-deny
rules and hosting are deployed to `nicola-milk-farm` and `rationprofit-prod`;
production functions are ACTIVE and the production ruleset is
`ec4d2e2d-da40-44f1-acdc-4bba4c850a06`. The dairy marketing page's now-true seat
claims were restored in savvy-worker commit `396083a`.

**Shipped 31 December 2026 — team slice 1B (supersedes the preceding open
items except farm deletion):**

- **Member roles and removal:** the Settings → Team member rows now offer
  `Change role` and `Remove`. The owner can manage any active non-owner except
  themselves; a farm admin can manage consultants/feeders only. Role and revoke
  callables run server-side, cannot change/remove the owner role or self, and
  write audit entries. Removed memberships keep the document with
  `status: 'revoked'`; re-inviting reactivates the same document. Removal frees
  a seat and immediately recomputes the downgrade seat hold, clearing it and
  reapplying current-plan grants when the farm now fits. A removed member's
  profile address is moved to another active farm if one exists; otherwise the
  active-farm field is cleared. Removing a member with a pending ownership
  transfer is blocked until the owner cancels the transfer.
- **Ownership transfer:** owner-only, two-step, one pending transfer per farm.
  The owner chooses an active non-owner member in Settings, and the target
  receives a 7-day `/confirm-ownership` email link. The target must sign in as
  the target account; unauthenticated targets go through `/login` with a safe
  return path. Owner-side resend reuses the token and extends expiry; cancel
  revokes it. Confirmation atomically makes the target owner and the old owner
  farmAdmin, changes `farms/{farmId}.ownerUid`, moves the target's active farm,
  and writes an audit entry. The farm's plan, trial dates and billing
  arrangements carry over. If a Stripe customer exists, its email is updated to
  the new owner after the commit; a Stripe failure produces a warning state on
  the confirmation page instead of hiding the completed transfer.
- **Reactivity:** an already-open target browser gained the Settings nav and
  Team controls as soon as the role changed; after confirm the old owner's
  browser immediately lost owner-only controls, and after removal the old
  owner's open browser showed no farm and no team card. Team settings reload
  when the active role changes.

**Verification and deployment (1B):** backend **174 passed**, rules **52/52**,
Karma **146/146**, and `npm run verify` passed. Staging live rehearsal:
promoted the existing team E2E member from consultant to farm admin (open
target browser gained Settings without reload); owner initiated ownership
transfer to that member (`emailSent: true`); a fresh browser opened the
confirmation link, signed in through `/login?returnUrl=...`, returned to the
confirmation page and confirmed; the target's open browser gained owner-only
controls, the old owner's browser lost them immediately, and both roles agreed
with `farms/{farmId}.ownerUid`; the new owner removed the former owner through
the UI, leaving one member with no pending transfer and showing the removed
owner's browser the "No farm is available" state. The staging test farm is now
owned by the team E2E test account (credentials in the gitignored
`.backups/team-e2e-account.json`) and the former test owner was removed. The
Stripe billing-contact helper was covered with mocked Stripe tests; staging had
no billing account, so no live Stripe email update was performed. All new team
functions are ACTIVE in production; production ruleset is
`767a8405-4608-414c-bcbc-5285d69a903a`. Production received no live ownership
transfer or member removal during this verification.

**Shipped 31 December 2026 — team slice 1C (completes the team-management
scope):**

- **Owner-only Danger zone:** Settings shows a Delete farm card to the owner
  only. Deletion requires typing the current farm name exactly and acknowledging
  that access ends immediately. The callable also verifies the owner and name.
  The active owner's membership is revoked like everyone else's; a separate tab
  loses normal Settings/farm access immediately.
- **Billing and access:** the deletion request cancels every active Stripe
  subscription and expires open Checkout sessions before revoking access.
  Manual-billing farms are blocked and directed to support. All active
  memberships are marked revoked with a farm-deletion flag, pending invitations
  and ownership transfers are canceled, and the owner's and members' active-farm
  pointers are moved or cleared. Members receive a service email; the owner
  receives a restore link and is taken to the restore page immediately.
- **30-day restore window:** the farm data is retained with
  `deletionScheduledAt` and a one-purpose restore token. `/restore-farm` requires
  the owner account and token, only works before the deadline, and reactivates
  only the memberships that were active at deletion. Restored memberships are
  active again, the owner's active farm is restored, and the deletion fields are
  cleared. Canceled invitations, transfers and subscriptions are not restored.
  Any canceled paid plan must be reselected if write access is needed. While
  deletion is pending, client reads and renames of the farm document are denied.
- **Hard deletion:** the new `farm_deletion_job` runs every six hours in
  `europe-west1`. It atomically claims due farms, rechecks/cancels any remaining
  billing, removes farm memberships, invitations and ownership-transfer records,
  clears user farm references, then recursively deletes the farm document and
  all subcollections (feeds, recipes, billing, audit, team state, etc.). A
  restore cannot run once a farm has been claimed for purge. The separate
  24-month dormant deletion job is not built and is not conflated with this
  feature.

**Verification and deployment (1C):** backend **186 passed**, rules **53/53**,
Karma **154/154**, and `npm run verify` passed. Tests cover owner/name
validation, manual-billing blocking, Stripe cancellation/checkout expiry,
owner/member email content, revocation of all access, cancellation of pending
team actions, restore before/after the window, reactivation of only
active-at-deletion memberships, and the purge job's due-farm selection, atomic
claim and removal of farm data/memberships/invitations/transfer records/user
references. Staging live rehearsal deleted the test farm through the UI
(wrong-name button state, exact-name confirmation, `notificationsSent: 1`,
`notificationsFailed: 0`), verified a separate tab lost Settings access, then
restored the farm via the emailed-token route and confirmed the sidebar farm and
owner roster returned. Production functions are ACTIVE, the production ruleset
is `30065919-0692-49e6-b4f3-b9da87b93d31`, and both the `farm_deletion_job` and
`trial_email_job` Cloud Scheduler triggers are ENABLED. The public invalid-token
restore preview returns `FAILED_PRECONDITION`. Production received no live
deletion or restore. The 24-month dormant-deletion job remains open, and legal
review should reconcile the public retention wording (including backups and
Stripe billing/tax records) with the new owner-initiated deletion path.

**Phase 3 team status:** all six planned team-management capabilities are
implemented. The `phase3Members` flag remains unused. No team-management code
work is queued without a trigger; the remaining deletion-adjacent item is the
separate 24-month dormant-data job.

**Post-completion hardening (31 Dec 2026):** added an atomic **10 invitation
emails per farm per UTC day** cap covering new invites and resends, added a
support banner/link for accounts with no farm, and added an operator log marker
for every ownership-transfer billing-contact sync failure. The deletion flow
was re-checked and remains fail-closed: Stripe cancellation happens before the
Firestore access revocation and aborts on failure. Backend **188 passed**, rules
**53/53**, Karma **155/155**, and `npm run verify` passed; the affected functions
and hosting were deployed to both projects. A live Stripe cancellation
rehearsal has not been run (the live account has no active RationProfit
subscription); legal reconciliation and the separate 24-month dormant-deletion
job remain open.

**Feeder role correction (31 Dec 2026):** restored the original 20 December
feeder scope: Dashboard and Loading, with the ability to enter called/loaded
refusal quantities, save a draft and confirm a load. The intermediate
Dashboard-only role from commit `82d8753` was replaced in code, rules, tests
and documentation. Firestore grants a feeder only the reads needed by Loading
(including the read-only failure queue) plus feeding draft/confirm writes.
A feeder still has no Feeds, Recipes, Scenarios, Groups, Inventory, Accuracy,
IOFC, Targets, Settings, Team or billing actions; the pre-20 December Feeds
access was the undocumented SECURITY-001 gap and was not restored.

The identity follow-up locked each feeder login to its own uid-keyed feeder
record (`accountUid` = uid), auto-provisioned from the profile display name on
first Loading use. Feeder-role writes require that linked `feederId` and a draft
it created itself. Owner, farm admin and consultant retain the full feeder-name
list for loads recorded for people without logins.

The audit follow-up made `createdBy` the immutable original creator for every
role, added `lastModifiedBy` and a `confirmedBy` set once at confirmation, and
stopped operator takeovers from rewriting the creator. The inventory trigger
and retry path attribute posting to `confirmedBy`, falling back to `createdBy`
on legacy records. Loading now has **Delete draft** for owner/farm admin and
**Retire feeder** for unlinked operator-created names; the failure queue remains
visible read-only to feeders while recovery stays owner/farm admin only. The
Dashboard Loading shortcut and sidebar Loading entry are both intentional.
Unlinked operator-created names are not auto-merged with account-linked records
but can be retired from Loading.

User guides are Edition 1.6 / Edizione 1.6. Rules **54/54**, Karma **165/165**,
backend **190 passed**, and `npm run verify` passed. Rules, hosting and the
affected confirmation/retry functions are deployed to both projects. Staging
end-to-end confirmed the linked feeder name, an owner takeover that preserved
the feeder as `createdBy` and recorded the owner as confirmer, draft deletion
through the UI and retirement of an unlinked feeder name. The rules tests now
explicitly reject preset `confirmedBy`, wrong writers and wrong confirmers;
concurrent-session save/confirm failures show a specific reset message.
On 1 January 2027, Plans & pricing was removed for feeder accounts: the
sidebar shows only Dashboard, Loading and Logout, direct `/pricing` redirects
to Dashboard, the trial Upgrade link is hidden, and `get_billing_status`
denies feeders (backend **190 passed**). Hosting and that callable were
deployed to both projects. Live staging confirmed the feeder and owner views,
the signed-out public pricing page, and the callable boundary.
Details:
[SECURITY_RULES_AUDIT.md](SECURITY_RULES_AUDIT.md) and
[KNOWN_ISSUES.md](KNOWN_ISSUES.md).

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
4. **Week-one rehearsal:** the live purchase, portal, conversion webhook,
   cancellation and full refund are complete. For the first real cohort, check
   day-3/day-7 email and the trial expiry transition.
