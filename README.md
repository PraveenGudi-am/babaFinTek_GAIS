# BabaFintek Research

Modern React + Tailwind equity research platform hosted as a **single Cloudflare Worker** with **Workers Static Assets** and your existing **Cloudflare D1** database (`babafintek-research`).

## Architecture

- **Frontend (`src/`)**: React 19 + TypeScript + Tailwind CSS v4 (light editorial default + dark-mode toggle), Recharts analytics, interactive price-range meters, search/sector/risk filters, and a slide-over stock detail panel.
- **Production Backend (`worker/`)**: Modular Cloudflare Worker bundled automatically by Wrangler:
  - `worker/index.js` — Router for `/api/*`, `/auth/*`, `/robots.txt`, and SPA fallback via `env.ASSETS`.
  - `worker/auth.js` — PBKDF2-SHA256 email/password auth, D1 sessions, `ADMIN_EMAILS` promotion, and Google OAuth.
  - `worker/db.js` — Backward-compatible D1 schema & additive migrations (never seeds or overwrites existing rows).
  - `worker/market.js` — Yahoo Finance delayed price lookup (`.NS`/`.BO`, ready for `NASDAQ`/`NYSE`/`XETRA`), peak-high checks, and `/api/chart` daily candles.
  - `worker/config.js` — Shared headers, cookie, and JSON helpers.
- **AI Studio Preview Server (`server.ts`)**: Mirrors the exact `/api/*` contract in memory during local preview, seeded with the 3 live stocks (`DMART`, `OLECTRA`, `CAPLIPOINT`). Preview-only sign-in controls never exist inside `worker/`.

## Deploy to Cloudflare

1. Commit and push these files to `PraveenGudi-am/babafintek` (`main`).
2. In Cloudflare **Workers Builds** settings:
   - **Build command**: `npm run build`
   - **Deploy command**: `npx wrangler deploy`
   (Or run locally: `npm install && npm run build && npx wrangler deploy`.)

Existing D1 database (`babafintek-research`), `ADMIN_EMAILS`, and Google OAuth secrets (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) remain unchanged.

## Local Preview

```bash
npm install
npm run dev
```

## Long-Term Readiness

- Price and date formatters (`src/lib/format.ts`) are currency/locale-aware (`INR` default; ready for `USD` and `EUR`).
- Worker exchange lookups (`worker/market.js`) support `NSE`, `BSE`, `NASDAQ`, `NYSE`, and `XETRA`.
- Future family portfolio holdings, mutual fund NAV syncs, and insurance PDFs can be added via modular Worker routes, **Cron Triggers / Queues**, and **Cloudflare R2** without rewriting the frontend.
