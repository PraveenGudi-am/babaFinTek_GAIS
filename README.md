# BabaFintek Research — GAIS

A modern equity research and recommendation platform built with React, TypeScript, Tailwind CSS and Cloudflare Workers. It provides public research education, member research views, recommendation history and an administrator workspace for maintaining records.

**Project status:** advanced MVP. Production deployment requires authentication/authorization hardening, market-data validation and complete integration testing. It is not a brokerage, order-execution or guaranteed-return service.

## Features

- Search, sector and risk filtering; price-range and interactive chart views.
- Active research ideas and archive/history with outcome tracking.
- Administrator workflow for creating and maintaining recommendations.
- Password authentication, server-side sessions, optional email OTP and recovery, passkeys, Google/Microsoft/Apple OAuth and Turnstile (provider configuration required).
- Delayed market quotes and historical candles for NSE/BSE, NASDAQ/NYSE and XETRA.
- Scheduled post-market-close refreshes configured via Cloudflare Cron Triggers.

## Technical architecture

```mermaid
flowchart LR
    U["Guest / Member / Admin<br/>Browser"] --> W["Cloudflare Worker<br/>worker/index.js"]
    W -->|SPA and assets| A["Workers Static Assets<br/>React + Tailwind + Vite build"]
    A -->|Same-origin API requests| W
    W --> AU["Authentication modules<br/>auth.js · oauth.js · passkeys.js"]
    W --> M["Market and recommendation logic<br/>market.js"]
    AU --> D["D1 access and schema<br/>db.js"]
    M --> D
    D --> DB[("Cloudflare D1")]
    AU --> O["Configured OAuth and email providers<br/>Optional Turnstile"]
    M --> Y["Yahoo Finance endpoints<br/>Delayed quote and candles"]
    CR["Cloudflare Cron Triggers"] --> W
```

[Detailed architecture](docs/architecture.md) distinguishes the production Worker from the separate in-memory preview server and covers the recommendation lifecycle.

## Local development

Use a recent Node.js LTS runtime compatible with Vite and the repository's dependencies. Bun is also available as a package manager through the committed Bun lockfile.

```bash
git clone https://github.com/PraveenGudi-am/babaFinTek_GAIS.git
cd babaFinTek_GAIS
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) or the configured preview port. The Express preview server (`server.ts`) mirrors API shapes using in-memory data. It is not a D1-backed production instance; preview data can be reset and preview sign-in is not a production authentication mechanism.

### Build and test

```bash
npm run lint
node --test tests/auth.test.mjs
npm run build
```

The lint command runs TypeScript type checking. The authentication suite uses Node's test runner and covers password hashing, OTP flows, password recovery, passkey proof/replay handling and configuration guards. Integration tests for real providers, D1 and recommendation outcomes are still required.

### Local Worker preview

```bash
npm run build
npx wrangler dev
```

Use local Wrangler storage and development-only settings/secrets. Do not point preview or staging at the production D1 database.

## Environment and production deployment

Review [.env.example](.env.example) for supported preview settings and [wrangler.toml](wrangler.toml) for Worker entry point, assets, D1 binding (DB), public variables and cron schedule. Provider secrets belong in the Worker secret store, not in Git, public variables or the browser bundle.

| Configuration | Purpose |
| --- | --- |
| APP_URL | Canonical application origin for auth callbacks and passkeys |
| ADMIN_EMAILS | Configured administrator allowlist; validate verified identity and role revocation before release |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | Google OAuth |
| MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET | Microsoft OAuth |
| APPLE_CLIENT_ID / APPLE_TEAM_ID / APPLE_KEY_ID / APPLE_PRIVATE_KEY | Apple sign-in |
| RESEND_API_KEY / EMAIL_FROM | Optional recovery and OTP email delivery |
| TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY | Optional bot protection |

Use callback paths /auth/google/callback, /auth/microsoft/callback and /auth/apple/callback on the configured host where applicable. Passkeys rely on the configured origin and relying-party ID; test on the deployment domain.

The production entry point is `worker/index.js`; Vite's output (`dist/`) is served through Workers Static Assets. The authoritative production Worker is `damp-snow-5357`, which serves `https://babafintek.com` and owns all three weekday market-refresh cron triggers. Connect only this Worker to the GAIS repository to avoid duplicate cron registrations and deployment conflicts. For a reviewed release, configure Cloudflare Workers Builds with:

- Build: `npm run build`
- Deploy: `npx wrangler deploy`
- Production branch: `main`
- Disable preview-branch deployment unless a separate preview-safe D1 database and Wrangler preview configuration are provisioned.

Local deployment equivalent:

```bash
npm run build
npx wrangler deploy
```

Deploy only after the release checklist passes and the target Worker, custom domain and D1 binding have been reviewed. The legacy babafintek implementation and GAIS have historically shared a D1 binding configuration; do not promote both to write the same production tables without an explicit migration plan, backups, compatibility checks and rollback.

## Project structure

| Path | Responsibility |
| --- | --- |
| [src/](src/) | React pages, reusable components, context and API client |
| [worker/index.js](worker/index.js) | Production routing, admin operation and scheduled refresh |
| [worker/auth.js](worker/auth.js) | Passwords, sessions, resets, OTP and Google sign-in |
| [worker/oauth.js](worker/oauth.js) | Microsoft and Apple sign-in |
| [worker/passkeys.js](worker/passkeys.js) | WebAuthn registration and authentication |
| [worker/config.js](worker/config.js) | Shared guards, cookies, response helpers and rate limiting |
| [worker/db.js](worker/db.js) | D1 schema setup, additive migrations and serialization |
| [worker/market.js](worker/market.js) | Quote lookup, candles and outcome evaluation |
| [server.ts](server.ts) | Local/AI Studio preview API and in-memory records |
| [tests/auth.test.mjs](tests/auth.test.mjs) | Automated authentication tests |
| [wrangler.toml](wrangler.toml) | Worker, assets, D1 and scheduling configuration |

## Release readiness

- [ ] Review and test verified-identity enforcement, role revocation, provider account linking and admin registration.
- [ ] Test authorization across every member/admin route and distributed rate limiting.
- [ ] Use versioned migrations and verify staging against an isolated D1 database.
- [ ] Validate market freshness, horizon boundaries, target/stop-loss ordering and auditable archive outcomes.
- [ ] Verify scheduled jobs, retries, provider quotas and data-provider usage rights.
- [ ] Confirm legal/disclaimer content, privacy, monitoring and rollback.

Market prices may be delayed or temporarily unavailable. Research records and preview data are not proof of executed trades or realised returns.

## Roadmap

Expand market-data adapters, data integrity tests and durable job handling before extending into broader portfolio, fund NAV or document workflows.

No license file is currently included.
