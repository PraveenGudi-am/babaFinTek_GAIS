# BabaFintek Research — Open Points & Action Checklist

**Authoritative production Worker:** `damp-snow-5357` (serving `https://babafintek.com`, bound to D1 database `babafintek-research`)
**GitHub repository:** `https://github.com/PraveenGudi-am/babaFinTek_GAIS` (production branch: `main`)

## Flagged Uploaded Document (`BavariaLearn-review_6c396a48.md`)

> **Important mismatch flagged:** The file uploaded at `public/assets/aistudio/BavariaLearn-review_6c396a48.md` (dated 1 January 2027) is a legal/compliance review for a **different project — `BavariaLearn.de` (`Exam_generation`, operator Ashwini Deshpande)**, not **BabaFintek Research (`babafintek.com`)**. Please confirm whether you uploaded that file intentionally to cross-check shared German/EU rules, or if you meant to attach a different BabaFintek review (we also already have `Babafintek_OpenAI_review_820ee831.html` and `OpenAI_based_Implementation.html` in the workspace).

**What does NOT apply to BabaFintek Research (verified in codebase):**
- No Gemini API / AI generation features (`@google/genai` is not used on `babafintek.com`).
- No Google Analytics / GA4 / telemetry event tracking.
- No Google AdSense / advertising scripts or ad personalization.
- No pupil/minor uploads, school grades, or classroom data (18+ adult confirmation enforced).
- No automatic guest-to-account `localStorage` import (only `bf_theme` and `bf_ny2027_seen` are stored locally).

**Cross-cutting German/EU rules from that review that DID apply and are now implemented:**
- [x] **Complete erasure hardening (GDPR Art. 17):** Account deletion and admin user deletion now also delete `webauthn_challenges` and anonymize **all** prior `audit_logs` rows (`actor_user_id = NULL`, `actor_email = 'deleted-user'`, `target_id = 'erased'`), and scheduled cleanup prunes audit logs older than 12 months.
- [x] **Admin user table accuracy:** `/api/admin/users` on the Cloudflare Worker now returns real `active_sessions` and `passkeys_count` totals.
- [x] **German TDDDG § 25 & retention alignment:** Updated `/privacy` to cite TDDDG § 25(2) explicitly and state exact retention windows for every store (including in-memory IP rate-limit counters, 5-minute WebAuthn challenges, and 12-month audit logs).
- [x] **German BGB § 309 liability clause:** Updated `/terms` §6 to preserve unlimited liability for intent, gross negligence, and injury to life/body/health (without relying on a gift-law defence like § 599 BGB).
- [x] **Nice-to-have local storage control:** Added a **Clear device preferences** button inside **Account → Data & privacy** to remove `bf_theme` and `bf_ny2027_seen`.

---

## Completed Items (Code & Live Setup)

- [x] **Resend email delivery live on `damp-snow-5357`:** `babafintek.com` verified in Ireland (`eu-west-1`); `RESEND_API_KEY` and `EMAIL_FROM` saved as Runtime Secrets. Forgot/reset password and OTP/magic-link emails work live.
- [x] **Point 1 — Self-hosted fonts (GDPR):** Replaced Google Fonts CDN with self-hosted `@fontsource` weights (`Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`) and moved the theme boot script to `/public/theme-init.js`.
- [x] **Point 1 — Legal & compliance pages:** Added `/privacy` (EU GDPR, German TDDDG § 25, India DPDP Act 2023, USA CCPA/CPRA, cookies/storage transparency, sub-processors, retention, breach notice), `/terms` (educational disclaimer, conflict of interest, 18+ eligibility, BGB § 309-aligned liability clause), and `/imprint` (German DDG § 5 Impressum + India Grievance Officer) with footer links.
- [x] **Point 1 — Signup consent, 18+ gate & email verification:** Mandatory Privacy/Terms consent checkbox + 18+ age confirmation stored with timestamp/version (`2027-01-01`). New password signups start unverified; 24-hour single-use email verification links gate admin role promotion, and `ADMIN_EMAILS` removal revokes admin privileges on login/verify.
- [x] **Point 1 — Self-service Account & Privacy center:** Added footer **Account** modal with Change Password (revokes other devices), Download My Data (JSON), Sign Out All Other Devices, Clear Device Preferences, Permanently Delete Account (`DELETE` + current password with full cascade + anonymized audit log), and Passkeys.
- [x] **Point 1 — Auth, OAuth & header hardening:** Uniform login errors, suspended-user checks across auth methods, Google PKCE `S256`, Apple `nonce`, Microsoft explicit `email_verified === true`, strict CSP/HSTS/Permissions-Policy headers on HTML responses, `Sec-Fetch-Site: cross-site` CSRF rejection, scheduled expired-token & 12-month audit-log cleanup.
- [x] **Point 1 — Admin Users & Audit Logs:** Added **Users & audit** tab inside `/admin` (view users with session/passkey counts, suspend/activate, revoke sessions, delete user with self-guards, latest 100 audit events).
- [x] **Point 1 — Conflict-of-interest disclosure:** Added concise disclosure and delayed-data note inside the stock detail drawer.

---

## Feedback & Decisions Needed From You

- [ ] **Confirm uploaded document:** Was `BavariaLearn-review_6c396a48.md` attached intentionally for cross-checking EU/German standards, or did you mean to upload a different review for `babafintek.com`?
- [ ] **Remove unrelated uploaded file from repo?** Confirm if you want `public/assets/aistudio/BavariaLearn-review_6c396a48.md` removed before pushing to `main` (it is currently sitting inside `public/` so Vite copies it into `dist/` and makes it publicly accessible on `babafintek.com/assets/aistudio/BavariaLearn-review_6c396a48.md`!).
- [ ] **Clarify single responsible operator & roles (GDPR Art. 26 / Art. 28, DDG § 5):** Between you (`gudi.praveen@gmail.com`) and Avinash (`avinashbarai@gmail.com`), document who legally operates `babafintek.com`, owns the domain/Cloudflare account, handles privacy/GDPR requests, and acts as controller vs processor.
- [ ] **Free beta vs future paid launch (Germany/EU):** Confirm whether `babafintek.com` will stay free/educational only or ever introduce paid subscriptions. If paid plans are planned in Germany/EU, legal counsel will need to review **BGB § 312(1a) / § 327(3)**, **§ 312j** ("Zahlungspflichtig bestellen"), **§ 312k** (no-login cancellation button), **§ 355–356** (14-day withdrawal flow), **BFSG § 3** accessibility rules, and **GewO § 14** trade registration first.
- [ ] **Font licence & DPIA screening documentation:** Confirm keeping a brief record of `@fontsource` licences (SIL OFL) and whether an internal GDPR Art. 35 DPIA screening / processing register is needed before broader EU launch.
- [ ] **Note on `OpenAI_based_Implementation.html`:** This standalone doc in repo root still loads Google Fonts if opened locally in a browser, though it is **not** served in the built `dist/` app bundle. Confirm if you want it updated or left as archive documentation.

---

## Point 2 — Manual Legal, Security & Business Actions (Your Side)

### Urgent Security Follow-Up
- [ ] **Rotate the old Resend API key:** Delete the previously exposed plaintext Resend key shown in an earlier screenshot (`Resend` → `API Keys`), generate a fresh key scoped only to `Sending access` for `babafintek.com`, and update `RESEND_API_KEY` as a **Secret** on `damp-snow-5357`.

### Legal & Compliance Details
- [ ] **Fill real legal details in `src/lib/legal.ts`:** Replace the bracketed placeholders (`operatorName`, `postalAddress`, `registrationInfo`, and `grievanceOfficerName`) with your real verified entity/name, postal address, and India DPDP Act 2023 Grievance Officer before broad public launch.
- [ ] **Accept Data Processing Agreements (DPAs):**
  - Cloudflare DPA (`Cloudflare Dashboard` → `Manage Account` → `Legal / Data Processing Addendum`).
  - Resend DPA (`Resend Dashboard` / `https://resend.com/legal/dpa`).
- [ ] **Set up working email routing/aliases** for `privacy@babafintek.com`, `support@babafintek.com`, and `grievance@babafintek.com` (Cloudflare Email Routing is free) so incoming privacy/GDPR/DPDP requests reach your inbox.
- [ ] **Consult a licensed securities lawyer** (SEBI India, SEC/FINRA USA, BaFin Germany/EU) before opening broadly to the public or charging any subscription fees.

### Cloudflare Hardening & Operations
- [ ] **Add Cloudflare WAF Rate Limiting rules (free tier):** Protect `/api/auth/*` (especially `/api/auth/login`, `/api/auth/signup`, `/api/auth/forgot-password`, and `/api/auth/email-otp/request`) at the edge so limits apply globally rather than per Worker isolate.
- [ ] **Confirm single authoritative Worker & disconnect duplicates:** Ensure `damp-snow-5357` exclusively owns `babafintek.com` and the 3 weekday market-refresh cron triggers; disconnect any old duplicate Workers from `PraveenGudi-am/babaFinTek_GAIS`.
- [ ] **Enable Cloudflare Turnstile (free bot protection):** Create a widget for `babafintek.com`, set `TURNSTILE_SITE_KEY` (Variable) and `TURNSTILE_SECRET_KEY` (Secret) on `damp-snow-5357`.
- [ ] **Isolated staging D1 database & backups:** Provision a separate staging D1 DB for preview branch testing and schedule periodic backups/exports of production `babafintek-research`.
- [ ] **Verify Cloudflare Workers Builds settings on `damp-snow-5357`:** Build command `npm run build`, Deploy command `npx wrangler deploy`, Production branch `main`.
- [ ] **Verify dashboard access:** Confirm `gudi.praveen@gmail.com` has administrator access to the Cloudflare account hosting `damp-snow-5357`.

---

## Optional Future Enhancements

- [ ] **Test Passkeys on live `https://babafintek.com`:** Sign in directly on the live domain and add Face ID / Touch ID / Windows Hello from **Account → Passkeys**.
- [ ] **Optional Google / Microsoft / Apple Sign-In for visitors:**
  - Google (`https://babafintek.com/auth/google/callback`): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
  - Microsoft (`https://babafintek.com/auth/microsoft/callback`): `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, optional `MICROSOFT_TENANT`.
  - Apple (`https://babafintek.com/auth/apple/callback`, requires $99/yr Apple Developer account): `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`.
- [ ] **EU-based email provider evaluation (optional):** Resend is already configured in Ireland (`eu-west-1`). Re-evaluating Brevo or another EU provider remains optional.
- [ ] **GitHub push/pull handshake with Avinash:** Continue coordinating manual pulls/pushes on `https://github.com/PraveenGudi-am/babaFinTek_GAIS` (`main`).
- [ ] **Versioned D1 migrations & monitoring alerts:** Move gradually from `ensureSchema` to versioned SQL migrations and monitor cron refresh logs and Yahoo Finance availability.
