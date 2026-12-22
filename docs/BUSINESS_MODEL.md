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

This replaces the earlier recommendation of a quote-led services business. The public page [savvyworker.com/dairy.html](https://savvyworker.com/dairy.html) (reviewed 22 Dec 2026) still describes the old Path A offer and must be rewritten before Path B is launched.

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

**Support is bundled:**

- Starter: email, five-business-day response, help centre.
- Professional: email, one-business-day response, help centre/in-app guides.
- Enterprise: email + phone, four-hour response, dedicated contact.

The old care plan becomes a support tier, not a separate retainer.

### 3.4 Trial — proposal

- **14 days**, with Professional-level features so the user sees the ceiling.
- Seed **8–10 example feeds, one example recipe, one group and a sample target set**; mark them `sample: true`. First login must show a working farm, not an empty state.
- Show a visible "14 days remaining" banner.
- On expiry: **do not delete data**. Gate paid features and show upgrade CTA; allow a 30-day read-only grace period; after 90 days dormant but still preserved.
- Require email verification before a paid upgrade.
- Rate-limit signups by IP/email domain as an abuse guard.
- Trial communication days 1, 3, 7, 13, 14 and 21; measure signup → first formulation → first target set → conversion.
- `/register` remains public and becomes **Start free trial**. The old recommendation to close it is withdrawn because trial plan state, sample data and feature gates replace the need for a closed door.

### 3.5 Target metrics — proposals to confirm

| Metric | Year 1 | Year 2 | Note |
|---|---:|---:|---|
| Paying farms | 15 | 60 | planning target |
| Trial → paid conversion | 20–25% | 30% | validate in Phase 1 before billing build |
| Average subscription/farm/month | €80 | €110 | blended ARPU |
| Annual churn | 25% | 15% | Year 1 likely worse; measure reality |
| MRR at end | €1,200 | €6,600 | 15×80; 60×110 |
| Support hours/paying farm/month | 0.5h | 0.3h | support must get cheaper per customer |
| Setup fee | €0 | €0 | self-serve; Enterprise may be quoted |
| Onboarding to first value | <30 min | <15 min | sample data + guided setup |
| CAC | €50 | €30 | referral-led assumption |
| Trial length | 14 days | 14 days | |

**LTV warning:** `ARPU × 12 / annual churn` at €80/month and 25% churn gives **€3,840 gross-revenue LTV** (less gross margin), not €500. Reconcile the LTV target before using it in decisions. For a true SaaS measure, use gross-margin LTV and net revenue retention.

The most important metric is **subscription retention** — the share of paying farms that are still paying after 12–24 months. If farms churn in six months, the price or the value is wrong.

### 3.6 Existing customers — an unresolved input

The repository does not record how many paying customers exist today, nor how many sit on dedicated Firebase projects. The roadmap below assumes new customers use shared multi-tenant and existing dedicated customers stay on Enterprise until they choose to migrate. Confirm the actual number before Phase 4.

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
| Onboarding | Guided wizard: feeds → targets → first recipe → group → IOFC | Phase 5 |
| Data protection | Export, deletion audit, GDPR processes; supplier access scope after handover | continuous |

**Plan enforcement must be server-side as well as UI** — hiding a feature in Angular is not a paywall. Firestore rules and callable functions must check tier entitlements. Billing state should be driven only by verified Stripe webhooks.

---

## 5. Phased roadmap — proposal

| Phase | Timeline | Deliverable | Exit criterion |
|---|---|---|---|
| **0 — Decision** | now | Confirm pricing, trial, metrics, trial feature set, existing-customer count | These proposals accepted or changed |
| **1 — Trial infrastructure** | weeks 2–6 | Plan/trial state, sample data, banner, expiry gating, analytics, email sequence; `/register` becomes trial signup | Can measure trial → paid conversion before billing exists |
| **GATE** | after 30 days of trials | 50–100 trial signups or equivalent | If >10% trial-to-paid, proceed; if <5%, reassess trial/value |
| **2 — Billing** | weeks 6–10 | Stripe Checkout/Portal/webhooks, upgrade/downgrade, dunning, entitlement enforcement | A stranger can sign up, trial, pay and become paying without an operator |
| **3 — Member management** | weeks 10–14 | Invitations, members list, roles, ownership transfer, farm deletion | A farm can self-manage its team |
| **4 — Shared multi-tenant** | weeks 14–20 | New signups on shared deployment; migration path for dedicated customers | No new per-customer Firebase project |
| **5 — Onboarding + acquisition** | weeks 20–30 | Onboarding wizard, public pricing page, help centre, case studies, optional paid acquisition | Growth does not depend on founder-led calls |

Path B is an estimated **4–6 months of product work**. It should be gated: do not build Stripe before Phase 1 data shows the trial motion works.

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
| Onboarding | Empty new farm on first login. | Sample data + guided wizard. |
| App moat | Generic app and optimiser can be copied. | Compete on relationship, data, encoded knowledge; SaaS scale is added distribution, not a technical moat. |

---

## 7. Decisions still needed

1. Confirm the **pricing tiers and limits** in §3.3 (or change them).
2. Confirm the **14-day trial, sample data and expiry behaviour** in §3.4.
3. Confirm the **target metrics** in §3.5 and correct the LTV figure.
4. Confirm the **trial feature set** (the proposal is Professional-level during trial).
5. Confirm **how many paying/dedicated customers exist today** and whether they migrate in Phase 4 or remain Enterprise.
6. Choose the email provider for invitations and trial sequences (Stripe email for billing is separate).
7. Confirm the privacy/GDPR handling for trial signups and data retention.

Until these are answered, code work beyond Phase 1 trial infrastructure is speculative.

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
