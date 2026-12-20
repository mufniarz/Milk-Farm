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
- Data was added during the pass; see Test data status below for the current state.

## Code and configuration changes during the test pass

- Removed in-app Guides from Login, Register and Reset Password; added Fields / Who can use it / Data sections.
- Added sidebar and route guards so feeder accounts see Dashboard only.
- i18n cache-control fix (`de4a7c3`): `/assets/i18n/**` is `no-cache` (revalidate via ETag), applies to all environments where `firebase.json` is deployed.
- Admin test scripts and seed fixture added under `scripts/` and `docs/test-data/`.

## Test data status

At close the farm was populated: 9 feeds, 3 recipes, 3 core groups plus 2 temporary IOFC groups, 3 scenarios and confirmed/draft loads. **Cleanup performed 21 Dec 2026:** farm `guide-test-farm` and subcollections deleted, test feeds/recipes and 4 memberships deleted, 4 user docs deleted and 4 accounts disabled. Shared credential left as-is.

## Cleanup commitment

Cleanup was performed manually via the Firebase Admin SDK on 21 Dec 2026 after sign-off, with guards checked: project `nicola-milk-farm`, farm `guide-test-farm` / `Guida Test - Cascina Verde`. No cleanup script exists; earlier references to one were incorrect. Shared staging credential left as-is because it is used by other tests.

## Deploy note (corrected 20 Dec 2026)

Function/rules deploys require the workspace `.firebase-config/configstore/firebase-tools.json` to be refreshed from `~/.config/configstore/firebase-tools.json` after `firebase login --reauth`. Stale tokens produce 403 errors that look like IAM failures. With a refreshed user OAuth token, both function and Firestore rules deploys succeed. Service-account grants are only for headless/CI deploys.
