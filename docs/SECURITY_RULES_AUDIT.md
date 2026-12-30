# Firestore write-rule audit — 30 December 2026

## Scope and method

Every `match` / `allow` in `firestore.rules` was reviewed for:

1. who can write (role, ownership, authentication);
2. which fields/values can be written (field allowlists, immutable identity,
   valid state transitions);
3. entitlement and lifecycle checks;
4. whether the write should be server-only instead.

The generic `functions/analytics.py` callable and the client write sites were
included because a rule can be safe while a callable still trusts a browser.
The rule-set was small: farms, farm subcollections, feeds, recipes, users,
farmMembers and analyticsEvents. There is no invitations rule or collection yet
because invitations are not implemented; top-level `invitations/{token}` is
therefore default-deny.

## Findings fixed

1. **[RESOLVED] SECURITY-002 — farm field tampering**
   `farms/{farmId}` allowed owner/farm-admin clients to write any field (plan,
   featureGrants, planStatus, trialEndsAt, graceEndsAt, currency). Fixed by
   allowlisting `name` and `onboarding`, keeping role and ownerUid checks, and
   validating the name length.
2. **[RESOLVED] SECURITY-003 — user profile field tampering**
   `users/{uid}` allowed arbitrary non-farm fields. Fixed with an update/create
   allowlist; trial, consent, opt-out, attestation and creation fields are
   server-owned.
3. **[RESOLVED] SECURITY-004 — client-trusted server analytics**
   Direct client analytics writes and generic-callable server event types were
   possible. Fixed by making `analyticsEvents` server-written only and limiting
   `record_trial_event` to the five client-emitted event types.
4. **[RESOLVED] SECURITY-005 — missing lifecycle gates**
   Grace/dormant read-only enforcement existed only on feeds. Added
   `isWriteableState(farmId)` to recipes, recipe feed lines, groups, feeders,
   feedings and milk records, with regression tests.

## Write-rule matrix

| Path | Client write? | Guard / notes | Lifecycle gate | Audit |
|---|---|---|---|---|
| `system/featureFlags` | No | Public read; write false; client `phase2Billing` changes denied | n/a | OK; denial test added |
| `system/{docId}` (including `planCatalog`) | No | Authenticated read; write false; client pricing-catalog changes denied | n/a | OK; denial test added |
| `nutrients`, `animalGroups`, `animalGroups/targets` | No | Write false | n/a | OK |
| `farmMembers/{memberId}` | No | Create/update/delete false; callables/Admin SDK only | n/a | OK; update/delete denial tests added |
| `farms/{farmId}` | Yes, tightly | Owner/farm-admin; affected keys only `name`/`onboarding`; ownerUid immutable; name 1–100 | Not applied to name/onboarding (non-billing) | Fixed SECURITY-002 |
| `farms/.../billing/{docId}` | No | No matching allow rule; default-deny | n/a | OK; denial test added |
| `farms/.../targetOverrides`, `auditLog` | No | Write false | n/a | OK; denial tests added |
| `farms/.../groups/{id}` | Yes | Owner/admin/consultant | Yes | Fixed SECURITY-005 |
| `farms/.../feeders/{id}` | Yes | Owner/admin/consultant create/update; owner/admin delete; farmId must match path | Yes | Fixed SECURITY-005 |
| `farms/.../feedings/{id}` | Yes | Owner/admin/consultant; create draft, update draft→draft/confirmed, farmId immutable, delete owner/admin & draft only | Yes | Fixed SECURITY-005; farmId-immutability test added |
| `farms/.../scenarios/{id}` | No | Write false; reads feature-gated for `scenarios` | n/a | OK; already tested |
| `farms/.../milkRecords/{id}` | Yes | Owner/admin/consultant create/update; owner/admin delete; farmId must match path | Yes | Fixed SECURITY-005 |
| `farms/.../feedingTriggerFailures`, `inventoryItems`, `inventoryTransactions` | No | Write false | n/a | OK |
| `feeds/{feedId}` | Yes | Owner/admin/consultant; `hasFeature('feeds')`; farmId immutable on update | Yes (already) | OK |
| `recipes/{recipeId}` | Yes | Owner/admin/consultant; create/update/delete; farmId immutable on update | Yes | Fixed SECURITY-005; cross-farm move test added |
| `recipes/.../feeds/{lineId}` | Yes | Role from parent recipe's farmId | Yes (new) | Fixed SECURITY-005 |
| `users/{uid}` | Yes, tightly | Self only; create/update field allowlists; email only auth email; uid only auth uid; language enum | n/a (profile) | Fixed SECURITY-003 |
| `analyticsEvents/{eventId}` | No | All client read/write denied; server callables/jobs only | n/a | Fixed SECURITY-004 |
| top-level `invitations/{token}` | No | No rule/collection yet; default-deny | n/a | OK; denial test added; future invite flow must stay server-side |

## Intentionally unchanged / residual

- `farmMembers` is fully server-only; no client can change a role or status.
- `scenarios` is callable-written and read-feature-gated; rules tests cover both.
- Recipe/feed farmId immutability was already correct and remains tested.
- Recipes, groups, feeders, feedings and milk records do **not** check
  per-feature grants beyond their roles. All current plans include these
  features (Starter includes groups/loading/IOFC/recipes); role + lifecycle are
  enforced. If a future tier removes one, add `hasFeature`.
- Name/onboarding updates on the farm are allowed regardless of billing state;
  they do not change entitlements.
- Client-emitted analytics events (`feed_created`, etc.) are still explicitly
  client-reported and can be spammed by an active member; they are not
  conversion/gate-truth events. Server-owned types are rejected.
- Per-IP throttling, operator override scripts and invitations remain open
  product/security items (see KNOWN_ISSUES.md and BUILD_PLAN_STATUS.md).
  Marketing-consent self-service is implemented; globally unsubscribed accounts
  must contact support to resubscribe.

## Coverage confirmations (30 Dec follow-up)

- **Write-protection shape is create + update + delete, not update-only.**
  `recipes`, `groups`, `feeders`, `feedings`, `milkRecords` and `feeds` use
  explicit `allow create`, `allow update` and `allow delete` branches, each
  requiring `isWriteableState(farmId)` where applicable. Recipe feed lines use
  `allow write` (which covers all three operations) with the lifecycle gate on
  the parent recipe's farm. Tests now assert create, update and delete denial
  for grace and dormant on every one of those collections (plus active-trial
  success while still writeable).
- **System and remaining paths confirmed:** `system/featureFlags` and
  `system/{docId}` (including `planCatalog`) are write-denied, not
  client-writable. `farms/{farmId}/billing/account` has no matching allow and is
  default-denied. `targetOverrides` and `auditLog` are write-denied. Feeding
  `farmId` is immutable on update (test added). Top-level `invitations/{token}`
  has no rule and is default-denied. Client tests cover each of these paths.
- **Test depth added:** SECURITY-003 now asserts each server-owned field
  individually (`trialUsedAt`, `marketingConsent`, `trialEmailOptOutAt`,
  `usAttestationAt`, `createdAt`, `marketingConsentAt`, `farmId`), plus
  auth-mismatched `email`/`uid` and invalid `language`, not just one
  representative field. SECURITY-002 explicitly covers `plan`, `planStatus`,
  `featureGrants`, `trialEndsAt`, `graceEndsAt`, `currency`, `ownerUid`, a
  combined field payload and the empty-name case.

## Funnel and live-state follow-ups (30 Dec follow-up)

- **`checkout_started` emitter:** `create_checkout_session` now writes a
  server-sourced `checkout_started` analytics event after a Checkout Session is
  created, with farm, plan, cycle and session ID. The write is best-effort so
  analytics failure cannot block Checkout. The gate report now includes
  `checkout_started` in its server-reliable list and reports a `checkoutStarted`
  funnel count.
- **Live plan-state reactivity:** `hasFeature` is signal-backed from the farm
  document listener. The trial banner and onboarding checklist already
  subscribed to the farm document directly. The billing panel was the gap: it
  loaded status only when the active farm changed. It now reads a
  `farmRevision` signal from `FarmContextService` and refetches on farm-document
  emissions, with a request-sequence guard against stale responses. This was
  verified live on staging by changing a trial farm to grace while `/pricing`
  was open (the panel and banner both updated), then restoring trial.
  - **Efficiency note:** `farmRevision` is intentionally broad — any farm
    document change refetches billing status. That is negligible at current
    volume; if farm-document update volume grows, split it into per-field-family
    revision signals (plan/planStatus/featureGrants for billing, name for the
    sidebar, onboarding for the checklist). The sequence guard stays necessary
    regardless of trigger scope.

## Test and deployment evidence

- Rules suite: **50/50** (up from 47; added update/delete, default-deny and
  immutability assertions).
- Backend suite: **147 passed** (added consent callable, checkout-funnel event
  and timestamp tests).
- Karma: **118/118** (added email-preferences save/opt-out coverage).
- `npm run verify`: passed.
- Deployed 30 Dec 2026 to staging and production. Production Firestore rules
  were unchanged this follow-up (the ruleset from the prior round was read
  back). The affected functions (`create_checkout_session`,
  `set_email_preferences`, `start_trial`, `email_unsubscribe`) were deployed to
  both projects; production revisions are `create-checkout-session-00005-cab`,
  `set-email-preferences-00001-zap`, `start-trial-00007-siz` and
  `email-unsubscribe-00002-voh`.
- Live staging verification additionally confirmed marketing consent saves and
  persists via `set_email_preferences`, a globally unsubscribed account sees no
  marketing toggle, and trial→grace→trial changed both the trial banner and
  pricing billing panel without reload.
- Production baseline checked the same day: 3 farms, all operator-created
  trials; analytics events have only `server` and `stripe` sources; no external
  trials and no evidence of exploitation found.
