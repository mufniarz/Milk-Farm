# Legal drafts — working copies

**Status:** working drafts supplied by the product owner on 27 December 2026. **Not legal advice. Not for publication.** They must be reviewed, completed and approved by a qualified lawyer, and translated into Italian where required. The Italian version should prevail for Italian users.

**Source of truth:** the drafts in this directory reproduce the product owner's working text. Bracketed placeholders remain intentionally unresolved.

| Document | File | Language |
|---|---|---|
| Privacy Policy | [PRIVACY_POLICY.md](PRIVACY_POLICY.md) | English working draft; Italian pending |
| Terms of Service (B2B) | [TERMS_OF_SERVICE.md](TERMS_OF_SERVICE.md) | English working draft; Italian pending |
| Data Processing Agreement | [DPA.md](DPA.md) | English working draft |
| Data Retention Policy | [DATA_RETENTION_POLICY.md](DATA_RETENTION_POLICY.md) | English working draft |

## Highest-risk items for the lawyer

1. **Dormant trial retention.** The current product plan preserves dormant trial data indefinitely; the draft flags GDPR storage-limitation risk. Decide whether a defined deletion point (e.g. 12–24 months after dormancy) is required.
2. **B2B vs consumer classification.** Italian farmers may sometimes qualify as consumers; the Terms currently assume B2B only.
3. **Trial-to-paid conversion.** Confirm express agreement before a trial converts to paid, reminders, and easy cancellation under EU/Italian rules.
4. **Liability cap and data protection liability.** Confirm GDPR Article 82 limits and enforceability of the cap/indemnity.
5. **DPA liability allocation.** Align with Article 82 and the main agreement; confirm sub-processor liability.
6. **International transfers.** Confirm SCCs/transfer impact assessments for Google, Stripe and Resend.
7. **Cookie/analytics consent.** Confirm ePrivacy/Italian rules.
8. **Italian versions and governing language.** Italian Privacy Policy and Terms required; Italian prevails.

## Placeholders to fill before review

Operator legal name, address, VAT number, privacy email, DPO (if any), hosting/email/analytics providers, governing-law city, retention periods, liability cap, notice periods, and the Italian translations.

## Out of scope / not created

These drafts do not create a DPO, EU representative, cookie banner or transfer impact assessment; those are separate items. They also do not resolve the **conflict between indefinite dormant-data preservation and the legal review recommendation** — no product policy should be launched on that point until counsel advises.


## Open items with implementation impact (27 Dec 2026)

1. **Dormant retention.** Phase 1 will record `abandonedAt` when a farm enters `dormant`. **No automatic deletion** until counsel advises. If counsel requires a deletion point (12–24 months is the working assumption), a scheduled cleanup can use `abandonedAt` without a state-machine change. Until then the retention policy remains flagged and public launch must not treat indefinite preservation as settled.
2. **Italian translations.** Privacy Policy, Terms and DPA must be translated after the English versions are signed; allow 3–5 business days plus review. If English is signed after week 4, public launch moves to week 8. An invitation-only week-6 launch can use approved English drafts with explicit “terms pending” notice.
3. **Trial-abuse data.** `trialIdentityUses/{emailHash}` is kept **90 days**, matching the cooldown — not 12–24 months. Retention schedule corrected accordingly.
4. **Post-trial email consent.** A consent checkbox on `/register` gates post-trial emails (days 21, 44, 90, 180, 365). Transactional trial emails (days 1–14) do not need consent. Phase 1 signup scope includes this checkbox; if unticked, no post-trial marketing email.
5. **Customer-facing retention.** Fold retention periods into Privacy Policy §6 (and point Terms to the Privacy Policy) rather than publishing the internal Data Retention Policy. The internal policy remains the operational reference.
