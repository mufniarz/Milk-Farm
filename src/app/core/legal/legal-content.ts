export interface LegalDoc {
  slug: string;
  title: string;
  html: string;
}

const privacy = `
<p><strong>Last updated:</strong> 27 December 2026</p>
<p>Savvy Worker Inc., 7445 West Argyle Street, Harwood Heights, Illinois, USA 60706 (Illinois filing number 72245318) (&ldquo;we&rdquo;, &ldquo;us&rdquo;) is the data controller for the personal data described in this policy. Contact: <a href="mailto:marcin.ufniarz@savvyworker.com">marcin.ufniarz@savvyworker.com</a>.</p>
<p>We provide a web application for dairy ration formulation and feeding management (the &ldquo;Service&rdquo;). This policy explains what personal data we process, why, for how long, and what rights you have.</p>

<h2>1. Data we collect</h2>
<table>
<thead><tr><th>Category</th><th>Examples</th><th>Source</th></tr></thead>
<tbody>
<tr><td>Account data</td><td>Name, email address, role, language, authentication identifiers</td><td>You, on registration or first sign-in</td></tr>
<tr><td>Farm data</td><td>Farm name, herd groups, head counts, recipes, feed library, targets, inventory, loads, IOFC snapshots, scenarios</td><td>You and your team, while using the Service</td></tr>
<tr><td>Billing data</td><td>Subscription plan, Stripe customer and subscription IDs, invoices, payment status</td><td>Stripe, on your subscription</td></tr>
<tr><td>Usage and technical data</td><td>IP address, device/browser information, pages visited, feature events, signup and trial events</td><td>Automatically when you use the Service</td></tr>
<tr><td>Communications</td><td>Emails you send to support, trial and onboarding email interactions</td><td>You and our email provider</td></tr>
<tr><td>Trial and abuse-prevention data</td><td>Trial start date, hashed normalised email, signup attempts</td><td>Automatically on trial signup</td></tr>
</tbody></table>
<p>We do not intentionally collect special-category data (health, biometrics, etc.). The Service is for business users; do not upload third-party personal data unless permitted.</p>

<h2>2. Purposes and legal bases</h2>
<table>
<thead><tr><th>Purpose</th><th>Legal basis (GDPR Art. 6)</th></tr></thead>
<tbody>
<tr><td>Providing the Service, managing accounts and farm memberships</td><td>Performance of a contract</td></tr>
<tr><td>Trial administration, onboarding, trial-expiry handling</td><td>Performance of a contract / legitimate interests</td></tr>
<tr><td>Billing, invoicing, tax and accounting</td><td>Performance of a contract / legal obligation</td></tr>
<tr><td>Security, abuse prevention, trial-abuse cooldown</td><td>Legitimate interests</td></tr>
<tr><td>Service improvement, aggregated usage analytics</td><td>Legitimate interests (or consent, where required)</td></tr>
<tr><td>Transactional emails (trial, billing, invitations, security)</td><td>Performance of a contract / legitimate interests</td></tr>
<tr><td>Marketing emails, where sent</td><td>Consent, where required</td></tr>
<tr><td>Responding to rights requests and legal claims</td><td>Legal obligation / legitimate interests</td></tr>
</tbody></table>
<p>Where we rely on consent, you can withdraw it at any time without affecting prior processing.</p>

<h2>3. Controller and processor roles</h2>
<p>We act as controller for account, billing, website, marketing and usage data. For farm content you upload (feeds, recipes, groups, loads, etc.), you or your farm are controller and we act as processor under our Data Processing Agreement (the &ldquo;DPA&rdquo;). If farm content includes personal data of staff or feeders, you are responsible for a lawful basis to share it with us. A copy of the DPA is available in the app or on request.</p>

<h2>4. Sharing and processors</h2>
<p>We share personal data with Google Firebase / Google Cloud (hosting, authentication, database, storage); Stripe (payments, subscriptions, invoicing); and Resend (transactional email). We do not currently use a third-party analytics provider. We may also share with professional advisers where necessary and with authorities where required by law. A current sub-processor list is in the DPA. We do not sell personal data.</p>

<h2>5. International transfers</h2>
<p>Some providers may process data outside the European Economic Area. Where they do, we rely on the European Commission&rsquo;s Standard Contractual Clauses (Commission Implementing Decision (EU) 2021/915 or the applicable controller-to-processor set), with supplementary measures where required. You can request a copy.</p>

<h2>6. Retention</h2>
<p>We retain data for as long as your account is active and for the periods below:</p>
<ul>
<li>Account and farm data: while the account or farm exists, and for 24 months after closure or dormancy.</li>
<li>Billing and tax records: for the period required by applicable tax and accounting law.</li>
<li>Trial data: while the trial and any grace/dormant period lasts, then for 24 months.</li>
<li>Trial abuse-prevention data (hashed email): 90 days from trial start.</li>
<li>Support communications: 36 months after the ticket closes.</li>
<li>Analytics and usage events: 26 months.</li>
<li>Backups: 90 days, after which they are overwritten.</li>
</ul>
<p>Where a legal obligation or legal claim requires longer retention, we keep the relevant data for that period.</p>

<h2>7. Security</h2>
<p>We use technical and organisational measures appropriate to the risk, including access controls, role-based permissions, encryption in transit, logging and vendor security reviews. No method of transmission or storage is completely secure. If we become aware of a personal data breach likely to result in a high risk to you, we will notify you and the competent supervisory authority as required.</p>

<h2>8. Your rights</h2>
<p>Under the GDPR you have rights to access, rectification, erasure, restriction, objection, portability and withdrawal of consent where applicable; you can lodge a complaint with your supervisory authority (for users in Italy, the Garante per la protezione dei dati personali, www.garanteprivacy.it). Email <a href="mailto:marcin.ufniarz@savvyworker.com">marcin.ufniarz@savvyworker.com</a>; we respond within one month, extendable by two further months where necessary. Where we act as processor for farm content, requests should go to the farm controller; we assist as required by the DPA.</p>

<h2>9. Cookies</h2>
<p>We use only strictly necessary session/authentication storage to operate the Service. We do not currently use non-essential cookies or third-party analytics. Where a future feature requires consent for analytics or similar technologies, we will ask before setting them, and you can change your choices at any time.</p>

<h2>10. Children</h2>
<p>The Service is intended for business users and is not directed at children. We do not knowingly collect personal data from children.</p>

<h2>11. Changes</h2>
<p>We may update this policy. We will post the new version and, where material, notify account owners by email or in-app.</p>
<p><strong>Contact:</strong> <a href="mailto:marcin.ufniarz@savvyworker.com">marcin.ufniarz@savvyworker.com</a></p>
`;

const terms = `
<p><strong>Last updated:</strong> 27 December 2026</p>
<p>These Terms govern use of the Service by a business customer (&ldquo;Customer&rdquo;, &ldquo;you&rdquo;). By creating an account or using the Service you agree to these Terms.</p>

<h2>1. Who we are</h2>
<p>The Service is provided by Savvy Worker Inc., 7445 West Argyle Street, Harwood Heights, Illinois, USA 60706 (Illinois filing number 72245318) (&ldquo;we&rdquo;, &ldquo;us&rdquo;).</p>

<h2>2. Business use only</h2>
<p>The Service is for businesses, farms and professional users acting in the course of business or profession. If you are a consumer, these Terms do not apply and you should not use the Service.</p>

<h2>3. The Service</h2>
<p>We provide a web application for dairy ration formulation, feed library management, target ranges, scenarios, inventory, loading records, accuracy reporting and IOFC, on a subscription or trial basis as described in the Service or in an order form.</p>

<h2>4. Accounts and members</h2>
<p>The Customer is responsible for its account, the accuracy of information it provides and the acts of its members. Members must be authorised and credentials kept secure. The Customer is responsible for invitations, roles and removing access.</p>

<h2>5. Free trial</h2>
<p>We may offer a free trial for the period stated at signup. A trial is provided &ldquo;as is&rdquo; for evaluation. At the end it may become read-only for a grace period and then dormant, as described in the Privacy Policy. We may change or withdraw a trial offer at any time. Unless the Customer expressly converts to a paid plan, no subscription fee is charged.</p>

<h2>6. Fees and billing</h2>
<p>Paid plans are billed in advance through Stripe. Fees exclude VAT and other taxes, added where applicable. Subscriptions renew automatically unless cancelled before renewal. We may change prices on renewal by giving notice.</p>

<h2>7. Customer content and ownership</h2>
<p>The Customer retains ownership of farm data it uploads and grants us a limited licence to host, process and transmit that data solely to provide the Service and as described in the DPA. We do not use farm content for marketing or to train third-party models without permission.</p>

<h2>8. Data protection</h2>
<p>The DPA applies to our processing of farm content on the Customer&rsquo;s behalf. The Privacy Policy applies to our controller processing.</p>

<h2>9. Acceptable use</h2>
<p>The Customer must not: (a) use the Service unlawfully; (b) upload malicious code; (c) attempt to access another farm&rsquo;s data; (d) reverse engineer except as permitted by law; (e) resell or sublicense without written consent; (f) use the Service to build a competing product; (g) overload or disrupt the Service.</p>

<h2>10. Suspension and termination</h2>
<p>We may suspend or terminate for material breach, non-payment, or use creating risk to other customers or us. On termination the Customer may export its data within 30 days; after that data is handled under the Privacy Policy.</p>

<h2>11. Intellectual property</h2>
<p>We and our licensors own the Service, including software, documentation and templates. The Customer receives a non-exclusive, non-transferable right to use the Service during the subscription term.</p>

<h2>12. Warranties</h2>
<p>The Service is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;. We do not warrant uninterrupted, error-free or fit-for-purpose operation. Nothing excludes warranties that cannot be excluded under applicable law.</p>

<h2>13. Limitation of liability</h2>
<p>To the maximum extent permitted by law, our aggregate liability arising out of or relating to the Service is limited to the fees paid by the Customer in the 12 months preceding the event. We are not liable for indirect, incidental, special or consequential damages, or loss of profit, revenue, data or goodwill. These limits do not apply to wilful misconduct, gross negligence, or liability that cannot be limited by law.</p>

<h2>14. Indemnity</h2>
<p>Each party will indemnify the other against third-party claims to the extent caused by the indemnifying party&rsquo;s breach of these Terms or applicable law.</p>

<h2>15. Confidentiality</h2>
<p>Each party keeps the other&rsquo;s confidential information confidential and uses it only to perform or receive the Service.</p>

<h2>16. Force majeure</h2>
<p>Neither party is liable for delay or failure caused by events beyond its reasonable control.</p>

<h2>17. Governing law and disputes</h2>
<p>These Terms are governed by the laws of the State of Illinois, USA, without regard to its conflict-of-law rules. The state and federal courts located in Cook County, Illinois have exclusive jurisdiction, subject to mandatory rules. The GDPR and other applicable data-protection laws apply to the processing of EU/EEA personal data regardless of this choice of law.</p>

<h2>18. Changes</h2>
<p>We may update these Terms. Material changes will be notified by email or in-app before they take effect. Continued use after the effective date means acceptance.</p>

<h2>19. General</h2>
<p>If any provision is unenforceable the rest remains in effect. These Terms, the DPA and the order form are the entire agreement.</p>
`;

const dpa = `
<p>This DPA forms part of the agreement between the Customer (controller) and Savvy Worker Inc. (processor) for processing personal data in connection with the Service.</p>

<h2>1. Roles and scope</h2>
<p>1.1 The Customer is controller of the farm content it uploads, including personal data of staff, feeders or other individuals recorded there.</p>
<p>1.2 We are processor for that farm content, processing only on the Customer&rsquo;s documented instructions and only to provide the Service.</p>
<p>1.3 Subject matter, duration, nature, purpose and data types are in <strong>Annex 1</strong>.</p>
<p>1.4 We are not responsible for the lawfulness of the Customer&rsquo;s instructions or its own controller obligations.</p>

<h2>2. Instructions</h2>
<p>2.1 We process personal data only on the Customer&rsquo;s instructions, including regarding transfers, unless required by law.</p>
<p>2.2 If we believe an instruction infringes the GDPR, we inform the Customer without undue delay.</p>

<h2>3. Confidentiality</h2>
<p>3.1 Authorised personnel are bound by confidentiality and receive appropriate training.</p>
<p>3.2 Access is limited to personnel who need it to provide the Service.</p>

<h2>4. Security</h2>
<p>4.1 We implement the technical and organisational measures in <strong>Annex 3</strong>, taking into account state of the art, costs, and the nature, scope, context and purposes of processing.</p>
<p>4.2 We assist the Customer with Articles 32&ndash;36 GDPR, taking account of information available to us.</p>

<h2>5. Sub-processors</h2>
<p>5.1 The Customer authorises the sub-processors listed in <strong>Annex 2</strong>.</p>
<p>5.2 We notify the Customer of intended changes, giving an opportunity to object.</p>
<p>5.3 We impose equivalent data-protection obligations on sub-processors.</p>
<p>5.4 We remain liable for acts and omissions of sub-processors.</p>

<h2>6. Data subject rights</h2>
<p>6.1 We assist the Customer in responding to access, rectification, erasure, restriction, portability and objection requests.</p>
<p>6.2 Where a data subject contacts us directly about farm content, we redirect the request to the Customer unless instructed otherwise.</p>

<h2>7. Personal data breaches</h2>
<p>7.1 We notify the Customer without undue delay after becoming aware of a personal data breach affecting farm content.</p>
<p>7.2 The notice includes the information required by Article 33(3) GDPR, to the extent known.</p>
<p>7.3 We cooperate in investigating and mitigating the breach.</p>

<h2>8. Return and deletion</h2>
<p>8.1 On termination, at the Customer&rsquo;s choice, we return or delete farm content, subject to retention periods in the Retention Policy and legal obligations.</p>
<p>8.2 Where deletion is required, we certify deletion on request.</p>

<h2>9. Audits and assistance</h2>
<p>9.1 We make available information necessary to demonstrate compliance and allow audits or inspections by the Customer or an independent auditor, subject to reasonable notice and confidentiality.</p>
<p>9.2 We assist with data protection impact assessments and prior consultations, to the extent reasonably required.</p>

<h2>10. International transfers</h2>
<p>10.1 Where personal data is transferred outside the EEA, we rely on an adequacy decision or the European Commission&rsquo;s Standard Contractual Clauses (Commission Implementing Decision (EU) 2021/915, or the applicable controller-to-processor set), with supplementary measures where required.</p>
<p>10.2 The Customer may request a copy of the relevant clauses and transfer impact assessment.</p>

<h2>11. Liability</h2>
<p>11.1 Each party is liable for its own breaches of this DPA, in accordance with the agreement and applicable law.</p>
<p>11.2 Nothing in this DPA limits liability that cannot be limited under the GDPR (including Article 82) or other applicable data-protection law.</p>

<h2>12. Term</h2>
<p>12.1 This DPA remains in force for as long as we process farm content for the Customer, and thereafter for as long as required by applicable law.</p>

<h3>Annex 1 &mdash; Details of processing</h3>
<table>
<thead><tr><th>Item</th><th>Description</th></tr></thead>
<tbody>
<tr><td>Subject matter</td><td>Provision of the RationProfit web application</td></tr>
<tr><td>Duration</td><td>The subscription or trial term and the retention period</td></tr>
<tr><td>Nature and purpose</td><td>Hosting, storage, computation, display, export and backup of farm data</td></tr>
<tr><td>Categories of data subjects</td><td>Customer personnel, feeders, consultants and any individuals named in farm data</td></tr>
<tr><td>Categories of personal data</td><td>Names, email addresses, roles, feeder names and operational farm records</td></tr>
<tr><td>Special categories</td><td>Not intentionally processed</td></tr>
<tr><td>Frequency</td><td>Continuous for the subscription term</td></tr>
</tbody></table>

<h3>Annex 2 &mdash; Sub-processors</h3>
<table>
<thead><tr><th>Sub-processor</th><th>Service</th><th>Location</th><th>Transfer safeguard</th></tr></thead>
<tbody>
<tr><td>Google Cloud / Firebase</td><td>Hosting, authentication, database, storage</td><td>EU/US</td><td>Standard Contractual Clauses</td></tr>
<tr><td>Stripe</td><td>Payments and subscription management</td><td>US</td><td>Standard Contractual Clauses</td></tr>
<tr><td>Resend</td><td>Transactional email</td><td>US</td><td>Standard Contractual Clauses</td></tr>
</tbody></table>

<h3>Annex 3 &mdash; Technical and organisational measures</h3>
<ul>
<li>Role-based access control and least-privilege administration</li>
<li>Encryption in transit (TLS)</li>
<li>Encryption at rest where available</li>
<li>Audit logging of administrative access</li>
<li>Regular backups and restore testing</li>
<li>Vulnerability management and dependency updates</li>
<li>Incident response procedure</li>
<li>Vendor security review for sub-processors</li>
<li>Staff confidentiality and training</li>
</ul>
`;

const retention = `
<p>This policy explains how long we keep personal data and how we delete it. A customer-facing summary of the retention periods is in the Privacy Policy.</p>

<h2>1. Retention schedule</h2>
<table>
<thead><tr><th>Data category</th><th>Retention period</th><th>Reason</th></tr></thead>
<tbody>
<tr><td>Account data (name, email, role)</td><td>While the account is active, plus 24 months after closure</td><td>Contract, dispute resolution</td></tr>
<tr><td>Farm operational data (feeds, recipes, groups, loads, inventory, targets, IOFC, scenarios)</td><td>While the account is active; 24 months after closure or dormancy</td><td>Contract</td></tr>
<tr><td>Trial data (trial start, trial events, sample data)</td><td>For the trial and any grace/dormant period, then 24 months</td><td>Contract, abuse prevention</td></tr>
<tr><td>Billing and tax records</td><td>For the period required by applicable law</td><td>Legal obligation</td></tr>
<tr><td>Support communications</td><td>36 months after the ticket closes</td><td>Dispute resolution</td></tr>
<tr><td>Analytics and usage events</td><td>26 months</td><td>Service improvement</td></tr>
<tr><td>Trial abuse-prevention data (hashed email)</td><td>90 days from trial start, matching the cooldown</td><td>Legitimate interest</td></tr>
<tr><td>Backups</td><td>90 days, then overwritten</td><td>Resilience</td></tr>
<tr><td>Legal holds</td><td>Until the hold is released</td><td>Legal obligation</td></tr>
</tbody></table>

<h2>2. Dormant and abandoned accounts</h2>
<p>A trial that expires becomes read-only for 30 days and then dormant. Dormant account data is retained for 24 months after dormancy, after which it is deleted or anonymised, unless a residual purpose or a legal obligation justifies longer retention.</p>

<h2>3. Deletion requests</h2>
<p>A data subject may request deletion at <a href="mailto:marcin.ufniarz@savvyworker.com">marcin.ufniarz@savvyworker.com</a>. We verify identity, run the deletion across production systems and backups, and respond within one month. Where a legal retention obligation applies, we delete what can be deleted and restrict the rest.</p>

<h2>4. Legal holds</h2>
<p>If litigation, a regulatory investigation or a legal obligation requires retention, we suspend deletion for the relevant data until the hold is released.</p>

<h2>5. Backups</h2>
<p>Backups are retained for the backup cycle and then overwritten. Deletion from backups is achieved by natural rotation; a restore is not used to reintroduce deleted data beyond the restoration purpose.</p>
`;

export const LEGAL_DOCS: Record<string, LegalDoc> = {
  privacy: { slug: 'privacy', title: 'Privacy Policy', html: privacy },
  terms: { slug: 'terms', title: 'Terms of Service', html: terms },
  dpa: { slug: 'dpa', title: 'Data Processing Agreement', html: dpa },
  retention: { slug: 'retention', title: 'Data Retention Policy', html: retention },
};
