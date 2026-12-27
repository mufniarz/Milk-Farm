# Legal documents

**Status:** English versions finalized on 27 December 2026 and published in-app. These replace the earlier working drafts; all draft markers and bracketed placeholders have been resolved. **Italian translations are still pending** and, when produced, should prevail for Italian users. A qualified lawyer should still review the finalized text before a public launch.

| Document | File | Language |
|---|---|---|
| Privacy Policy | [PRIVACY_POLICY.md](PRIVACY_POLICY.md) | English final; Italian pending |
| Terms of Service (B2B) | [TERMS_OF_SERVICE.md](TERMS_OF_SERVICE.md) | English final; Italian pending |
| Data Processing Agreement | [DPA.md](DPA.md) | English final |
| Data Retention Policy | [DATA_RETENTION_POLICY.md](DATA_RETENTION_POLICY.md) | English final |

## Operator facts

- Operator / data controller / service provider: **Savvy Worker Inc.**
- Location: **Harwood Heights, Illinois, USA** (street address withheld as it is a residence).
- VAT: not VAT-registered.
- Privacy contact: **marcin.ufniarz@savvyworker.com**
- Governing law: State of Illinois, USA; courts of Cook County, Illinois (GDPR still applies to EU/EEA personal data).

## Remaining items before a public launch

1. **Italian translations** of the Privacy Policy and Terms (and, ideally, the DPA), which should prevail for Italian users.
2. **Lawyer review** of the finalized English text.
3. **Dormant-data deletion job.** The retention policy commits to deleting/anonymising dormant data 24 months after dormancy. The `dormantSince` timestamp is recorded at the dormancy transition, but the scheduled cleanup that enforces the 24-month deletion point is not yet implemented — build it before the policy commitment is relied on in production.
4. **Cookie/analytics notice** — currently only strictly necessary session storage is used; revisit if analytics is added.
