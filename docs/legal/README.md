# Legal documents

**Status:** English versions finalized on 27 December 2026 and published in-app. These replace the earlier working drafts; all draft markers and bracketed placeholders have been resolved. First-pass Italian translations of the Privacy Policy and Terms are provided in-app and in this directory, but **require review by a qualified legal translator** before they are relied on; the Italian version should prevail for Italian users. A qualified lawyer should still review the finalized text before a public launch.

**Update 30 December 2026:** the email subprocessor disclosure was corrected to match the active transport. The Privacy Policy (English and Italian) and DPA Annex 2 now name Google Workspace SMTP for transactional email; the previous Resend entry was removed because Resend is not in use. The Privacy Policy "last updated" date was advanced to 30 December 2026.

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
