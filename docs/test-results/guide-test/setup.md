# Setup — guide test farm

Date: 20 December 2026
Project: `nicola-milk-farm` (staging)
Farm: `Guida Test - Cascina Verde` (`guide-test-farm`)

## Accounts created

| Role | Email | UID |
|---|---|---|
| Owner | marcinmu330+gtowner@gmail.com | 5tiWCDWqjhYFgS8lvtSGaTvPyOo2 |
| Farm admin | marcinmu330+gtadmin@gmail.com | SWQxBbmTBVcHUShcK8CJ1ZXBEyo1 |
| Consultant | marcinmu330+gtconsultant@gmail.com | SdlcNAUloMNG5pVYxjXkVMlsSHK2 |
| Feeder | marcinmu330+gtfeeder@gmail.com | mlePo4yC3LZXEOnAg08JIZDKZIk1 |

Passwords are not recorded here. Accounts are fresh and exist only on staging.

## Isolation

- Farm ID and account emails are unique to this test run.
- Existing farms were not modified.
- Account creation script: `scripts/create-guide-test-accounts.cjs` (test-only).
- No data yet: Dashboard baseline pending role approval.

## Code and configuration changes during the test pass

- Removed in-app Guides from Login, Register and Reset Password; added Fields / Who can use it / Data sections.
- Added sidebar and route guards so feeder accounts see Dashboard only.
- i18n cache-control fix (`de4a7c3`): `/assets/i18n/**` is `no-cache` (revalidate via ETag), applies to all environments where `firebase.json` is deployed.
- Admin test scripts and seed fixture added under `scripts/` and `docs/test-data/`.

## Test data status

No feeds, recipes, groups, inventory, loads or snapshots created yet.

## Cleanup commitment

On cleanup request, the four account memberships are removed and the four
accounts are disabled (or deleted if requested). The test farm is deleted in
dependency order; no other farm is touched. The cleanup script will require
`FIREBASE_PROJECT=nicola-milk-farm` and the exact farm name.

## Deploy note (corrected 20 Dec 2026)

Function/rules deploys require the workspace `.firebase-config/configstore/firebase-tools.json` to be refreshed from `~/.config/configstore/firebase-tools.json` after `firebase login --reauth`. Stale tokens produce 403 errors that look like IAM failures. With a refreshed user OAuth token, both function and Firestore rules deploys succeed. Service-account grants are only for headless/CI deploys.
