# Milk Farm — business model and user management

**Last reviewed:** 23 December 2026
**Status:** descriptive analysis plus recommendations. Commercial direction is **not yet decided**; the only recorded product decisions are in ROLE_PERMISSIONS.md.
**Scope:** how the product is sold, how accounts and farms are organised, and which parts of that model actually exist in the code today.

This document separates three things that are easy to confuse:

1. **the commercial offer** — what Milk Farm sells;
2. **the access model** — who can do what inside a farm;
3. **the current build** — what the application and Firestore rules implement.

---

## 1. The commercial offer

The only end-to-end description of the offer is the public sales page:
[savvyworker.com/dairy.html](https://savvyworker.com/dairy.html) (reviewed 22 Dec 2026).

The page presents a services-led, own-cloud product: the customer gets the application on their own Firebase project and domain, with their data loaded. Two offers are shown:

| Offer | What the customer gets | Commercial shape |
|---|---|---|
| **Farm** | Feed library imported, target ranges set, manual formulation and minimum-cost optimisation, pass/fail checks, Excel export in the existing layout, Italian + English interface, own Firebase project and domain, built/loaded/handed over. | **Fixed quote after a call.** Hosting and Firebase costs are paid by the customer directly. |
| **Farm + care plan** | Everything in Farm plus ongoing: new feed analyses added, target ranges updated, small interface/export changes, bug fixes, two-business-day response. | **Monthly after handover**, month to month after an initial term. Larger changes are quoted separately. |

Also stated on the page:

- Native App Store / Google Play listing is an **add-on**, quoted per store submission; the web app already installs from the browser.
- The customer **owns the Firebase project, domain and data**; the supplier gets scoped access to build/support and removes it at handover or on request.
- There is **no public price list** and no mention of a free plan or trial.

The page says accounts are **provisioned per farm**. That means the customer is a farm, not a user seat: there is no per-user, per-cow or per-month software licence described.

> **What this means commercially:** revenue is a one-off implementation/setup quote plus an optional recurring care/support retainer — not self-service SaaS subscriptions. Invoicing and collection happen outside the app.

---

## 2. The access model

The authoritative permissions document is
[ROLE_PERMISSIONS.md](ROLE_PERMISSIONS.md) (approved 20 December 2026). It describes intended access, not just the current implementation.

### Objects in the system

| Object | Meaning |
|---|---|
| Firebase Auth user | A signed-in person. Email/password or Google sign-in. |
| `users/{uid}` | The person's profile: name, email, language, and a legacy `farmId` fallback. |
| `farms/{farmId}` | One customer farm. Holds the farm name and `ownerUid`. |
| `farmMembers/{farmId}_{uid}` | The link between a user and a farm, with `role` and `status`. This is the authorization source for farm rules. |
| Active farm | The farm currently selected in the client. All operational pages are scoped to it. |

A user may hold several memberships. Consultants are the main expected multi-farm case. The client loads a user's active memberships, lets the user switch between them, and derives the active role from the selected membership. See [farm-context.service.ts](../src/app/core/services/farm-context.service.ts).

### Roles

| Role | In the product |
|---|---|
| **Owner** | Full access to the operational pages. The farm document names this user. Billing, member management, ownership transfer and farm deletion are described as owner-level responsibilities, but are outside the 11-page surface and have no UI in this build. |
| **Farm admin** | Same operational permissions as owner for the pages. |
| **Consultant** | Editing access across feeds, recipes, formulation, scenarios, groups, inventory, loading and IOFC. Cannot edit target overrides, post skipped inventory loads, retry failures or save the default milk price. Invited to multiple farms by design. |
| **Feeder-role account** | Restricted Dashboard summary only. It has no operational-page access. |
| **Feeder name** | **Not a user login.** A feeder is a name recorded on a load by an owner, farm admin or consultant. |

The complete page-by-page matrix — including the few actions consultants cannot perform — is in [ROLE_PERMISSIONS.md](ROLE_PERMISSIONS.md). Do not duplicate or invent a second matrix here.

### How a user gets access today

There are two distinct paths:

**A. Self-service owner signup — exists in the app**

`/register` and the first Google sign-in create, in sequence:

1. a Firebase Auth user;
2. a new farm with a random id;
3. an `owner` membership for that user;
4. a `users/{uid}` profile.

The code is in [auth.service.ts](../src/app/core/services/auth.service.ts), under `register()` and `loginWithGoogle()`. The registration order (farm before owner membership) is covered by rules tests.

This means **any reachable visitor can create a new farm and become its owner**. The current build does not ask for a payment, plan, invite or approval.

**B. Provisioning a customer farm or an additional member — manual**

There is no in-app invitation flow. The data model has `farmMembers.status: 'invited' | 'active' | 'revoked'` and `invitedBy`, but no code writes or accepts an invitation. Firestore rules allow a user to create only **their own `owner` membership**; `update` and `delete` of membership documents are denied to clients. Creating a farm admin, consultant or feeder-role membership is therefore an operator/Admin SDK task at present.

This is the practical meaning of the sales page's "accounts are provisioned per farm": the customer's team memberships are set up by the supplier, not by an in-app team administrator.

### What the app does enforce

- Every farm-scoped read/write in [firestore.rules](../firestore.rules) resolves the caller's membership for the relevant farm.
- A feed, recipe, group, inventory record, target override, feeding or report belongs to one `farmId`; cross-farm access is denied.
- The UI hides or redirects based on the active role.
- In the tested build, a feeder-role account can read its own `farmMembers` document and sees a restricted Dashboard; operational collections are denied at the rules level.
- Membership is the security boundary: `farmMembers` is consulted rather than trusting a client-supplied farm id.

### What is not built yet

- **No member-management UI**: no list of a farm's members, no add/invite, accept/reject, change role, revoke or remove.
- **No ownership transfer or farm-deletion UI.**
- **No billing settings or plan view.**
- **No invitation email / link / token flow**, despite the `invited` status field.
- **No self-service "join a farm" flow.** A second account cannot request access from inside the app.
- **No paid-plan gate** on registration or features.

---

## 3. How the money works in the repository

**There is no payment or billing implementation in the project.** A search for Stripe/Paddle/checkout/subscription/plan/entitlement in the application and functions returns nothing relevant. There are no plan fields on a farm or user and no paywall.

The commercial model is therefore currently:

- **Sales:** a call, a scoped quote and a handover agreement.
- **Delivery:** a configured application on the customer's own Firebase project and domain.
- **Recurring revenue:** optional monthly care-plan work, invoiced outside the app.
- **Upsells:** larger changes quoted separately; native app-store submissions quoted separately.
- **Infrastructure:** the customer pays Google/Firebase directly.

That is a **productised services business**: you are paid for configuration, customisation, hosting handover, support and ongoing improvements. The software is the vehicle, not a metered subscription.

---

## 4. The gaps between the story and the build

| Question | Current reality | Risk / decision |
|---|---|---|
| Who can sign up? | Anyone reaching `/register` can create a farm and become owner. | If sales are quote-led, either turn off open signup, make it an invited/demo path, or explicitly treat it as a free trial. |
| How do extra users join? | Operator creates memberships with Admin SDK. No invite flow. | A farm cannot safely self-serve its team; handbook currently describes a provisioning process rather than an in-app feature. |
| Can a customer manage roles? | No. `farmMembers` update/delete are denied from the client. | Owner/admin need an admin surface, or this must remain a supplier-managed service. |
| Is there a paid plan? | No plan, tax, payment, invoice or entitlement record anywhere in the app. | Revenue is offline. If recurring billing is expected in-app, that is new scope. |
| What is the unit of sale? | A **farm** on its own Firebase project, not a user seat or a herd-size licence. | Keep that language consistent in sales, onboarding and pricing; do not describe it as per-user SaaS. |
| Who owns the data and infrastructure? | The customer owns the Firebase project, domain and records; supplier access is scoped and removable. | This is a trust/sales advantage, but requires a clean handover and access-removal procedure. |
| Is the product multi-tenant? | A user can belong to multiple farms and switch between them. | Useful for consultants, but there is no cross-farm reporting or consolidated billing. |

---

## 5. Suggested clarification for customers

If the question is "how does Milk Farm work commercially?", the clearest one-paragraph answer is:

> Milk Farm is set up as a service for one dairy farm at a time. The farm's data and application live in the farm's own Firebase project and domain. We import your feed library and target ranges, configure the optimiser and exports, and hand over the working system. After handover you can optionally keep a monthly care plan for new feed analyses, target updates, small changes and bug fixes. You pay Firebase/hosting costs directly. There is no per-seat subscription; users within a farm are given roles by the farm's administrator / during provisioning.

That text is a proposed customer-facing summary; the public page is still the authoritative sales copy.

---

## 6. Source map

| Topic | Where it lives |
|---|---|
| Approved roles, page permissions and the feeder-as-name definition | [docs/ROLE_PERMISSIONS.md](ROLE_PERMISSIONS.md) |
| Registration, first Google login, owner membership creation | [src/app/core/services/auth.service.ts](../src/app/core/services/auth.service.ts) |
| Active farm, membership loading, farm switching, role helpers | [src/app/core/services/farm-context.service.ts](../src/app/core/services/farm-context.service.ts) |
| Membership and tenant security rules | [firestore.rules](../firestore.rules) (search `match /farmMembers`, `match /farms`) |
| Farm/user/membership models | [src/app/core/models/user.model.ts](../src/app/core/models/user.model.ts), [src/app/core/models/group.model.ts](../src/app/core/models/group.model.ts) |
| Login/register/reset routes | [src/app/app.routes.ts](../src/app/app.routes.ts) |
| Commercial offer (external) | [savvyworker.com/dairy.html](https://savvyworker.com/dairy.html) |


---

## 7. Which business are we in? — the decision

Two coherent businesses fit the current material. They imply different product work, pricing and sales.

### Path A — services-led, high-touch (recommended fit)

- A small number of farms, sold through a call and a fixed quote.
- The customer gets the app on their own Firebase project and domain, with their data imported.
- Optional monthly maintenance/support retainer for feed analyses, target updates, small changes and bug fixes.
- No self-service signup; accounts are provisioned during onboarding.
- Invoicing outside the app; no plan entitlements in software.
- Success is measured by paying farms, margin per farm, renewal rate and referral flow — not by signups.

On the evidence in this repository and the public offer, **Path A is the coherent option**: the sales page is quote-led, the deliverable is a handover, the customer owns the infrastructure, and there is no billing or plan code. This is a recommendation to confirm, not a decision already made.

### Path B — self-service vertical SaaS

- Many farms on a shared multi-tenant deployment.
- In-app subscription, plans, entitlements, trials, payment and dunning.
- Self-service signup and a working member/invite management surface.
- The per-customer Firebase deployment would be replaced (or hidden behind a single control plane).
- Support would need to be productised and measured against recurring revenue.

Path B is a different product and company. The current build has some self-service DNA (public `/register`, multi-farm memberships) but none of the billing, entitlement, invitation or shared-deployment plumbing. **It would be misleading to describe the current app as SaaS.**

### The current state sits between the two

The app is more capable than a handover prototype (multi-farm memberships, roles, tenant rules), but the commercial motion is services. That mismatch is the main thing to resolve before adding features.

### No-regret decision while the model is unresolved: close public signup

`/register` (and first-time Google login) creates a new farm and an owner membership for any reachable visitor. In a quote-led model that produces orphan farms, confuses the funnel and gives strangers an owner account in your Firebase project.

**Recommended immediate guard:** make `/register` unreachable in the deployed app (route guard or environment flag) and route "request access" to the sales contact. Invited/provisioned customers can sign in through Login; if an owner account still needs creating, the operator creates it. This is a small frontend change and can be reversed if Path B is chosen. It is not implemented in this document change.

---

## 8. What success looks like (to agree)

Numbers below are placeholders, not facts. Fill them in with the owner; otherwise the model is only descriptive.

| Metric | Target (to agree) | Why it matters |
|---|---|---|
| Paying farms at end of period | ____ | Unit of sale is a farm. |
| Setup fee — average | €____ | Covers configuration and handover. |
| Care/support plan — monthly price | €____ | Recurring revenue. |
| Share of farms on a care plan | ____% | Retention and recurring mix. |
| Care-plan renewal rate | ____% | The main leading indicator of value after handover. |
| Onboarding time to handover | ____ days | Delivery cost per farm. |
| Support hours per farm per month | ____ h | Whether the care plan has margin. |
| Cost per farm per month (Firebase, domain, ops) | €____ | Customer-paid directly in the current model, but still a constraint. |
| Referrals / inbound per quarter | ____ | Sales repeatability. |

A useful target statement would read: *"By [date], [N] paying farms, [M] on the care plan, average setup €[X], average monthly care €[Y], renewal [Z]%."* Until those fields exist, the commercial model remains a proposal rather than a plan.

### Questions the repository cannot answer

These are the missing business numbers, not missing code:

- How many Italian dairy farms are realistic buyers, and how many can be reached through the current advisor relationship?
- What is the average setup fee, care-plan fee and onboarding time?
- Are care plans renewing? What is the average customer lifetime?
- How did the current farms arrive — referral, Nicola's network, outreach? What is call-to-signed conversion?
- How often do customers use the app after six months, and what do they stop using?

---

## 9. Pricing structure (as described, not as built)

The public page gives a structure but no amounts:

| Component | What it buys | Timing | Where charged |
|---|---|---|---|
| **Farm setup** | Feed library import, targets, configuration, deploy on the customer's Firebase/domain, handover | Fixed quote after a call | Off-app: quote / invoice |
| **Care plan** | New feed analyses, target updates, small UI/export changes, bug fixes, two-business-day response | Monthly after handover; month-to-month after initial term | Off-app: recurring invoice |
| **Larger changes** | Scope beyond the care plan | Quoted before work | Off-app |
| **Native store listing** | App Store / Google Play submission | Per store submission, quoted | Off-app |
| **Firebase & hosting** | Infrastructure | Ongoing | Customer pays Google directly |

There is no price list in the repository and no product tier/paywall. If pricing is private, keep it private in sales material — but this table is the structure the document/manual should use consistently.

**Terminology note:** the public page calls it a "care plan". In substance it is a **maintenance and support retainer** — the work is consumed hours rather than a software licence. Calling it a support contract makes the economics clearer internally; sell it under the public name if that is the chosen brand.

---

## 10. Current reality vs recommended direction

| Item | Current reality | Direction |
|---|---|---|
| Public signup | Any visitor can create an owner farm at `/register`. | **Change now:** disable until the model is chosen; route to contact sales. |
| Extra users/roles | Admin SDK/operator provisioning only; no invite UI. | Accept as a supplier-managed service in Path A (document the SLA), build invites only if moving toward Path B. |
| Billing/plan enforcement | No billing, plan, entitlement or paywall in the app. | Accept for Path A — invoice offline and track metrics manually; build only for Path B. |
| Care plan | Monthly maintenance/support work. | Price as a support retainer and track hours and renewals; do not present it as scalable recurring software revenue. |
| Per-customer Firebase project | Each farm gets its own project, hosting and domain. | Keep for Path A, but standardise the deploy/upgrade path and measure ops cost per farm; this is the main scale ceiling. |
| Member management | No UI; roles are seeded by operator. | Low priority for a small quote-led business; document what the supplier does during onboarding. |
| Ownership / farm deletion | No UI; outline in role matrix. | Low priority; supplier can handle on request. |
| App moat | Generic web app and optimiser can be copied. | Compete on relationship, encoded targets/data and service; do not pitch the app alone as defensible. |

## 11. Decision record needed

Before building more user or billing features, the owner should confirm:

1. **Path A or Path B?** (recommendation: Path A on current evidence.)
2. **Should `/register` be disabled now?** (recommendation: yes, pending the model decision.)
3. **What are the target numbers in section 8?**
4. **Is the care plan a maintenance retainer at a price that covers support hours?**
5. **Who provisions a customer's users and owns their access changes?**

Until these are answered, code work on invites, billing or plan gates is speculative.
