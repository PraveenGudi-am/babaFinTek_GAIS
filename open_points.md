# BabaFintek Research — Open Points & Action Checklist

**Authoritative production Worker:** `damp-snow-5357` (serving `https://babafintek.com`, bound to D1 database `babafintek-research`)
**GitHub repository:** `https://github.com/PraveenGudi-am/babaFinTek_GAIS` (production branch: `main`)

---

## Priority 1 — Do First: Fix Forgot Password / Reset Password Emails

The reset-password code in the app is already built and working. It cannot deliver emails on `https://babafintek.com` yet only because **Cloudflare Workers cannot send emails directly** and no email API key (`RESEND_API_KEY`) is configured on `damp-snow-5357`.

- [ ] **Create a Resend account** (free tier: $0/month, 3,000 emails/month, 100 emails/day) at `https://resend.com` — *or choose another provider if preferred (code currently supports Resend out of the box).*
- [ ] **Verify `babafintek.com` in Resend** (`Domains` → `Add Domain` → `babafintek.com`) and copy the DNS records shown (DKIM TXT, SPF MX/TXT on `send.babafintek.com`, optional DMARC TXT).
- [ ] **Add those DNS records in Cloudflare DNS** (`Cloudflare Dashboard` → `babafintek.com` → `DNS` → `Records`). Keep Proxy status as **DNS only** (grey cloud) for all MX/TXT email records.
- [ ] **Wait for `babafintek.com` to show `Verified`** in Resend.
- [ ] **Create a Resend API Key** (`API Keys` → `Create API Key`, permission: `Sending access`, domain: `babafintek.com`) and copy the `re_...` key.
- [ ] **Add Worker Secrets on `damp-snow-5357`** (`Cloudflare Dashboard` → `Workers & Pages` → `damp-snow-5357` → `Settings` → `Variables and Secrets`):
  - `RESEND_API_KEY` (Type: **Secret**) = your `re_...` key
  - `EMAIL_FROM` (Type: **Secret** or **Text**) = `BabaFintek Research <no-reply@babafintek.com>`
- [ ] **Confirm `APP_URL`** is set to `https://babafintek.com` (already defined in `wrangler.toml`).
- [ ] **Redeploy `damp-snow-5357`** and test `https://babafintek.com/forgot-password` using a real account email (check spam folder too).
- [ ] **Verify delivery in logs** (`Workers & Pages` → `damp-snow-5357` → `Observability / Logs`). You should no longer see `reason=not_configured`.

> **Bonus:** Completing Priority 1 automatically enables **Passwordless Magic Link & 6-digit Email OTP** on the Sign In page too (especially helpful for EU providers like `gmx.de`, `t-online.de`, and `web.de`).

> **EU/GDPR alternative (optional):** If you later prefer an EU-based email provider such as Brevo instead of Resend, it was previously removed at your request and remains an open decision.

---

## Priority 2 — Cloudflare & Deployment Hygiene

- [ ] **Confirm single authoritative Worker:** Verify `babafintek.com` custom domain and all 3 weekday market-refresh cron triggers (`15 10 * * MON-FRI`, `45 16 * * MON-FRI`, `15 21 * * MON-FRI`) are owned **only** by `damp-snow-5357` (per `wrangler.toml` and `README.md`).
- [ ] **Remove/disconnect duplicate Workers:** Ensure any old/duplicate Worker (such as `babafintek-gais`) is disconnected from `PraveenGudi-am/babaFinTek_GAIS` so pushes do not trigger duplicate builds or duplicate cron runs.
- [ ] **Verify Cloudflare Workers Builds settings on `damp-snow-5357`:**
  - Build command: `npm run build`
  - Deploy command: `npx wrangler deploy`
  - Production branch: `main`
  - Disable preview-branch deploys unless a separate staging D1 database is provisioned.
- [ ] **Verify Cloudflare account access:** Confirm which email/account owns the Cloudflare dashboard containing `damp-snow-5357` and add `gudi.praveen@gmail.com` as a member/administrator if you cannot see it under that login.
- [ ] **Confirm `ADMIN_EMAILS`:** `avinashbarai@gmail.com,gudi.praveen@gmail.com` is set in `wrangler.toml`.

---

## Priority 3 — Authentication & Security Setup (Optional / Recommended)

- [ ] **Test Passkeys on live site (`https://babafintek.com`):** Sign in on the live domain (not inside the AI Studio preview iframe), click **Passkeys** in the footer, and register Face ID / Touch ID / Windows Hello.
- [ ] **Enable Cloudflare Turnstile (free bot protection):**
  - Create a Turnstile widget in Cloudflare Dashboard for hostname `babafintek.com`.
  - Add public `TURNSTILE_SITE_KEY` as a **Variable** (or uncomment in `wrangler.toml`).
  - Add `TURNSTILE_SECRET_KEY` as a **Secret** on `damp-snow-5357`.
- [ ] **Optional — End-user Google Sign-In (free):**
  - In Google Cloud Console, create an OAuth 2.0 Web Client with Authorized Redirect URI: `https://babafintek.com/auth/google/callback`.
  - Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as Secrets on `damp-snow-5357`.
  - *(Note: This is only for website visitors/members signing into `babafintek.com`, not your Cloudflare/GitHub login.)*
- [ ] **Optional — End-user Microsoft Sign-In (free):**
  - In Microsoft Entra ID, register an app with Redirect URI: `https://babafintek.com/auth/microsoft/callback`.
  - Add `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` (Secrets), and optional `MICROSOFT_TENANT` (`common`).
- [ ] **Optional — End-user Apple Sign-In ($99/yr Apple Developer account):**
  - Create a Services ID and `.p8` key with Return URL: `https://babafintek.com/auth/apple/callback`.
  - Add `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, and `APPLE_PRIVATE_KEY` as Secrets on `damp-snow-5357`.

---

## Priority 4 — Team Workflow & Collaboration

- [ ] **GitHub push/pull handshake with Avinash:** Continue coordinating manual pulls/pushes on the single repo `https://github.com/PraveenGudi-am/babaFinTek_GAIS` (`main` branch) so neither collaborator overwrites the other's changes.
- [ ] **AI Studio collaborator access:** Confirm Avinash's repo/workspace workflow matches the shared repo setup (note: AI Studio GitHub export binds to the account's own repository unless pushing via standard Git locally).

---

## Priority 5 — Production Hardening & Release Readiness

*(Tracked from `README.md` and `docs/architecture.md`)*

- [ ] **Isolated staging D1 database:** Create a separate D1 database for staging/preview testing so preview builds never touch production `babafintek-research`.
- [ ] **Versioned D1 migrations & backups:** Move gradually from schema-on-request (`ensureSchema`) to versioned migrations, and take D1 backups before any major schema change or legacy Worker migration.
- [ ] **Auth & authorization audit:** Review and test verified-identity enforcement, OAuth account linking rules, role revocation, and admin/member access checks on every API route.
- [ ] **Distributed rate limiting:** Move beyond in-memory per-isolate rate limiting (e.g., Cloudflare Rate Limiting rules / KV / Durable Object) for production scale.
- [ ] **Market data & recommendation lifecycle validation:** Validate quote freshness, exchange-calendar handling, horizon boundaries, target/stop-loss ordering, and auditable archive outcomes across NSE/BSE, NYSE/NASDAQ, and XETRA.
- [ ] **Cron & provider quota verification:** Monitor scheduled refresh logs, retries, timeouts, and Yahoo Finance usage terms.
- [ ] **Legal, privacy & compliance:** Confirm disclaimers, privacy policy (especially for EU/GDPR users), monitoring/alerting, and rollback procedure before broad public launch.
