# Legal documents

**Status:** English versions finalized on 27 December 2026 and published in-app. These replace the earlier working drafts; all draft markers and bracketed placeholders have been resolved. First-pass Italian translations of the Privacy Policy and Terms are provided in-app and in this directory, but **require review by a qualified legal translator** before they are relied on; the Italian version should prevail for Italian users. A qualified lawyer should still review the finalized text before a public launch.

**Update 30 December 2026:** the email subprocessor disclosure was corrected to match the active transport. The Privacy Policy (English and Italian) and DPA Annex 2 now name Google Workspace SMTP for transactional email; the previous Resend entry was removed because Resend is not in use. The Privacy Policy "last updated" date was advanced to 30 December 2026.

**Update 31 December 2026:** owner-initiated farm deletion is now available in
Settings. It is operated as a customer deletion request under section 3 of the
Data Retention Policy: access is revoked immediately, the farm remains
restorable for 30 days, and live farm data (including farm-subcollection data
and farm-linked analytics events) is permanently purged after that window.
Stripe customers/invoices and other billing/tax records, webhook records and
support communications remain on their own retention periods, user accounts
remain, and backups are overwritten on the normal 90-day rotation. The public
retention wording ("24 months after closure or dormancy") and the Terms'
30-day export sentence should be reviewed by counsel against this earlier
owner-requested path.

| Document | File | Language |
|---|---|---|
| Privacy Policy | [PRIVACY_POLICY.md](PRIVACY_POLICY.md) · [PRIVACY_POLICY_IT.md](PRIVACY_POLICY_IT.md) | English final; Italian first-pass (professional review required) |
| Terms of Service (B2B) | [TERMS_OF_SERVICE.md](TERMS_OF_SERVICE.md) · [TERMS_OF_SERVICE_IT.md](TERMS_OF_SERVICE_IT.md) | English final; Italian first-pass (professional review required) |
| Data Processing Agreement | [DPA.md](DPA.md) | English final |
| Data Retention Policy | [DATA_RETENTION_POLICY.md](DATA_RETENTION_POLICY.md) | English final |

## Operator facts

- Operator / data controller / service provider: **Savvy Worker Inc.**
- Location: **7445 West Argyle Street, Harwood Heights, Illinois, USA 60706**.
- Illinois corporate filing number: **72245318**.
- VAT: not VAT-registered.
- Privacy contact: **marcin.ufniarz@savvyworker.com**
- Governing law: State of Illinois, USA; courts of Cook County, Illinois (GDPR still applies to EU/EEA personal data).

## Remaining items before a public launch

1. **EU representative (GDPR Art. 27).** The US-only Privacy Policy no longer includes an EU-representative section. Reinstate it (and appoint a representative) if/when the Service is offered to EU/EEA users; staging-only testing with the two Italian farms is not treated as a public EU offering.
3. **Italian professional review.** The Italian Privacy Policy and Terms are machine first-pass translations; a qualified legal translator must review them before they are relied on, and the Italian version should prevail for Italian users.
4. **Lawyer review** of the finalized text, especially the consumer-vs-B2B classification of Italian farmers and the enforceability of the Illinois governing-law / liability-cap / indemnity provisions for any user who qualifies as a consumer.
5. **Dormant-data deletion job.** The retention policy commits to deleting/anonymising dormant data 24 months after dormancy; the `dormantSince` timestamp is recorded, but the cleanup job is not yet implemented.
6. **Cookie/analytics notice** — revisit when analytics is added (Phase 1B).
7. **Owner-initiated deletion wording.** The product now offers immediate access
   revocation, a 30-day restore window and a live-data purge after that window.
   Counsel should confirm how this self-serve deletion request sits with the
   general 24-month retention statement, the Terms' 30-day export sentence and
   the backup/Stripe retention disclosures.
