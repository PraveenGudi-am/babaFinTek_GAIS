# Technical architecture — BabaFintek Research GAIS

## Runtime topology

The application has two separate execution paths: a production Cloudflare Worker using D1 and Workers Static Assets, and an Express/Vite local preview server using seeded in-memory records. The preview environment is not intended to exercise production database migrations or authenticate production accounts.

```mermaid
flowchart TB
    B["Browser<br/>React application"] -->|Production origin| WORKER["worker/index.js<br/>HTTP router"]
    WORKER --> ASSETS["env.ASSETS<br/>Static SPA output"]
    WORKER --> GUARD["Request validation<br/>Session and route authorization"]
    GUARD --> AUTH["auth.js"]
    GUARD --> OAUTH["oauth.js"]
    GUARD --> PASS["passkeys.js"]
    GUARD --> REC["Recommendation handlers"]
    AUTH --> DBL["db.js and D1 binding"]
    OAUTH --> DBL
    PASS --> DBL
    REC --> DBL
    DBL --> D1[("D1 database")]
    AUTH --> PROVIDERS["Email / OAuth / Turnstile<br/>Configured providers"]
    OAUTH --> PROVIDERS
    REC --> MARKET["market.js<br/>Quote and lifecycle helpers"]
    MARKET --> QUOTES["Delayed market-data endpoints"]
    CRON["Cloudflare scheduled event"] --> REC
    B -.->|Local development origin| DEV["server.ts<br/>Express and Vite preview"]
    DEV --> SEED[("In-memory preview data")]
```

## Component responsibilities and data

| Component | Role |
| --- | --- |
| React SPA | Member research, history, sign-in, filters, charts and admin views |
| Worker router | Routes API and auth requests; serves assets for frontend URLs |
| Auth, OAuth and passkeys | Password/session logic, optional OTP/email, provider callbacks and WebAuthn challenge handling |
| Shared config | Request parsing, cookie helpers, origin checks, validation and in-process rate limiting |
| D1 | Users, sessions, password resets, email OTPs, passkeys, WebAuthn challenges and recommendation records |
| Market module | Symbol/exchange mapping, quote and candle retrieval, outcome/lifecycle helpers |
| Scheduled refresh | Market-group-based refresh at configured UTC cron times |
| Express preview | Local API simulation and in-memory fixtures, separate from production persistence |

## Recommendation refresh flow

```mermaid
sequenceDiagram
    participant Trigger as Admin or scheduled event
    participant Worker as Production Worker
    participant DB as D1
    participant Market as Market adapter
    participant Feed as Quote / candle provider
    Trigger->>Worker: Refresh eligible recommendations
    Worker->>DB: Load active records
    loop Each eligible record
        Worker->>Market: Obtain latest price and evaluate lifecycle
        Market->>Feed: Request quote or historical candles
        Feed-->>Market: Delayed data or unavailable result
        Market-->>Worker: Price and calculated outcome state
        Worker->>DB: Update record / archive where indicated
    end
    Worker-->>Trigger: Summary or scheduled log
```

Today this processing is sequential and uses the configured market mappings. Validate timestamp and exchange-calendar handling, horizon boundaries, quote freshness, and target/stop ordering before trusting outcomes. A value persisted as an exit or result is not proof of an executed trade.

## Security and deployment boundaries

The authoritative access boundary is the Worker, not React component visibility. Member/admin routes rely on server-side user/session and role decisions. Verify identity ownership before privilege assignment, use secure session lifecycle and explicit revocation, and test account linking and every privileged route. Optional OAuth, email and Turnstile functions depend on runtime secret configuration.

Avoid sharing a D1 database between local, staging and production instances. Before any transition from the legacy Worker, back up data and confirm migration, role model, schema compatibility and rollback. Use a single authoritative production deployment. Incrementally replace schema-on-request migration with reviewed versioned migrations.

Operational hardening includes distributed rate limiting, sensitive-data-safe logging, retry/timeout policies for data-provider calls, and tests for the recommendation lifecycle and scheduled jobs.
