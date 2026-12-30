# Trial email copy — approved

Status: **copy approved by the operator on 30 Dec 2026; operator confirmed keeping the current Harwood Heights address.** Ten review copies were sent to `marcin.ufniarz@savvyworker.com` via Gmail SMTP. The production scheduler is now active on both projects using Gmail/Workspace SMTP (`smtp.gmail.com:587`); the first live day-1 emails were sent to the disposable test farms. Resend remains the later transport option. Source of truth: `functions/trial_email_content.py`.

Current transport is Gmail/Workspace SMTP (`EMAIL_PROVIDER=smtp`); `EMAIL_FROM`/`SMTP_USER` and `EMAIL_REPLY_TO` are `marcin.ufniarz@savvyworker.com`. Resend is retained but not configured. English-only for the US-first launch; Italian copy review is deferred.

## Delivery rules

- The day-1 welcome is due at trial start (next scheduler run); later milestones are at +3, +7, +13, +14, +21, +44, +90, +180 and +365 days from `farms/{farmId}.trialStartedAt`.
- Days 1–14 are trial/onboarding emails and do not require marketing consent. Days 21+ are marketing emails and require `users/{uid}.marketingConsent === true`.
- The day-13 reminder is suppressed once the trial has ended.
- Farms with `convertedAt`, users with `trialEmailOptOutAt`, and users without an email are skipped.
- Each successful send is recorded as a timestamp in `farms/{farmId}.trialEmailSent.<key>`.
- **Catch-up rule:** if several milestones are due at once (after an outage or a late Resend setup), only the **newest due milestone** is sent. Every earlier due milestone is recorded as `"skipped"` in `trialEmailSent` and never sent, so the welcome → feeds → recipe → expiry narrative is not batched into one inbox dump.
- A failed newest send is not marked and is retried on the next 6-hour run; earlier due milestones were already recorded as skipped.
- Resend sends use a per-farm/trial-start/milestone `Idempotency-Key` (24-hour idempotency window).
- Every email includes a signed unsubscribe link and operator postal address; Resend requests include `List-Unsubscribe` and `List-Unsubscribe-Post` headers. The unsubscribe endpoint is `email_unsubscribe`.

## Schedule at a glance

| Day | Key | Type | Subject | CTA |
|---:|---|---|---|---|
| 1 | `day1` | Trial/onboarding | Welcome to RationProfit — your 14-day trial is ready | Open your farm → `/dashboard` |
| 3 | `day3` | Trial/onboarding | Bring your own feed analysis into RationProfit | Import feeds → `/feeds` |
| 7 | `day7` | Trial/onboarding | Your targets, your ration, your numbers | Save your first recipe → `/recipes/new` |
| 13 | `day13` | Trial/onboarding | Your RationProfit trial ends tomorrow | Choose a plan → `/dashboard` |
| 14 | `day14` | Trial/onboarding | Your trial has ended — your data is still here | View your farm → `/dashboard` |
| 21 | `day21` | Marketing | Still thinking about RationProfit? | Return to your farm → `/dashboard` |
| 44 | `day44` | Marketing | Your RationProfit data is still here | Sign in to RationProfit → `/dashboard` |
| 90 | `day90` | Marketing | Is your ration telling you what it costs? | Open your farm → `/dashboard` |
| 180 | `day180` | Marketing | Six months on — your farm data is still here | Sign in to RationProfit → `/dashboard` |
| 365 | `day365` | Marketing | A year on — your RationProfit data is still here | Return to your farm → `/dashboard` |

## Copy

### Day 1 — `day1` (Trial/onboarding — no marketing consent required)

**Subject:** Welcome to RationProfit — your 14-day trial is ready

**Preheader:** Import your feeds, review your targets, save your first recipe.

**Heading:** Welcome to RationProfit

Hi {first_name},

Your 14-day trial is active. RationProfit brings your feed analysis, nutrient targets and ration costs together for the group you are feeding.

Your farm already has sample feeds, a sample recipe and a group so you can look around. To get to your first real ration, the fastest path is:

- Import your feeds — CSV or manual entry.
- Review your targets.
- Save your first recipe.

**CTA:** Open your farm → `{app_url}/dashboard`

**Footer reason:** You're receiving this because you started a RationProfit trial.

### Day 3 — `day3` (Trial/onboarding — no marketing consent required)

**Subject:** Bring your own feed analysis into RationProfit

**Preheader:** Import a CSV or enter feeds by hand — the ration starts with your feeds.

**Heading:** Start with your feeds

Hi {first_name},

The sample feeds are there to show how RationProfit works. Import your own feed analysis and the ration starts to mean something for your herd.

You can import a CSV or add feeds by hand: composition, moisture and price per kilo. If you only do one thing in the trial, get your main forages and concentrates into the feed library.

**CTA:** Import feeds → `{app_url}/feeds`

**Footer reason:** You're receiving this because you started a RationProfit trial.

### Day 7 — `day7` (Trial/onboarding — no marketing consent required)

**Subject:** Your targets, your ration, your numbers

**Preheader:** Save a recipe built on your own feeds and see cost per head and margin.

**Heading:** From feed analysis to a recipe

Hi {first_name},

Once your feeds and targets are in, save a recipe that uses your own feed data. That is the point where the trial stops being a demo.

You will see nutrient checks against each target, cost per head, cost per kilo and the margin on the group.

Questions or feedback? Email marcin.ufniarz@savvyworker.com.

**CTA:** Save your first recipe → `{app_url}/recipes/new`

**Footer reason:** You're receiving this because you started a RationProfit trial.

### Day 13 — `day13` (Trial/onboarding — no marketing consent required)

**Subject:** Your RationProfit trial ends tomorrow

**Preheader:** Pick a plan to keep editing your farm.

**Heading:** Your trial ends tomorrow

Hi {first_name},

Your 14-day trial ends tomorrow. After that, your farm becomes read-only and you can still sign in to view your data.

To keep importing feeds, saving recipes and tracking margin, choose a plan in the billing panel on your dashboard:

- Starter — feeds, recipes, formulation, targets, groups, inventory, loading and IOFC; 3 seats.
- Professional — everything in Starter plus scenarios, accuracy and exports; 10 seats.

**CTA:** Choose a plan → `{app_url}/dashboard`

**Footer reason:** You're receiving this because you started a RationProfit trial.

### Day 14 — `day14` (Trial/onboarding — no marketing consent required)

**Subject:** Your trial has ended — your data is still here

**Preheader:** Your farm is read-only for now. Upgrade any time to start editing again.

**Heading:** Your trial has ended

Hi {first_name},

Your RationProfit trial ended today. Your feeds, recipes, targets and groups are still in your farm, and you can sign in to view them.

Your account is read-only for the next 30 days. Choose Starter or Professional in the billing panel when you want to start editing again.

**CTA:** View your farm → `{app_url}/dashboard`

**Footer reason:** You're receiving this because you started a RationProfit trial.

### Day 21 — `day21` (Marketing — requires consent)

**Subject:** Still thinking about RationProfit?

**Preheader:** Your farm data is still there — pick up where you left off.

**Heading:** Still there when you are ready

Hi {first_name},

You tried RationProfit for two weeks. If the timing was not right, no problem — your farm data is still in your account.

If you want to compare a ration against your target ranges or see the margin per group, you can upgrade from the dashboard whenever it suits you.

**CTA:** Return to your farm → `{app_url}/dashboard`

**Footer reason:** You're receiving this because you opted in to RationProfit product updates.

### Day 44 — `day44` (Marketing — requires consent)

**Subject:** Your RationProfit data is still here

**Preheader:** Your read-only period is over; your farm data is preserved.

**Heading:** A month later, your data is still here

Hi {first_name},

Your 30-day read-only period has ended, but the feeds, recipes, targets and groups you set up are still in your farm.

If you would like to work on your ration again, sign in and choose a plan from the billing panel.

**CTA:** Sign in to RationProfit → `{app_url}/dashboard`

**Footer reason:** You're receiving this because you opted in to RationProfit product updates.

### Day 90 — `day90` (Marketing — requires consent)

**Subject:** Is your ration telling you what it costs?

**Preheader:** Cost per head, cost per kilo and income over feed cost by group.

**Heading:** A ration sheet tells you what is in it. RationProfit tells you what it costs.

Hi {first_name},

Cost per head, cost per kilo and income over feed cost by group are all in the same place as your feed analysis and targets.

Your trial data is still in your account if you want to see it again.

**CTA:** Open your farm → `{app_url}/dashboard`

**Footer reason:** You're receiving this because you opted in to RationProfit product updates.

### Day 180 — `day180` (Marketing — requires consent)

**Subject:** Six months on — your farm data is still here

**Preheader:** Pick up where you left off whenever you are ready.

**Heading:** Still here when you need it

Hi {first_name},

It has been about six months since you started your RationProfit trial. Your feeds, recipes and targets are still saved.

If you want to pick things up again, sign in and choose a plan from the billing panel.

**CTA:** Sign in to RationProfit → `{app_url}/dashboard`

**Footer reason:** You're receiving this because you opted in to RationProfit product updates.

### Day 365 — `day365` (Marketing — requires consent)

**Subject:** A year on — your RationProfit data is still here

**Preheader:** Your farm data is preserved. Sign in whenever you want to return.

**Heading:** A year later

Hi {first_name},

It has been a year since you started your RationProfit trial. Your data is still in your account.

If you are ready to review your ration and the margin again, sign in to your farm and choose a plan.

**CTA:** Return to your farm → `{app_url}/dashboard`

**Footer reason:** You're receiving this because you opted in to RationProfit product updates.

## Shared footer

Every email ends with:

> {reason} Unsubscribe.
> Savvy Worker Inc. · 7445 West Argyle Street, Harwood Heights, IL 60706, USA

In HTML the Unsubscribe text links to the signed URL; in plain text the full URL follows `Unsubscribe:`.

## Send checklist

- [x] Review and approve the copy in `functions/trial_email_content.py` (this document is generated from it). Approved 30 Dec 2026.
- [x] Postal address: operator confirmed on 30 Dec 2026 to keep the current Harwood Heights residential address in the footer. No change.
- [x] Gmail/Workspace SMTP configured (`EMAIL_PROVIDER=smtp`, `smtp.gmail.com:587`, `EMAIL_FROM`/`SMTP_USER` = `marcin.ufniarz@savvyworker.com`, `EMAIL_REPLY_TO` = the same monitored address, app password in gitignored env). Scheduler deployed to staging and production; manual runs logged `sent 1 across 1 farms; 0 errors`, and the test farms recorded `trialEmailSent.day1`.
- [x] Confirm the signed unsubscribe endpoint URL in `EMAIL_UNSUBSCRIBE_URL` and the secret in `EMAIL_UNSUBSCRIBE_SECRET` match the deployed function (live-tested on both projects).
- [ ] Later, for a Resend switch: create the Resend account, verify the sending domain, set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` and a verified `EMAIL_FROM`, then redeploy `trial_email_job`.
