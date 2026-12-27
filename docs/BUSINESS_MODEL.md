# Milk Farm — business model and user management

**Last reviewed:** 23 December 2026
**Decision recorded:** **Path B — self-service SaaS** is confirmed by the product owner on 23 December 2026. The commercial offer, pricing, trial design, target metrics and roadmap below are **proposals for confirmation** unless a section explicitly says "recorded decision".
**Implementation status:** the application still behaves as the Path A prototype described in sections 1–3. No Path B feature (trial state, billing, plans, invitations) has been coded yet.

---

## 1. The decision in one page

Milk Farm is now intended to be a **self-service, per-farm SaaS product** on a shared multi-tenant deployment.

The recorded decision is:

- **Standard tier:** self-service signup and a shared multi-tenant Firebase project.
- **Enterprise tier:** dedicated Firebase project/domain remains available as a manual premium option — the previous Path A handover model survives only there.
- **Billing:** per-farm subscription, with a free trial as the entry point.
- **Support:** bundled into the subscription tier; the Path A "care plan" retainer is no longer a separate product.
- **Users:** a farm owner signs up; additional members are invited by the farm owner/admin in-app.
- **Scale target:** 100+ farms without 100 Firebase projects.

This replaces the earlier recommendation of a quote-led services business. The public page [savvyworker.com/dairy.html](https://savvyworker.com/dairy.html) (reviewed 22 Dec 2026) still describes the old Path A offer (quote, dedicated Firebase, provisioned accounts) and is a **Phase 0 deliverable** to rewrite before trial launch.

---

## 1.1 The Path B bet

The central bet is that **Italian dairy farm owners will self-serve at enough volume to make a SaaS model work**. That is not established. Farmers are time-poor and often expect an adviser to handle software. If enough of them prefer a call, Path B becomes a lead-generation funnel for the Enterprise dedicated deployment, not a self-service business. The Phase 1 gate exists to test this: it is a market experiment, not only an implementation milestone. A gate based on 5–10 trials from one network would be statistically meaningless; see the traffic requirement in §5.

---

## 2. What is built today (the starting point)

### 2.1 The current commercial offer — Path A

The only end-to-end description of the offer is the public dairy page:

| Offer | What is delivered | Commercial shape |
|---|---|---|
| **Farm** | Feed library imported, targets set, manual formulation and optimisation, checks, Excel export, IT/EN, own Firebase project and domain. | Fixed quote after a call. Customer pays Firebase/hosting directly. |
| **Farm + care plan** | The Farm plus new analyses, target updates, small changes, bug fixes, two-business-day response. | Monthly after handover; month-to-month after an initial term. |
| Native store listing | App Store / Google Play submission. | Add-on, quoted per store submission. |

The customer owns the project, domain and data; supplier access is scoped and removed at handover. **No prices, payments, plans or billing code exist in the repository.**

### 2.2 The access model (implemented)

The authoritative permissions document is [ROLE_PERMISSIONS.md](ROLE_PERMISSIONS.md) (approved 20 Dec 2026).

| Object | Meaning |
|---|---|
| Firebase Auth user | A signed-in person. Email/password or Google. |
| `users/{uid}` | The person's profile. |
| `farms/{farmId}` | One farm; includes the farm name and `ownerUid`. |
| `farmMembers/{farmId}_{uid}` | The user↔farm link with `role` and `status`; the authorization source. |
| Active farm | The farm currently selected by the client. |

| Role | Practical meaning |
|---|---|
| **Owner** | Full operational access. Billing, member management, ownership transfer and farm deletion are owner-level but have no UI in this build. |
| **Farm admin** | Same operational permissions as owner across the tested pages. |
| **Consultant** | Edits nearly everything: feeds, recipes, builder, scenarios, groups, inventory, loading, IOFC. Cannot edit target overrides, post skipped loads, retry failures or save the default milk price. Can belong to several farms. |
| **Feeder-role account** | Restricted Dashboard summary only; no operational access. |
| **Feeder name** | **Not a login.** A name recorded on a load by an operator. |

Membership is the security boundary; every farm-scoped read/write in [firestore.rules](../firestore.rules) resolves the caller's membership for that farm. A complete page-by-page matrix is in [ROLE_PERMISSIONS.md](ROLE_PERMISSIONS.md).

### 2.3 How users get access today

**Self-service owner signup already exists.** `/register` and first Google login create a Firebase user, a new farm, an `owner` membership and a user profile — see [auth.service.ts](../src/app/core/services/auth.service.ts). Any reachable visitor can create a farm. There is no plan, trial, invite or payment.

**Everything else is manual.** The data model has `farmMembers.status: invited | active | revoked` and `invitedBy`, but there is no invitation code or member-management UI. Firestore rules permit only a user's own `owner` membership to be created; membership `update`/`delete` are denied to clients. Adding an admin/consultant/feeder-role member is currently an operator/Admin SDK task.

**Multi-farm** is supported client-side: a user can hold memberships in several farms and switch active farm. See [farm-context.service.ts](../src/app/core/services/farm-context.service.ts).

### 2.4 What is missing for Path B

- No plan/trial/subscription field on a farm, no entitlement checks, no paywall.
- No payment provider, checkout, customer portal, invoicing, dunning or tax handling.
- No invitation or member management UI.
- No farm-deletion or ownership-transfer flow.
- No self-service onboarding wizard or sample-data seeding.
- New signups still use a per-customer Firebase project by default; there is no shared multi-tenant deploy.
- No product analytics for signup → first value → trial → paid.

---

## 3. Path B target model (proposed)

### 3.1 Users and provisioning

- **Owner:** signs up through the trial; becomes the farm owner.
- **Admin / consultant / feeder-role account:** invited by an owner/admin with an email + role.
- **Invitation flow:** create invitation doc with `{farmId, email, role, invitedBy, expiresAt, status: 'pending'}` → email link → invitee signs in or registers → membership becomes active → member appears in the farm's member list.
- **Consultants** are invited separately by each farm; multi-farm access remains.
- **Ownership transfer:** owner initiates to another member, with email confirmation.
- **Farm deletion:** owner-initiated, typed-name confirmation, soft-delete window with restore, then hard delete.
- No supplier/Admin-SDK provisioning except exceptions (billing dispute, compromised account).

### 3.2 Plan and trial state (proposed fields)

```ts
farm.plan = 'trial' | 'starter' | 'professional' | 'enterprise'
farm.trialStartedAt
farm.trialEndsAt
farm.trialFeatures = ['starter' … or the trial feature set]
farm.stripeCustomerId
farm.stripeSubscriptionId
```

The existing farm document may not have a `plan`. Existing farms should be mapped to an explicit tier during migration rather than silently losing access.

### 3.3 Pricing — proposal, not yet approved

Per farm, per month. Annual = ten monthly payments.

| Tier | Monthly | Annual (10×) | Proposed limits | Included |
|---|---:|---:|---|---|
| **Starter** | €39 | €390 | ≤100 cows, 1 farm, 3 users | Feeds, recipes, formulation, targets, core reports |
| **Professional** | €89 | €890 | ≤500 cows, 3 farms, 10 users | Everything in Starter + scenarios, accuracy, IOFC, advanced targets, exports, priority support |
| **Enterprise** | €199 | €1,990 | Unlimited | Everything + dedicated Firebase project, multi-farm views, priority support, custom onboarding |

These amounts and limits are the product owner's proposal. They have not been validated with customers or recorded as final. Growth should be handled by soft limits with a warning/grace period and then an upgrade; avoid per-cow enforcement.

Open pricing questions raised in review — resolve in Phase 0:

- **IOFC is currently grouped with Professional.** IOFC is the headline value number for a farmer. Recommendation: include IOFC in **Starter** and keep scenarios/accuracy for Professional. Do not treat the current table as final.
- **Consultants do not fit the farm-count limits:** Professional allows 3 farms, Enterprise is unlimited; a consultant with 5–10 farms falls between. Options: add a Consultant tier, let Professional have unlimited farms and differentiate by seats/support, or price multi-farm per farm. Undecided.
- **Cow-count cliffs** at 100/500 create a jump. Consider removing cow limits and differentiating by features/seats, or base + per-cow overage. Soft limits only reduce the abruptness.

**Support is bundled:**

- Starter: email, five-business-day response, help centre.
- Professional: email, one-business-day response, help centre/in-app guides.
- Enterprise: email + phone, four-hour response, dedicated contact.

The old care plan becomes a support tier, not a separate retainer.

**Support SLA caveat:** these response times assume business-hours coverage by one owner-operator. Four-hour Enterprise response and one-day Professional response may not be sustainable at weekends/holidays or as volume grows. Treat the tier times as aspirational service levels, not guaranteed contracts, and revisit before publishing them.

### 3.4 Trial — proposal

- **14 days**, with Professional-level features so the user sees the ceiling.
- Seed **8–10 example feeds, one example recipe, one group and a sample target set**; mark them `sample: true`. First login must show a working farm, not an empty state.
- Show a visible "14 days remaining" banner.
- On expiry: **do not delete data**. Gate paid features and show upgrade CTA; allow a 30-day read-only grace period; after 90 days dormant but still preserved.
- Require email verification before a paid upgrade.
- Rate-limit signups by IP/email domain as an abuse guard.
- Trial communication days 1, 3, 7, 13, 14 and 21; measure signup → first formulation → first target set → conversion.
- `/register` remains public and becomes **Start free trial**. The old recommendation to close it is withdrawn because trial plan state, sample data and feature gates replace the need for a closed door.

Additional Phase 0/1 points:

- **Minimal onboarding must ship in Phase 1**, even though the full wizard is Phase 5: sample data plus a dismissible three-step checklist (import feeds → set targets → calculate first recipe). Without it, trial churn may measure onboarding failure rather than market fit.
- **Trial extensions:** no self-serve extension by default; an exception is manual and logged. Whether to offer a one-off extension is still a decision.

**Proposed retention ladder** (needs confirmation; do not treat as implemented):

| Day | State | User can do |
|---|---|---|
| 0–14 | Trial | Full trial features |
| 14–44 | Read-only grace | View existing data, no new content; upgrade CTA |
| 44–90 | Dormant | Log in and see preserved data; upgrade CTA prominent |
| 90–180 | Abandoned | Email at day 90; data still preserved |
| 180–365 | Deep archive | Email at day 180; data preserved |
| 365+ | Deletion warning | “Data will be deleted in 30 days” email; delete unless user logs in |

The exact dates and whether deletion is automatic are a product/legal decision. What is already stated is **no deletion at trial expiry and no forced deletion at day 90**.

**Trial email content is a Phase 0/early Phase 1 deliverable**, not only a schedule. The six emails (days 1, 3, 7, 13, 14 and 21) each need subject, body, CTA and transactional/marketing classification. Some CTA candidates: complete first feed import, calculate first own-data recipe, reply with questions, upgrade. No copy or owner exists yet.
- **Public page rewrite is a Phase 0 deliverable**: the current dairy page describes Path A (fixed quote, dedicated Firebase, accounts provisioned per farm) and would confuse trial visitors. New page needs the three tiers, “Start free trial” CTA and “Contact sales” for Enterprise; owner is still unassigned.
- **Privacy/terms are external legal work, not just implementation.** Budget roughly **€1,500–€5,000** and **2–4 weeks** of lawyer lead time for privacy policy, full terms of service, DPA template and retention policy. Start in Phase 0 so it is ready before Phase 1 ships. Analytics consent is technical implementation of that policy.
- **Legal is a prerequisite for trial launch.** Minimum before public trial signup: privacy policy, trial terms of service and a deletion-request mechanism. If the lawyer is not ready by week 6, options are: delay launch; run an invitation-only trial while public terms are drafted; or launch a clearly flagged beta with provisional terms. **This is a Phase 0 decision; do not launch public trial signup without required privacy/terms.**
- **Trial extension exception process:** not yet defined. At minimum, only an operator/Admin role can grant an extension; record who, when, how many days and why. Whether extensions are allowed at all remains open.

### 3.5 Target metrics — proposals to confirm

| Metric | Year 1 | Year 2 | Note |
|---|---:|---:|---|
| Paying farms | 15 | 60 | planning target |
| Trial → paid conversion | 20–25% | 30% | validate in Phase 1 before billing build |
| Average subscription/farm/month | €80 | €110 | blended ARPU |
| Annual churn | 25% | 15% | Year 1 likely worse; measure reality |
| MRR at end | €1,200 | €6,600 | 15×80; 60×110 |
| Support hours/paying farm/month — steady state | 0.5h | 0.3h | support must get cheaper per customer |
| Setup fee | €0 | €0 | self-serve; Enterprise may be quoted |
| Onboarding to first value | <30 min | <15 min | **first value = user calculates a recipe using feeds they imported or created (not sample data)** |
| CAC | €50 | €30 | referral-led assumption |
| Trial length | 14 days | 14 days | |

**Support cost warning:** the first 3 months of a paying customer will realistically need up to **2 hours/month** of onboarding help. At a €50/hour internal cost that is €100/month against €80 ARPU — negative contribution for those months. Plan either a higher first-three-month price, a lower-touch setup, or accept the acquisition cost; 0.5h/month is a steady-state target, not a Year 1 average.

**LTV warning:** `ARPU × 12 / annual churn` at €80/month and 25% churn gives **€3,840 gross-revenue LTV** (less gross margin), not €500. Reconcile the LTV target before using it in decisions. For a true SaaS measure, use gross-margin LTV and net revenue retention. Typical vertical SaaS has 30–50% annual churn in Year 1; the 25% → 15% targets are ambitious and assume retention work is done, not automatic.

**First-value definition:** the metric is **“calculated at least one recipe using the user’s own feeds”** — feeds they imported or created, not the seeded sample ingredients. A sample-data calculation is a tutorial step and is tracked separately. Track (a) time from signup to first own-data calculation and (b) the share of trials that ever calculate an own-data recipe. A signup with only sample data is not first value.

The most important metric is **subscription retention** — the share of paying farms that are still paying after 12–24 months. If farms churn in six months, the price or the value is wrong.

### 3.6 Existing customers — an unresolved input

The repository does not record how many paying customers exist today, nor how many sit on dedicated Firebase projects. The roadmap assumes new customers use shared multi-tenant and existing dedicated customers stay on Enterprise until they choose to migrate. **This is a Phase 0 blocker:** confirm the count. With <5 dedicated customers, migration can be one-off scripts; with >5–10 it is a project with data export, auth migration, domain switch and decommission steps. If the count is unknown, no Phase 4 estimate is credible.

**Enterprise visibility:** the public pricing page should include a “Contact sales” path for Enterprise; otherwise the dedicated offer exists only for people already in Nicola’s network.

**Existing customer terms — proposal:** existing paying/dedicated customers keep their current Path A terms indefinitely unless they choose to move. Path B pricing applies to new signups. Alternative options are grandfathering into Professional at current pricing or migrating at a fixed transition date; recommendation is to leave existing customers unchanged.

---

## 4. Architecture and feature work required for Path B

| Workstream | What is required | Indicative effort |
|---|---|---:|
| Trial state + gating | Add plan/trial fields; enforce in UI, Cloud Functions **and** Firestore rules; trial banner; no data deletion | Phase 1 |
| Sample data | Seeded feeds, recipe, group, targets on signup, clearly marked as examples | Phase 1 |
| Analytics | Signup → first action → first formulation → trial → paid funnel; active days | Phase 1 |
| Billing | Stripe products/prices, Checkout, Customer Portal, webhooks → plan state; dunning/tax handled by Stripe | 2–3 weeks |
| Member management | Members list, invite, change role, revoke, pending invitations | 1–2 weeks |
| Invitations | Invitation docs, email link, accept page, expiry/resend | with member management |
| Shared deploy | All new farms in one Firebase project; existing dedicated farms stay Enterprise or migrate | Phase 4 |
| Onboarding | Phase 1: sample data + dismissible checklist (feeds → targets → first recipe). Phase 5: full guided wizard → group → IOFC | Phase 1 / Phase 5 |
| Data protection | Phase 1: privacy policy, terms, trial retention/deletion, analytics consent; continuous export/deletion audit and supplier access scope | Phase 1 + continuous |

**Plan enforcement must be server-side as well as UI** — hiding a feature in Angular is not a paywall. Firestore rules and callable functions must check tier entitlements. Billing state should be driven only by verified Stripe webhooks.

---

## 5. Phased roadmap — proposal

| Phase | Timeline | Deliverable | Exit criterion |
|---|---|---|---|
| **0 — Decision** | now | Confirm pricing, trial, metrics, trial feature set, existing-customer count | These proposals accepted or changed |
| **1 — Trial infrastructure** | weeks 2–6 | Plan/trial state, sample data, **minimal onboarding checklist**, banner, expiry gating, own-data first-calculation analytics; `/register` becomes trial signup; required privacy/terms ready | **Trial infrastructure live and measured** — signups flowing, first calculations tracked, trial state machine working. Trial launches end of week 6. |
| **1.5 — Trial polish** | weeks 6–12 | Six-email sequence, remaining legal integration, public pricing page, extra analytics | Lands while trial measurement continues; does not block Phase 2 after gate |
| **GATE** | measured at day **45–60** | **≥50 trial signups** in the cohort; trial→paid measured for 14-day trial + expiry | See gate outcome matrix below |
| **2 — Billing** | after gate result; target weeks 12–16 | Stripe Checkout/Portal/webhooks, upgrade/downgrade, dunning, entitlement enforcement | A stranger can sign up, trial, pay and become paying without an operator |
| **3 — Member management** | weeks 16–20 | Invitations, members list, roles, ownership transfer, farm deletion | A farm can self-manage its team |
| **4 — Shared multi-tenant** | weeks 20–26 | New signups on shared deployment; migration path for dedicated customers | No new per-customer Firebase project |
| **5 — Onboarding + acquisition** | weeks 26–36 | Onboarding wizard, public pricing page, help centre, case studies, optional paid acquisition | Growth does not depend on founder-led calls |

**Gate outcome matrix** (prespecified; adjust thresholds in Phase 0):

| Gate outcome | Interpretation | Action |
|---|---|---|
| ≥10% trial→paid | Trial motion works | Proceed to Phase 2 |
| 5–10% | Marginal | Diagnose trial length, onboarding friction and pricing; iterate trial before billing |
| 3–5% with high trial quality (users completing own-data onboarding) | Value is real, trial friction high | Fix onboarding; retest |
| 3–5% with low trial quality (users bounce at signup) | Market may not self-serve | Reassess — Path B as lead-gen for Enterprise / Path A |
| Fewer than 50 signups | Insufficient data | Extend Phase 1 or invest in traffic before reading conversion |

**Minimum viable Phase 1 (what must ship before the trial test):** trial state + banner + expiry gate, sample data, own-data first-calculation analytics, minimal onboarding checklist. **Phase 1.5 can follow without blocking trial launch:** six-email sequence, full legal pages if lawyer timeline slips (do not launch without required privacy/terms), public page rewrite, extra analytics. A 12-deliverable, four-week Phase 1 is optimistic for one developer; split it explicitly.

**Timeline note:** Phase 1 build ends and the trial launches at **week 6**. The 14-day trial plus a 45–60-day measurement window puts the gate at **weeks 13–15**. Phase 2 begins only after that gate result. Calendar estimate: **Phases 0–3 to first paid customers ~5–6 months; full Path B including shared architecture and acquisition ~9–12 months.** Re-validate after Phase 0. Phase 1.5 work (below) lands in the weeks 6–12 gap without blocking the trial.

**Referral program (not yet planned):** Phase 5 candidate — “refer a farm, get one month free” and `farm.referredBy` attribution. Optional, but the CAC assumption is referral-led. Attribution/reward rules (who awards credit, whether it triggers on signup or conversion, shared referral links) need a separate design before implementation.

**Phase 1 traffic requirement.** The gate needs at least **50 trial signups** in the measurement cohort. Rough Phase 0 estimate (to validate): Nicola's network 5–15, Google Ads 30–80 with €300–800 spend, organic search 0 in month one, referrals unreliable before there are customers. If traffic cannot reach 50, extend Phase 1 or invest in lead generation before interpreting conversion. Do not pass a gate on 5–10 friend-network signups.

**Measurement window.** With a 14-day trial, a 30-day window does not allow the trial cohort to expire and convert. Run Phase 1 for 45–60 days and evaluate the cohort at **day 45–60** (14 days signup + 14-day trial + post-expiry conversion window). State the evaluation date in advance.

---

## 6. Current reality vs Path B direction

| Item | Current reality | Path B direction |
|---|---|---|
| Public signup | Any visitor can create an owner farm at `/register`. | Keep open — becomes **trial signup**. Create farm in `trial` state with sample data and visible countdown. |
| Extra users/roles | Admin SDK/operator provisioning only. | Build invitation flow + member list UI (Phase 3). |
| Billing / plan | No billing, plan, entitlement or paywall. | Stripe integration (Phase 2); plan state on farm. |
| Support | Path A care plan retainer. | Bundled support tiers; no separate retainer. |
| Per-customer Firebase | Each farm has its own project in the Path A model. | New signups on shared multi-tenant (Phase 4); dedicated Firebase becomes Enterprise. |
| Member management | No UI; roles seeded by operator. | Self-service member list and invitations. |
| Ownership / farm deletion | No UI. | Build in Phase 3. |
| Onboarding | Empty new farm on first login. | Sample data + Phase 1 checklist; full wizard later. |
| App moat | Generic app and optimiser can be copied. | Compete on relationship, data, encoded knowledge; SaaS scale is added distribution, not a technical moat. |

---

## 7. Phase 0 — decisions before any code

**Phase 0 owner and timeline:** assign one accountable person (product owner) to resolve these in a two-week session with a target date. Where a decision cannot be made, record it as deferred and proceed with the recommended default. The aim is to confirm the recommendations, not redesign the plan.

These are blocking decisions, not implementation details:

1. **Pricing and IOFC placement** — confirm tiers/limits and whether IOFC belongs in Starter (recommendation) or Professional.
2. **Trial feature set** — propose Professional-level features during the 14-day trial.
3. **First-value definition** — confirm “calculated at least one recipe” and the two metrics in §3.5.
4. **Existing paying/dedicated customers** — hard count and decision to migrate in Phase 4 or keep as Enterprise indefinitely. The migration mechanics (data export, auth migration, domain switch, decommission) depend on that number.
5. **Phase 1 traffic plan** — where 50+ trial signups come from; budget, channels and responsible owner. Without this the gate is statistically meaningless.
6. **Minimal onboarding in Phase 1** — confirm the checklist ships with trial infrastructure rather than waiting for the Phase 5 wizard.
7. **Trial measurement window** — confirm day 45–60 evaluation and the ≥50-signup requirement.
8. **Public pricing page rewrite** — new page with three tiers, “Start free trial”, “Contact sales” for Enterprise; assign an owner and deadline before trial launch.
9. **Trial retention ladder and email copy** — confirm the proposed day 14/44/90/180/365 states, the deletion policy, and draft the six trial emails.
10. **Minimal Phase 1 scope** — confirm what ships before the gate versus Phase 1.5.

Can be decided during Phase 1 rather than blocking: email provider for invitations/trial emails, Enterprise contact-sales path (a pricing page link is enough), exact GDPR/retention wording.

Nothing in this document overrides the recorded Path B decision or the approved role matrix.
---

## 8. Sources

| Topic | Where it lives |
|---|---|
| Approved roles, page permissions and feeder-as-name definition | [docs/ROLE_PERMISSIONS.md](ROLE_PERMISSIONS.md) |
| Registration, first Google login, owner membership creation | [src/app/core/services/auth.service.ts](../src/app/core/services/auth.service.ts) |
| Active farm, membership loading, farm switching | [src/app/core/services/farm-context.service.ts](../src/app/core/services/farm-context.service.ts) |
| Membership and tenant rules | [firestore.rules](../firestore.rules) — search `match /farmMembers`, `match /farms` |
| User/farm models | [src/app/core/models/user.model.ts](../src/app/core/models/user.model.ts), [src/app/core/models/group.model.ts](../src/app/core/models/group.model.ts) |
| Login/register/reset routes | [src/app/app.routes.ts](../src/app/app.routes.ts) |
| Current public commercial offer (Path A) | [savvyworker.com/dairy.html](https://savvyworker.com/dairy.html) |

There is no billing/plan/invitation code in the repository and no recorded customer-count data. When those exist, link them here and update the status line.

---

## 9. Recorded decisions after plan review (27 December 2026)

These decisions are now locked for implementation:

- **Billing:** each farm has its own subscription; the farm owner pays. A consultant is an invited member and counts as one seat. No consultant-paid tier or multi-farm bundle.
- **Trial abuse:** one trial per user and a 90-day cooldown per hashed normalised email, plus per-IP throttling on `start_trial`. Residual new-identity abuse is accepted and manually reviewed weekly during the gate window. An operator-only audit script can clear either the email cooldown or `trialUsedAt` for a legitimate case.
- **Trial extension:** no self-serve extension; operator may grant one 7-day extension per farm, audited.
- **Cancellation:** subscription cancellation enters the same 30-day read-only grace → dormant preservation path as trial expiry, with cancellation-specific messaging and winback emails at +7/+30/+90 days.
- **Retention:** data is preserved indefinitely; deletion only on a verified request or owner-initiated farm deletion. The earlier day-365 “data will be deleted” row is superseded; day 365 is a “your data is preserved” re-engagement email.
- **Trial/cancel email schedule:** days 1, 3, 7, 13, 14, 21, 44, 90, 180 and 365 for trials; cancellation +7/+30/+90. Day 365 is not a deletion warning.
- **Onboarding:** Phase 1 checklist remains the fallback; the full wizard is not gate-blocked and replaces the checklist when ready. Only acquisition is gate-held.
- **Stripe:** test mode on staging/internal only; production checkout disabled until signed catalog + live price IDs. Never show real trial users a test-mode checkout.
- **External dairy page:** rewrite or redirect to `/pricing` is a hard prerequisite for public trial launch; otherwise launch invitation-only.
- **Referral program:** deferred entirely — no attribution field or half-feature in this build.
- **Enterprise:** operator sets `plan:'enterprise'`, `planStatus:'active'`, `billing.manualBilling:true`, contract dates and grants after signed contract; no Stripe checkout UI.
- **Phase 4:** shared-tenant audit and hardening is not gate-held; only external-deployment migration is gated.
- **Timeline:** Phase 0 weeks 0–2, Phase 1 weeks 2–6. Legal engagement starts Phase 0 and is on the critical path; if late, slip public launch or go invitation-only.
- **Existing farms:** 4 current farms were migrated to `legacy` on 27 Dec 2026; see [phase0/README.md](phase0/README.md).
