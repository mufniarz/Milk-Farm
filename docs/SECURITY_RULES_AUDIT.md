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
because invitations are not implemented.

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
| `system/featureFlags` | No | Public read; write false | n/a | OK |
| `system/{docId}` | No | Authenticated read; write false | n/a | OK |
| `nutrients`, `animalGroups`, `animalGroups/targets` | No | Write false | n/a | OK |
| `farmMembers/{memberId}` | No | Create/update/delete false; callables/Admin SDK only | n/a | OK; update/delete denial tests added |
| `farms/{farmId}` | Yes, tightly | Owner/farm-admin; affected keys only `name`/`onboarding`; ownerUid immutable; name 1–100 | Not applied to name/onboarding (non-billing) | Fixed SECURITY-002 |
| `farms/.../targetOverrides`, `auditLog` | No | Write false | n/a | OK |
| `farms/.../groups/{id}` | Yes | Owner/admin/consultant | Yes | Fixed SECURITY-005 |
| `farms/.../feeders/{id}` | Yes | Owner/admin/consultant create/update; owner/admin delete; farmId must match path | Yes | Fixed SECURITY-005 |
| `farms/.../feedings/{id}` | Yes | Owner/admin/consultant; create draft, update draft→draft/confirmed, farmId immutable, delete owner/admin & draft only | Yes | Fixed SECURITY-005 |
| `farms/.../scenarios/{id}` | No | Write false; reads feature-gated for `scenarios` | n/a | OK; already tested |
| `farms/.../milkRecords/{id}` | Yes | Owner/admin/consultant create/update; owner/admin delete; farmId must match path | Yes | Fixed SECURITY-005 |
| `farms/.../feedingTriggerFailures`, `inventoryItems`, `inventoryTransactions` | No | Write false | n/a | OK |
| `feeds/{feedId}` | Yes | Owner/admin/consultant; `hasFeature('feeds')`; farmId immutable on update | Yes (already) | OK |
| `recipes/{recipeId}` | Yes | Owner/admin/consultant; create/update/delete; farmId immutable on update | Yes | Fixed SECURITY-005; cross-farm move test added |
| `recipes/.../feeds/{lineId}` | Yes | Role from parent recipe's farmId | Yes (new) | Fixed SECURITY-005 |
| `users/{uid}` | Yes, tightly | Self only; create/update field allowlists; email only auth email; uid only auth uid; language enum | n/a (profile) | Fixed SECURITY-003 |
| `analyticsEvents/{eventId}` | No | All client read/write denied; server callables/jobs only | n/a | Fixed SECURITY-004 |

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
- Per-IP throttling, operator override scripts, email preferences and
  invitations remain open product/security items (see KNOWN_ISSUES.md and
  BUILD_PLAN_STATUS.md).

## Test and deployment evidence

- Rules suite: **47/47** (up from 42).
- Backend suite: **144 passed** (client-event allowlist and server-event
  rejection plus greeting fallbacks).
- Karma: **116/116** (added billing-role-panel spec; no billing actions for
  consultants/farm admins).
- `npm run verify`: passed.
- Deployed 30 Dec 2026 to staging and production. Production Firestore ruleset
  release was read back and contains the user allowlist, server-only analytics
  rule and lifecycle-gated recipes. Staging and production `record_trial_event`
  and `trial_email_job` were updated.
- Production baseline checked the same day: 3 farms, all operator-created
  trials; analytics events have only `server` and `stripe` sources; no external
  trials and no evidence of exploitation found.
