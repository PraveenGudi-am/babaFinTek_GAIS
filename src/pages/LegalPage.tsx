import { ArrowLeft, Mail, ShieldCheck } from 'lucide-react';
import { LEGAL_CONFIG } from '../lib/legal';
import type { RoutePath } from '../components/Layout';

export type LegalDoc = 'privacy' | 'terms' | 'imprint';

type LegalPageProps = {
  doc: LegalDoc;
  onNavigate: (path: RoutePath) => void;
};

const DOC_TABS: { id: LegalDoc; path: RoutePath; label: string }[] = [
  { id: 'privacy', path: '/privacy', label: 'Privacy Policy' },
  { id: 'terms', path: '/terms', label: 'Terms & Disclosures' },
  { id: 'imprint', path: '/imprint', label: 'Impressum / Contact' },
];

export function LegalPage({ doc, onNavigate }: LegalPageProps) {
  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-10 md:py-14">
      <button
        type="button"
        onClick={() => onNavigate('/')}
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to home</span>
      </button>

      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-4 mb-8">
        {DOC_TABS.map((tab) => {
          const active = tab.id === doc;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.path)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-accent text-white'
                  : 'border border-line bg-surface text-muted hover:text-ink hover:bg-surface-alt'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {doc === 'privacy' && <PrivacyContent />}
      {doc === 'terms' && <TermsContent />}
      {doc === 'imprint' && <ImprintContent />}
    </div>
  );
}

function SectionHeading({ children }: { children: string }) {
  return <h2 className="font-display text-xl font-medium text-ink mt-8 mb-2.5">{children}</h2>;
}

function PrivacyContent() {
  return (
    <article className="space-y-4 text-sm leading-relaxed text-muted">
      <header className="pb-6 border-b border-line">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent mb-2">
          <ShieldCheck className="w-4 h-4" />
          <span>Version {LEGAL_CONFIG.consentVersion} · Updated {LEGAL_CONFIG.lastUpdated}</span>
        </div>
        <h1 className="font-display text-3xl md:text-4xl font-medium tracking-tight text-ink">
          Privacy Policy
        </h1>
        <p className="mt-2 text-sm text-muted">
          No spam, no ad trackers, no third-party font CDNs, and we never sell or share your email address.
          This policy explains how {LEGAL_CONFIG.brandName} handles personal data for visitors and members
          across the European Union / EEA, India, and the United States.
        </p>
      </header>

      <SectionHeading>1. Data Controller</SectionHeading>
      <p>
        {LEGAL_CONFIG.operatorName}<br />
        {LEGAL_CONFIG.postalAddress}<br />
        Privacy contact: <span className="font-mono text-ink">{LEGAL_CONFIG.contactEmail}</span>
      </p>

      <SectionHeading>2. What data we collect and why</SectionHeading>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>
          <strong className="text-ink">Account details:</strong> Your name (optional), email address, authentication
          provider, email verification status, account status, and consent timestamp/version (18+ confirmation and
          acceptance of these policies).
        </li>
        <li>
          <strong className="text-ink">Authentication credentials:</strong> Passwords are never stored in plain text;
          they are hashed with PBKDF2-SHA256 and unique random salts. Optional passkeys store only public keys (no
          biometric data ever leaves your device).
        </li>
        <li>
          <strong className="text-ink">Security &amp; audit logs:</strong> Minimal event records for account creation,
          email verification, password changes, account deletion (email anonymized), and administrator actions.
        </li>
        <li>
          <strong className="text-ink">Transient tokens:</strong> Session cookies, single-use password reset hashes,
          email OTP/magic-link hashes, and email verification hashes.
        </li>
      </ul>

      <SectionHeading>3. Cookies &amp; browser storage (No tracking · TDDDG § 25)</SectionHeading>
      <p>
        We only use strictly necessary storage to provide the service you expressly requested (exempt from consent
        under German TDDDG § 25(2))—no advertising pixels, no Google Analytics/GA4, and no cross-site profiling:
      </p>
      <ul className="list-disc pl-5 space-y-1.5">
        <li><span className="font-mono text-ink">bf_sid</span> — HttpOnly, Secure, SameSite=Lax session cookie (keeps you signed in).</li>
        <li><span className="font-mono text-ink">bf_state / bf_g_pkce / bf_apple_nonce</span> — Short-lived CSRF/PKCE cookies used only during OAuth sign-in.</li>
        <li><span className="font-mono text-ink">bf_theme</span> — Local preference for light or dark mode (clearable in Account &amp; privacy or browser settings).</li>
        <li><span className="font-mono text-ink">bf_ny2027_seen</span> — Session preference remembering if you dismissed the New Year 2027 greeting.</li>
      </ul>
      <p>
        No guest data is automatically imported into your account when you sign in on a shared device. Fonts are
        self-hosted directly from this site so your IP address is not sent to Google Fonts or any external typography CDN.
      </p>

      <SectionHeading>4. Legal bases (EU GDPR Art. 6)</SectionHeading>
      <ul className="list-disc pl-5 space-y-1.5">
        <li><strong className="text-ink">Contract performance (Art. 6(1)(b)):</strong> Creating and securing your account and displaying research ideas.</li>
        <li><strong className="text-ink">Legitimate interest (Art. 6(1)(f)):</strong> Preventing abuse, rate limiting, and keeping audit logs for platform integrity.</li>
        <li><strong className="text-ink">Consent (Art. 6(1)(a)):</strong> Recorded at signup alongside your 18+ confirmation.</li>
      </ul>

      <SectionHeading>5. Service providers (Sub-processors) &amp; international transfers</SectionHeading>
      <div className="rounded-lg border border-line bg-surface overflow-x-auto my-3">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b border-line bg-surface-alt/60 text-left font-semibold text-ink">
              <th className="py-2.5 px-3">Provider</th>
              <th className="py-2.5 px-3">Purpose</th>
              <th className="py-2.5 px-3">Processing region</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {LEGAL_CONFIG.subProcessors.map((sp) => (
              <tr key={sp.name}>
                <td className="py-2.5 px-3 font-medium text-ink whitespace-nowrap">{sp.name}</td>
                <td className="py-2.5 px-3">{sp.role}</td>
                <td className="py-2.5 px-3 whitespace-nowrap">{sp.region}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        We do not sell, rent, or trade personal data. Where infrastructure processes data outside your home country,
        transfers rely on TLS encryption and the providers&apos; Data Processing Agreements / Standard Contractual Clauses.
      </p>

      <SectionHeading>6. Data retention</SectionHeading>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>Active account profiles and passkey public keys are retained until you delete them or delete your account.</li>
        <li>Session tokens expire automatically (up to 30 days) and are pruned by scheduled maintenance.</li>
        <li>Password reset links expire in 30 minutes, OTP/magic links in 15 minutes, email verification links in 24 hours, and WebAuthn challenges in 5 minutes; expired records are purged automatically.</li>
        <li>IP-based rate-limit counters exist only in temporary Worker memory (10–15 minute windows) and are never written to our database.</li>
        <li>Security audit logs are retained for up to 12 months and automatically pruned thereafter.</li>
        <li>When you delete your account, your profile, sessions, passkeys, WebAuthn challenges, and transient tokens are immediately removed, and your email/ID references in prior audit logs are anonymized to <span className="font-mono text-ink">deleted-user</span>.</li>
      </ul>

      <SectionHeading>7. Your rights (EU GDPR, India DPDP Act 2023, USA CCPA/CPRA)</SectionHeading>
      <p>
        Signed-in members can exercise core privacy rights immediately from <strong className="text-ink">Account</strong> in the footer:
      </p>
      <ul className="list-disc pl-5 space-y-1.5">
        <li><strong className="text-ink">Access &amp; Portability:</strong> Download a JSON copy of your profile, consent record, and registered passkeys.</li>
        <li><strong className="text-ink">Erasure:</strong> Permanently delete your account and revoke all active sessions immediately.</li>
        <li><strong className="text-ink">Security control:</strong> Change your password or sign out of all other devices at any time.</li>
        <li><strong className="text-ink">Rectification &amp; Objection:</strong> Email <span className="font-mono text-ink">{LEGAL_CONFIG.contactEmail}</span>.</li>
        <li><strong className="text-ink">USA (California CCPA/CPRA):</strong> We do not &quot;sell&quot; or &quot;share&quot; personal information for cross-context behavioral advertising, and we do not discriminate against users who exercise their privacy rights.</li>
        <li><strong className="text-ink">India (DPDP Act 2023):</strong> You may withdraw consent, request correction or erasure, or raise a grievance with our Grievance Officer below.</li>
        <li><strong className="text-ink">EU/EEA Supervisory Authority:</strong> You have the right to lodge a complaint with your local data protection authority (e.g., BfDI or your state authority in Germany).</li>
      </ul>

      <SectionHeading>8. Children (18+ only)</SectionHeading>
      <p>
        {LEGAL_CONFIG.brandName} is intended exclusively for adults aged 18 and older. We do not knowingly collect data
        from anyone under 18. If you believe a minor has registered an account, email us for immediate removal.
      </p>

      <SectionHeading>9. Breach notification &amp; updates</SectionHeading>
      <p>
        If a personal data breach occurs that poses a risk to your rights, we will investigate promptly and notify
        affected users and relevant authorities within applicable statutory timelines (including GDPR Art. 33&apos;s
        72-hour window where required). Changes to this policy update the version date above.
      </p>

      <SectionHeading>10. Grievance Officer &amp; privacy contact</SectionHeading>
      <p>
        Grievance Officer (India DPDP Act 2023): <strong className="text-ink">{LEGAL_CONFIG.grievanceOfficerName}</strong><br />
        Email: <span className="font-mono text-ink">{LEGAL_CONFIG.grievanceOfficerEmail}</span> (acknowledgement within {LEGAL_CONFIG.responseSlaDays} days)<br />
        {LEGAL_CONFIG.euDpoNote}
      </p>
    </article>
  );
}

function TermsContent() {
  return (
    <article className="space-y-4 text-sm leading-relaxed text-muted">
      <header className="pb-6 border-b border-line">
        <p className="text-xs font-semibold text-accent mb-2">
          Version {LEGAL_CONFIG.consentVersion} · Updated {LEGAL_CONFIG.lastUpdated}
        </p>
        <h1 className="font-display text-3xl md:text-4xl font-medium tracking-tight text-ink">
          Terms of Service &amp; Disclosures
        </h1>
        <p className="mt-2 text-sm text-muted">
          Please read these terms carefully before creating an account or relying on any information published on{' '}
          {LEGAL_CONFIG.brandName}.
        </p>
      </header>

      <SectionHeading>1. Educational &amp; informational use only</SectionHeading>
      <p>
        {LEGAL_CONFIG.brandName} is <strong className="text-ink">not</strong> a SEBI-registered investment adviser or
        research analyst (India), <strong className="text-ink">not</strong> registered with the SEC or FINRA (USA), and{' '}
        <strong className="text-ink">not</strong> authorized by BaFin (Germany/EU). All ideas, buy ranges, targets, stop
        losses, and historical records are published strictly for educational and informational purposes and do not
        constitute personalized investment advice, a recommendation, or a solicitation to buy or sell any security.
      </p>

      <SectionHeading>2. Conflict of interest &amp; personal holdings</SectionHeading>
      <p>
        Contributors or administrators of {LEGAL_CONFIG.brandName} may personally hold, buy, or sell securities
        mentioned on this platform without prior notice. Always perform independent research and consult a licensed
        financial adviser before making investment decisions.
      </p>

      <SectionHeading>3. Market risk &amp; delayed price data</SectionHeading>
      <p>
        Investing in equities carries substantial risk, including possible loss of principal. Historical outcomes and
        hit rates do not guarantee future results. Prices shown on the site are delayed third-party reference quotes and
        may differ from live exchange execution prices; verify every figure directly with your broker or exchange.
      </p>

      <SectionHeading>4. Eligibility (18+)</SectionHeading>
      <p>
        By creating an account, you confirm that you are at least 18 years old and legally able to agree to these terms
        in your jurisdiction.
      </p>

      <SectionHeading>5. Account responsibility &amp; acceptable use</SectionHeading>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>Keep your login credentials confidential and verify your email address promptly after signup.</li>
        <li>Do not attempt to bypass rate limits, scrape content automatically, probe endpoints, or impersonate others.</li>
        <li>We may suspend or terminate accounts that violate these terms, abuse the platform, or pose a security risk.</li>
      </ul>

      <SectionHeading>6. Limitation of liability</SectionHeading>
      <p>
        We are liable without limitation for intent, gross negligence, and injury to life, body, or health, as well as
        where liability is mandatory under applicable law (including under EU and German law such as § 309 BGB).
        For simple negligence, liability is limited to foreseeable, contract-typical damages resulting from the breach
        of essential contractual duties. To the extent permitted by applicable law, {LEGAL_CONFIG.brandName} and its
        operators are not liable for investment decisions, market losses, delayed third-party quote discrepancies, or
        temporary service interruptions.
      </p>

      <SectionHeading>7. Account termination &amp; data deletion</SectionHeading>
      <p>
        You may stop using the service and permanently delete your account at any time from the{' '}
        <strong className="text-ink">Account</strong> dialog in the footer.
      </p>
    </article>
  );
}

function ImprintContent() {
  return (
    <article className="space-y-4 text-sm leading-relaxed text-muted">
      <header className="pb-6 border-b border-line">
        <p className="text-xs font-semibold text-accent mb-2">
          Legal Notice / Impressum (DDG § 5)
        </p>
        <h1 className="font-display text-3xl md:text-4xl font-medium tracking-tight text-ink">
          Impressum &amp; Contact
        </h1>
        <p className="mt-2 text-sm text-muted">
          Information pursuant to § 5 Digitale-Dienste-Gesetz (Germany / EU) and Grievance Officer notice pursuant to
          India&apos;s Digital Personal Data Protection Act, 2023.
        </p>
      </header>

      <div className="rounded-lg border border-warn/35 bg-warn-soft p-4 text-xs text-ink leading-relaxed">
        <strong>Owner action note:</strong> Replace the placeholder entity name, postal address, and Grievance Officer
        name inside <span className="font-mono">src/lib/legal.ts</span> with your real verified details before broad
        public launch.
      </div>

      <SectionHeading>Operator &amp; responsible person</SectionHeading>
      <p>
        <strong className="text-ink">{LEGAL_CONFIG.operatorName}</strong><br />
        {LEGAL_CONFIG.postalAddress}<br />
        {LEGAL_CONFIG.registrationInfo}
      </p>

      <SectionHeading>Contact</SectionHeading>
      <div className="space-y-2">
        <p className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-accent shrink-0" />
          <span>General support: <span className="font-mono text-ink">{LEGAL_CONFIG.supportEmail}</span></span>
        </p>
        <p className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-accent shrink-0" />
          <span>Privacy &amp; GDPR requests: <span className="font-mono text-ink">{LEGAL_CONFIG.contactEmail}</span></span>
        </p>
        <p className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-accent shrink-0" />
          <span>India Grievance Officer ({LEGAL_CONFIG.grievanceOfficerName}): <span className="font-mono text-ink">{LEGAL_CONFIG.grievanceOfficerEmail}</span></span>
        </p>
      </div>

      <SectionHeading>Regulatory disclaimer</SectionHeading>
      <p>
        {LEGAL_CONFIG.brandName} provides educational market research commentary only and is not a licensed investment
        adviser under SEBI (India), SEC/FINRA (USA), or BaFin (Germany/EU).
      </p>
    </article>
  );
}
