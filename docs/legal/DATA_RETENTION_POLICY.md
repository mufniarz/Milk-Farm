# Data Retention Policy (working draft — not legal advice)

This policy explains how long we keep personal data and how we delete it. It is an internal policy; a customer-facing summary is in the Privacy Policy.

## 1. Retention schedule

| Data category | Retention period | Reason |
|---|---|---|
| Account data (name, email, role) | While the account is active, plus [12/24] months after closure | Contract, dispute resolution |
| Farm operational data (feeds, recipes, groups, loads, inventory, targets, IOFC, scenarios) | While the account is active; after closure or dormancy, per the dormant-account rules below | Contract |
| Trial data (trial start, trial events, sample data) | For the trial and any grace/dormant period; then [12/24] months | Contract, abuse prevention |
| Billing and tax records | 10 years or the period required by Italian law | Legal obligation |
| Support communications | [24/36] months after the ticket closes | Dispute resolution |
| Analytics and usage events | [14/26] months | Service improvement |
| Trial abuse-prevention data (hashed email) | **90 days** from trial start, matching the cooldown | Legitimate interest; no purpose after the 90-day window |
| Backups | Backup cycle ([30/90] days), then overwritten | Resilience |
| Legal holds | Until the hold is released | Legal obligation |

## 2. Dormant and abandoned accounts

A trial that expires becomes read-only for 30 days and then dormant. The current product plan preserves dormant data indefinitely and deletes only on request. **This is flagged for legal review** because GDPR Article 5(1)(e) requires storage limitation; the CNIL has treated two years of inactivity as a proportionate reference point for online accounts, after which deletion or anonymisation is expected unless a residual purpose justifies retention. The lawyer should confirm whether indefinite preservation can be justified, or whether a defined deletion point (for example 12–24 months after dormancy) should be adopted.

## 3. Deletion requests

A data subject may request deletion at [PRIVACY EMAIL]. We verify identity, run the deletion across production systems and backups, and respond within one month. Where a legal retention obligation applies, we delete what can be deleted and restrict the rest.

## 4. Legal holds

If litigation, a regulatory investigation or a legal obligation requires retention, we suspend deletion for the relevant data until the hold is released.

## 5. Backups

Backups are retained for the backup cycle and then overwritten. Deletion from backups is achieved by natural rotation; a restore is not used to reintroduce deleted data beyond the restoration purpose.
