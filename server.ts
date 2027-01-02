import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

type RecRow = {
  id: string;
  symbol: string;
  name: string;
  sector: string;
  exchange: string;
  market: string;
  currency: string;
  buy_low: number;
  buy_high: number;
  target: number | null;
  stop_loss: number | null;
  ltp: number | null;
  day_change_pct?: number | null;
  entry_price: number | null;
  high_price: number | null;
  horizon: string;
  horizon_end: string | null;
  risk: string;
  thesis: string;
  status: 'active' | 'history';
  rec_date: string | null;
  target_date: string | null;
  outcome: 'Hit' | 'Miss' | null;
  outcome_date: string | null;
  result: 'Success' | 'Failure' | null;
  exit_price: number | null;
  exit_reason: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
};

type UserRow = {
  id: string;
  email: string;
  name: string;
  password_hash: string | null;
  provider: string;
  is_admin: boolean;
  role: 'admin' | 'member';
  email_verified: boolean;
  status: 'active' | 'suspended';
  created_at: string;
  consent_at: string | null;
  consent_version: string | null;
  adult_confirmed_at: string | null;
};

type AuditRow = {
  id: string;
  actor_user_id: string | null;
  actor_email: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: string | null;
  created_at: string;
};

// In-memory preview store mirroring the exact 3 live D1 stocks from BabaFintek Research.
const recommendations: RecRow[] = [
  {
    id: 'dmart-live-1',
    symbol: 'DMART',
    name: 'Avenue Supermarts Ltd',
    sector: 'Retailing',
    exchange: 'NSE',
    market: 'IN',
    currency: 'INR',
    buy_low: 3200,
    buy_high: 3500,
    target: 4200,
    stop_loss: 2900,
    ltp: 3430,
    entry_price: null,
    high_price: 3430,
    horizon: '6 months',
    horizon_end: '2027-06-30',
    risk: 'Moderate',
    thesis: 'Consistent store expansion, disciplined working capital, and everyday-low-price moat across tier-1 and tier-2 Indian retail markets.',
    status: 'active',
    rec_date: '2026-12-24',
    target_date: null,
    outcome: null,
    outcome_date: null,
    result: null,
    exit_price: null,
    exit_reason: null,
    closed_at: null,
    created_at: '2026-12-24T09:15:00.000Z',
    updated_at: '2026-12-26T09:15:00.000Z',
  },
  {
    id: 'olectra-live-2',
    symbol: 'OLECTRA',
    name: 'Olectra Greentech Ltd',
    sector: 'Automobiles',
    exchange: 'NSE',
    market: 'IN',
    currency: 'INR',
    buy_low: 900,
    buy_high: 1000,
    target: 1200,
    stop_loss: 800,
    ltp: 969.35,
    entry_price: null,
    high_price: 969.35,
    horizon: '6 months',
    horizon_end: '2027-06-30',
    risk: 'High',
    thesis: 'Multi-year electric bus order book backed by state transport electrification programs; monitor quarterly execution pace and receivable cycle.',
    status: 'active',
    rec_date: '2026-12-24',
    target_date: null,
    outcome: null,
    outcome_date: null,
    result: null,
    exit_price: null,
    exit_reason: null,
    closed_at: null,
    created_at: '2026-12-24T09:20:00.000Z',
    updated_at: '2026-12-26T09:20:00.000Z',
  },
  {
    id: 'caplipoint-live-3',
    symbol: 'CAPLIPOINT',
    name: 'Caplin Point Laboratories Ltd',
    sector: 'Pharma',
    exchange: 'NSE',
    market: 'IN',
    currency: 'INR',
    buy_low: 1800,
    buy_high: 2050,
    target: 2500,
    stop_loss: 1500,
    ltp: 1964,
    entry_price: 1964,
    high_price: 1964,
    horizon: '6 months',
    horizon_end: '2027-06-30',
    risk: 'Moderate',
    thesis: 'Debt-free balance sheet, strong cash conversion from emerging-market formulations, and scaling US sterile injectables pipeline.',
    status: 'active',
    rec_date: '2026-12-24',
    target_date: null,
    outcome: null,
    outcome_date: null,
    result: null,
    exit_price: null,
    exit_reason: null,
    closed_at: null,
    created_at: '2026-12-24T09:25:00.000Z',
    updated_at: '2026-12-26T09:25:00.000Z',
  },
];

const users: UserRow[] = [
  {
    id: 'preview-admin',
    email: 'admin@babafintek.com',
    name: 'Preview Admin',
    password_hash: null,
    provider: 'preview',
    is_admin: true,
    role: 'admin',
    email_verified: true,
    status: 'active',
    created_at: '2026-12-24T09:00:00.000Z',
    consent_at: '2026-12-24T09:00:00.000Z',
    consent_version: '2027-01-01',
    adult_confirmed_at: '2026-12-24T09:00:00.000Z',
  },
  {
    id: 'preview-member',
    email: 'member@babafintek.com',
    name: 'Preview Member',
    password_hash: null,
    provider: 'preview',
    is_admin: false,
    role: 'member',
    email_verified: true,
    status: 'active',
    created_at: '2026-12-24T09:05:00.000Z',
    consent_at: '2026-12-24T09:05:00.000Z',
    consent_version: '2027-01-01',
    adult_confirmed_at: '2026-12-24T09:05:00.000Z',
  },
];

const CONSENT_VERSION = '2027-01-01';
const sessions = new Map<string, string>();
const passwordResets = new Map<string, { id: string; user_id: string; token_hash: string; expires_at: string; used_at: string | null; created_at: string }>();
const emailOtps = new Map<string, { id: string; email: string; code_hash: string; token_hash: string; attempts: number; expires_at: string; used_at: string | null; created_at: string }>();
const emailVerifications = new Map<string, { id: string; user_id: string; email: string; token_hash: string; expires_at: string; used_at: string | null; created_at: string }>();
const auditLogs: AuditRow[] = [];
const previewPasskeys = new Map<string, { id: string; user_id: string; public_key_spki: string; alg: number; sign_count: number; device_name: string; created_at: string; last_used_at: string | null }>();
const previewChallenges = new Map<string, { id: string; challenge: string; user_id: string | null; purpose: 'register' | 'login'; expires_at: string; used_at: string | null }>();
const previewRateBuckets = new Map<string, { count: number; resetAt: number }>();

function recordPreviewAudit(entry: Omit<AuditRow, 'id' | 'created_at'>) {
  auditLogs.unshift({
    id: crypto.randomBytes(8).toString('hex'),
    ...entry,
    created_at: new Date().toISOString(),
  });
  if (auditLogs.length > 200) auditLogs.length = 200;
}

function serializePreviewUser(u: UserRow) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    provider: u.provider,
    is_admin: u.is_admin,
    role: u.role,
    email_verified: u.email_verified,
    status: u.status,
    created_at: u.created_at,
    consent_at: u.consent_at,
    consent_version: u.consent_version,
  };
}

const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 128;
const RESET_TOKEN_MINUTES = 30;
const EMAIL_OTP_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const PASSKEY_CHALLENGE_MINUTES = 5;
const FORGOT_GENERIC_MESSAGE =
  'If an account exists for that email address, a password reset link has been sent. Check your inbox and spam folder.';
const OTP_GENERIC_MESSAGE =
  'If that email address is reachable, we have sent a 6-digit sign-in code and a one-click link. Check your inbox and spam folder.';

function generateOtpCode(): string {
  const limit = Math.floor(0xffffffff / 1_000_000) * 1_000_000;
  while (true) {
    const val = crypto.randomBytes(4).readUInt32BE(0);
    if (val < limit) return String(val % 1_000_000).padStart(6, '0');
  }
}

function getReqOrigin(req: express.Request): string {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
  return `${proto}://${host}`;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

async function verifyTurnstileServer(token: unknown, remoteIp?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const secret = String(process.env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) return { ok: true };
  const responseToken = String(token || '').trim();
  if (!responseToken) return { ok: false, error: 'Please complete the human verification check.' };
  try {
    const form = new URLSearchParams({ secret, response: responseToken });
    if (remoteIp) form.set('remoteip', remoteIp);
    const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
    });
    const data = (await resp.json()) as { success?: boolean };
    if (!resp.ok || !data?.success) {
      return { ok: false, error: 'Human verification failed. Please retry the check.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Verification service unavailable. Please try again.' };
  }
}

function derToRawEcdsa(derBytes: Buffer): Buffer | null {
  if (derBytes.length === 64) return derBytes;
  if (derBytes.length < 8 || derBytes[0] !== 0x30) return null;
  let offset = 2;
  if (derBytes[1] & 0x80) offset = 2 + (derBytes[1] & 0x7f);
  if (derBytes[offset] !== 0x02) return null;
  const rLen = derBytes[offset + 1];
  const r = derBytes.subarray(offset + 2, offset + 2 + rLen);
  offset = offset + 2 + rLen;
  if (derBytes[offset] !== 0x02) return null;
  const sLen = derBytes[offset + 1];
  const s = derBytes.subarray(offset + 2, offset + 2 + sLen);
  const rTrim = r[0] === 0 && r.length > 32 ? r.subarray(r.length - 32) : r;
  const sTrim = s[0] === 0 && s.length > 32 ? s.subarray(s.length - 32) : s;
  if (rTrim.length > 32 || sTrim.length > 32) return null;
  const out = Buffer.alloc(64);
  rTrim.copy(out, 32 - rTrim.length);
  sTrim.copy(out, 64 - sTrim.length);
  return out;
}

function isValidEmail(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const email = value.trim();
  if (email.length < 5 || email.length > 254) return false;
  if (/[\x00-\x1f\x7f\s]/.test(email)) return false;
  const at = email.indexOf('@');
  if (at < 1 || at !== email.lastIndexOf('@')) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length < 1 || local.length > 64) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;
  if (domain.length < 3 || domain.length > 253) return false;
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (label.length < 1 || label.length > 63) return false;
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label)) return false;
  }
  const tld = labels[labels.length - 1];
  return /^(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{2,59})$/.test(tld);
}

function validatePassword(password: unknown): { ok: true } | { ok: false; error: string } {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.` };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, error: `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.` };
  }
  if (password.trim().length === 0) {
    return { ok: false, error: 'Password cannot be only spaces.' };
  }
  return { ok: true };
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function checkRateLimit(key: string, max = 10, windowMs = 60_000): boolean {
  const now = Date.now();
  if (previewRateBuckets.size > 5000) {
    for (const [k, v] of previewRateBuckets.entries()) {
      if (v.resetAt <= now) previewRateBuckets.delete(k);
    }
  }
  const existing = previewRateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    previewRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= max) return false;
  existing.count += 1;
  return true;
}

function isSameOriginReq(req: express.Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader) return true;
  try {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (!host) return false;
    return new URL(originHeader).origin === `${proto}://${host}`;
  } catch {
    return false;
  }
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function evaluateLifecycle(params: {
  ltp: number | null;
  highPrice: number | null;
  target: number | null;
  stopLoss: number | null;
  horizonEnd: string | null;
}): {
  shouldArchive: boolean;
  exitReason: string | null;
  outcome: 'Hit' | 'Miss' | null;
  result: 'Success' | 'Failure' | null;
} {
  const today = todayIso();
  const { ltp, highPrice, target, stopLoss, horizonEnd } = params;

  if (target !== null && ((ltp !== null && ltp >= target) || (highPrice !== null && highPrice >= target))) {
    return { shouldArchive: true, exitReason: 'Target achieved', outcome: 'Hit', result: 'Success' };
  }
  if (stopLoss !== null && ltp !== null && ltp <= stopLoss) {
    return { shouldArchive: true, exitReason: 'Stop loss hit', outcome: 'Miss', result: 'Failure' };
  }
  if (horizonEnd && horizonEnd.slice(0, 10) <= today) {
    const hit = target !== null && highPrice !== null && highPrice >= target;
    return {
      shouldArchive: true,
      exitReason: 'Horizon date reached',
      outcome: target !== null ? (hit ? 'Hit' : 'Miss') : null,
      result: target !== null ? (hit ? 'Success' : 'Failure') : null,
    };
  }
  return { shouldArchive: false, exitReason: null, outcome: null, result: null };
}

function parseCookies(header?: string) {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString('base64');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('base64');
  return `${salt}$${hash}`;
}

function verifyPassword(password: string, stored: string | null) {
  if (!stored || typeof password !== 'string') return false;
  const [salt, expected] = stored.split('$');
  if (!salt || !expected) return false;
  const actual = crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('base64');
  const aBuf = Buffer.from(actual);
  const eBuf = Buffer.from(expected);
  if (aBuf.length !== eBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, eBuf);
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

function monthsFromHorizon(horizon: string) {
  const text = horizon.toLowerCase().trim();
  const matches = text.match(/(\d+(?:\.\d+)?)/g);
  if (!matches) return null;
  let best = Math.max(...matches.map(Number));
  if (!Number.isFinite(best) || best <= 0) return null;
  if (text.includes('year')) best *= 12;
  return best <= 120 ? Math.round(best) : null;
}

function addMonths(isoDate: string, months: number) {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return new Date(Date.UTC(y, m - 1 + months, d)).toISOString().slice(0, 10);
}

function getSessionUser(req: express.Request) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies.bf_sid;
  if (!token) return null;
  const userId = sessions.get(token);
  if (!userId) return null;
  const user = users.find((u) => u.id === userId);
  if (!user || user.status === 'suspended') {
    sessions.delete(token);
    return null;
  }
  return serializePreviewUser(user);
}

function setSessionCookie(req: express.Request, res: express.Response, token: string, maxAge = 30 * 86400) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const isHttps = req.secure || proto === 'https';
  const attrs = isHttps
    ? `bf_sid=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=None; Secure; Max-Age=${maxAge}`
    : `bf_sid=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
  res.setHeader('Set-Cookie', attrs);
}

function yahooSuffixes(exchange: string) {
  const ex = exchange.toUpperCase();
  if (ex === 'BSE') return ['.BO', '.NS'];
  if (ex === 'NASDAQ' || ex === 'NYSE' || ex === 'US') return [''];
  if (ex === 'XETRA' || ex === 'DE') return ['.DE'];
  return ['.NS', '.BO'];
}

function computeDayChangePct(result: any, price: number): number | null {
  const meta = result?.meta;
  const metaPct = meta?.regularMarketChangePercent;
  if (typeof metaPct === 'number' && Number.isFinite(metaPct)) {
    return Math.round(metaPct * 100) / 100;
  }
  const prevClose = meta?.previousClose;
  if (typeof prevClose === 'number' && Number.isFinite(prevClose) && prevClose > 0) {
    return Math.round((((price - prevClose) / prevClose) * 100) * 100) / 100;
  }
  const rawCloses = result?.indicators?.quote?.[0]?.close;
  if (Array.isArray(rawCloses)) {
    const closes = rawCloses.filter((v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
    if (closes.length >= 2) {
      const prev = closes[closes.length - 2];
      const latest = closes[closes.length - 1];
      return Math.round((((latest - prev) / prev) * 100) * 100) / 100;
    }
  }
  return null;
}

const ltpCache = new Map<string, { expiresAt: number; quote: { symbol: string; exchange: string; price: number; day_change_pct: number | null; currency: string; ticker: string; source: string } }>();

async function fetchYahooLtp(symbol: string, exchange: string, useCache = false) {
  const clean = symbol.trim().toUpperCase();
  const cacheKey = `${clean}:${exchange.toUpperCase()}`;
  if (useCache) {
    const cached = ltpCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.quote;
  }
  for (const suffix of yahooSuffixes(exchange)) {
    const ticker = clean.includes('.') ? clean : clean + suffix;
    try {
      const resp = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=5d`,
        {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BabaFintekResearch/2.0)', Accept: 'application/json' },
          signal: AbortSignal.timeout(4500),
        }
      );
      if (!resp.ok) continue;
      const data = await resp.json() as any;
      const result = data?.chart?.result?.[0];
      const meta = result?.meta;
      const price = meta?.regularMarketPrice;
      if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
        const quote = {
          symbol: clean,
          exchange: suffix === '.BO' ? 'BSE' : suffix === '.DE' ? 'XETRA' : suffix === '' ? exchange : 'NSE',
          price: Math.round(price * 100) / 100,
          day_change_pct: computeDayChangePct(result, price),
          currency: meta.currency || 'INR',
          ticker,
          source: 'Yahoo Finance (delayed)',
        };
        ltpCache.set(cacheKey, { expiresAt: Date.now() + 60_000, quote });
        return quote;
      }
    } catch {
      // Fallback below.
    }
  }
  return null;
}

async function fetchYahooCandles(symbol: string, exchange: string, range: string) {
  const clean = symbol.trim().toUpperCase();
  const safeRange = ['1mo', '3mo', '6mo', '1y', '2y'].includes(range) ? range : '6mo';
  for (const suffix of yahooSuffixes(exchange)) {
    const ticker = clean.includes('.') ? clean : clean + suffix;
    try {
      const resp = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=${safeRange}&interval=1d`,
        { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BabaFintekResearch/2.0)', Accept: 'application/json' } }
      );
      if (!resp.ok) continue;
      const data = await resp.json() as any;
      const result = data?.chart?.result?.[0];
      const timestamps: number[] | undefined = result?.timestamp;
      const quote = result?.indicators?.quote?.[0];
      if (!timestamps?.length || !quote) continue;
      const points = [];
      for (let i = 0; i < timestamps.length; i++) {
        const close = quote.close?.[i];
        if (typeof close === 'number' && Number.isFinite(close)) {
          points.push({
            date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10),
            close: Math.round(close * 100) / 100,
            high: typeof quote.high?.[i] === 'number' ? Math.round(quote.high[i] * 100) / 100 : Math.round(close * 100) / 100,
            low: typeof quote.low?.[i] === 'number' ? Math.round(quote.low[i] * 100) / 100 : Math.round(close * 100) / 100,
          });
        }
      }
      if (points.length) {
        return { symbol: clean, ticker, currency: result?.meta?.currency || 'INR', source: 'Yahoo Finance (delayed)', points };
      }
    } catch {
      // Try next suffix.
    }
  }
  return null;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  // Handle malformed JSON payloads cleanly instead of exposing stack traces.
  app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  // Security headers and CSRF protection on API routes.
  app.use('/api', (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site' || !isSameOriginReq(req)) {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'BabaFintek Research', time: new Date().toISOString(), previewMode: true });
  });

  app.get('/api/auth/me', (req, res) => {
    const emailProvider = process.env.RESEND_API_KEY ? 'resend' : null;
    res.json({
      user: getSessionUser(req),
      googleEnabled: false,
      microsoftEnabled: false,
      appleEnabled: false,
      passwordResetEnabled: Boolean(emailProvider),
      emailOtpEnabled: Boolean(emailProvider),
      emailProvider,
      turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || null,
      previewMode: true,
    });
  });

  // Preview-only convenience sign-in so users can explore Member & Admin views in AI Studio.
  // This endpoint does NOT exist on the production Cloudflare Worker.
  app.post('/api/auth/preview-login', (req, res) => {
    const role = req.body?.role === 'member' ? 'member' : 'admin';
    const user = users.find((u) => u.id === (role === 'admin' ? 'preview-admin' : 'preview-member'))!;
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    setSessionCookie(req, res, token);
    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        provider: user.provider,
        is_admin: user.is_admin,
        role: user.role,
      },
    });
  });

  const previewAdminEmails = String(
    process.env.ADMIN_EMAILS || 'avinashbarai@gmail.com,gudi.praveen@gmail.com'
  )
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  app.post('/api/auth/signup', async (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'local');
    if (!checkRateLimit(`signup:${ip}`, 30, 10 * 60_000)) {
      res.status(429).json({ error: 'Too many signup attempts. Please wait a few minutes.' });
      return;
    }
    const turnstile = await verifyTurnstileServer(req.body?.turnstileToken, ip);
    if (!turnstile.ok) {
      res.status(400).json({ error: turnstile.error });
      return;
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim().slice(0, 120);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const acceptedTerms = req.body?.acceptedTerms === true;
    const confirmedAdult = req.body?.confirmedAdult === true;
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const pwCheck = validatePassword(password);
    if (!pwCheck.ok) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }
    if (!acceptedTerms) {
      res.status(400).json({ error: 'Please accept the Privacy Policy and Terms of Service to create an account.' });
      return;
    }
    if (!confirmedAdult) {
      res.status(400).json({ error: 'Please confirm that you are at least 18 years old.' });
      return;
    }
    if (users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const now = new Date().toISOString();
    const user: UserRow = {
      id: crypto.randomBytes(8).toString('hex'),
      email,
      name,
      password_hash: hashPassword(password),
      provider: 'email',
      is_admin: false,
      role: 'member',
      email_verified: false,
      status: 'active',
      created_at: now,
      consent_at: now,
      consent_version: CONSENT_VERSION,
      adult_confirmed_at: now,
    };
    users.push(user);
    const verifyRaw = crypto.randomBytes(32).toString('base64url');
    emailVerifications.set(crypto.randomBytes(8).toString('hex'), {
      id: crypto.randomBytes(8).toString('hex'),
      user_id: user.id,
      email,
      token_hash: sha256Hex(verifyRaw),
      expires_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
      used_at: null,
      created_at: now,
    });
    recordPreviewAudit({
      actor_user_id: user.id,
      actor_email: email,
      action: 'account.created',
      target_type: 'user',
      target_id: user.id,
      details: `provider=email;consent=${CONSENT_VERSION}`,
    });
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    setSessionCookie(req, res, token);
    res.status(201).json({
      user: serializePreviewUser(user),
      previewVerifyUrl: `/verify-email?token=${encodeURIComponent(verifyRaw)}`,
    });
  });

  app.get('/api/auth/verify-email', (req, res) => {
    const rawToken = String(req.query.token || '').trim();
    if (!rawToken || rawToken.length < 20) {
      res.status(400).json({ error: 'This verification link is invalid or incomplete.' });
      return;
    }
    const tokenHash = sha256Hex(rawToken);
    const row = [...emailVerifications.values()].find((r) => r.token_hash === tokenHash);
    if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
      res.status(400).json({ error: 'This verification link is invalid, expired, or already used.' });
      return;
    }
    const user = users.find((u) => u.id === row.user_id);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    row.used_at = new Date().toISOString();
    user.email_verified = true;
    const shouldBeAdmin = previewAdminEmails.includes(user.email);
    user.is_admin = shouldBeAdmin;
    user.role = shouldBeAdmin ? 'admin' : 'member';
    recordPreviewAudit({
      actor_user_id: user.id,
      actor_email: user.email,
      action: 'email.verified',
      target_type: 'user',
      target_id: user.id,
      details: shouldBeAdmin ? 'verified+admin_synced' : 'verified',
    });
    res.json({ ok: true, verified: true, message: 'Your email address has been verified.' });
  });

  app.post('/api/auth/resend-verification', (req, res) => {
    const user = getSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in to resend a verification email.' });
      return;
    }
    if (user.email_verified) {
      res.json({ ok: true, message: 'Your email address is already verified.' });
      return;
    }
    const now = new Date().toISOString();
    for (const r of emailVerifications.values()) {
      if (r.user_id === user.id && !r.used_at) r.used_at = now;
    }
    const verifyRaw = crypto.randomBytes(32).toString('base64url');
    emailVerifications.set(crypto.randomBytes(8).toString('hex'), {
      id: crypto.randomBytes(8).toString('hex'),
      user_id: user.id,
      email: user.email,
      token_hash: sha256Hex(verifyRaw),
      expires_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
      used_at: null,
      created_at: now,
    });
    res.json({
      ok: true,
      message: 'A fresh verification email has been sent. Check your inbox and spam folder.',
      previewVerifyUrl: `/verify-email?token=${encodeURIComponent(verifyRaw)}`,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'local');
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!checkRateLimit(`login-ip:${ip}`, 40, 10 * 60_000) || (email && !checkRateLimit(`login-email:${email}`, 15, 10 * 60_000))) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Enter your email and password.' });
      return;
    }
    const user = users.find((u) => u.email === email);
    if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.status === 'suspended') {
      res.status(403).json({ error: 'This account has been suspended. Please contact support.' });
      return;
    }
    if (user.email_verified) {
      const shouldBeAdmin = previewAdminEmails.includes(email);
      if (shouldBeAdmin !== user.is_admin) {
        user.is_admin = shouldBeAdmin;
        user.role = shouldBeAdmin ? 'admin' : 'member';
      }
    } else if (user.is_admin) {
      user.is_admin = false;
      user.role = 'member';
    }
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    setSessionCookie(req, res, token);
    res.json({ user: serializePreviewUser(user) });
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'local');
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const turnstile = await verifyTurnstileServer(req.body?.turnstileToken, ip);
    if (!turnstile.ok) {
      res.status(400).json({ error: turnstile.error });
      return;
    }
    if (!checkRateLimit(`forgot-ip:${ip}`, 30, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many requests. Please wait a few minutes.' });
      return;
    }
    if (!checkRateLimit(`forgot-email:${email}`, 8, 15 * 60_000)) {
      res.json({ ok: true, message: FORGOT_GENERIC_MESSAGE });
      return;
    }
    const nowIso = new Date().toISOString();
    for (const [k, r] of passwordResets.entries()) {
      if (r.expires_at <= nowIso) passwordResets.delete(k);
    }

    const user = users.find((u) => u.email === email);
    let previewResetUrl: string | undefined;
    if (user) {
      for (const r of passwordResets.values()) {
        if (r.user_id === user.id && !r.used_at) r.used_at = nowIso;
      }
      const rawToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = sha256Hex(rawToken);
      const id = crypto.randomBytes(12).toString('hex');
      const expiresAt = new Date(Date.now() + RESET_TOKEN_MINUTES * 60_000).toISOString();
      passwordResets.set(id, { id, user_id: user.id, token_hash: tokenHash, expires_at: expiresAt, used_at: null, created_at: nowIso });
      // Preview-only convenience link so the forgot->reset->login flow can be tested without SMTP/API keys.
      // This field is NEVER emitted by the production Cloudflare Worker.
      previewResetUrl = `/reset-password?token=${encodeURIComponent(rawToken)}`;
    }

    res.json({
      ok: true,
      message: FORGOT_GENERIC_MESSAGE,
      ...(previewResetUrl ? { previewResetUrl } : {}),
    });
  });

  app.get('/api/auth/reset-status', (req, res) => {
    const rawToken = String(req.query.token || '').trim();
    if (!rawToken || rawToken.length < 20) {
      res.json({ valid: false, reason: 'invalid' });
      return;
    }
    const tokenHash = sha256Hex(rawToken);
    const row = [...passwordResets.values()].find((r) => r.token_hash === tokenHash);
    if (!row) {
      res.json({ valid: false, reason: 'invalid' });
      return;
    }
    if (row.used_at) {
      res.json({ valid: false, reason: 'used' });
      return;
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      res.json({ valid: false, reason: 'expired' });
      return;
    }
    res.json({ valid: true });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'local');
    if (!checkRateLimit(`reset:${ip}`, 20, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many reset attempts. Please wait a few minutes.' });
      return;
    }
    const rawToken = String(req.body?.token || '').trim();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!rawToken || rawToken.length < 20) {
      res.status(400).json({ error: 'This reset link is invalid or incomplete. Please request a new one.' });
      return;
    }
    const pwCheck = validatePassword(password);
    if (!pwCheck.ok) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }
    const tokenHash = sha256Hex(rawToken);
    const row = [...passwordResets.values()].find((r) => r.token_hash === tokenHash);
    if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
      res.status(400).json({ error: 'This reset link is invalid, expired, or already used. Please request a new one.' });
      return;
    }
    const user = users.find((u) => u.id === row.user_id);
    if (!user) {
      res.status(400).json({ error: 'This reset link is no longer valid.' });
      return;
    }
    const nowIso = new Date().toISOString();
    user.password_hash = hashPassword(password);
    row.used_at = nowIso;
    for (const r of passwordResets.values()) {
      if (r.user_id === user.id && !r.used_at) r.used_at = nowIso;
    }
    for (const [sid, uid] of sessions.entries()) {
      if (uid === user.id) sessions.delete(sid);
    }
    setSessionCookie(req, res, '', 0);
    res.json({ ok: true, message: 'Password updated. Please sign in with your new password.' });
  });

  // Passwordless Magic Link / 6-digit Email OTP (preview mirrors Worker + adds preview-only testing output).
  app.post('/api/auth/email-otp/request', async (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'local');
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const turnstile = await verifyTurnstileServer(req.body?.turnstileToken, ip);
    if (!turnstile.ok) {
      res.status(400).json({ error: turnstile.error });
      return;
    }
    if (!checkRateLimit(`otp-req-ip:${ip}`, 30, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many requests. Please wait a few minutes.' });
      return;
    }
    if (!checkRateLimit(`otp-req-email:${email}`, 8, 15 * 60_000)) {
      res.json({ ok: true, message: OTP_GENERIC_MESSAGE });
      return;
    }

    const nowIso = new Date().toISOString();
    for (const [k, r] of emailOtps.entries()) {
      if (r.expires_at <= nowIso) emailOtps.delete(k);
    }
    for (const r of emailOtps.values()) {
      if (r.email === email && !r.used_at) r.used_at = nowIso;
    }

    const otpCode = generateOtpCode();
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const id = crypto.randomBytes(12).toString('hex');
    emailOtps.set(id, {
      id,
      email,
      code_hash: sha256Hex(`${email}:${otpCode}`),
      token_hash: sha256Hex(rawToken),
      attempts: 0,
      expires_at: new Date(Date.now() + EMAIL_OTP_MINUTES * 60_000).toISOString(),
      used_at: null,
      created_at: nowIso,
    });

    // Preview-only convenience fields; NEVER returned by the production Cloudflare Worker.
    res.json({
      ok: true,
      message: OTP_GENERIC_MESSAGE,
      previewOtpCode: otpCode,
      previewMagicUrl: `/magic-login?token=${encodeURIComponent(rawToken)}`,
    });
  });

  app.post('/api/auth/email-otp/verify', (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'local');
    if (!checkRateLimit(`otp-verify:${ip}`, 40, 15 * 60_000)) {
      res.status(429).json({ error: 'Too many verification attempts. Please wait a few minutes.' });
      return;
    }
    const rawToken = String(req.body?.token || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').replace(/\s+/g, '');
    const nowIso = new Date().toISOString();

    let row: { id: string; email: string; code_hash: string; token_hash: string; attempts: number; expires_at: string; used_at: string | null; created_at: string } | undefined;
    if (rawToken) {
      if (rawToken.length < 20) {
        res.status(400).json({ error: 'This sign-in link is invalid or incomplete.' });
        return;
      }
      const tokenHash = sha256Hex(rawToken);
      row = [...emailOtps.values()].find((r) => r.token_hash === tokenHash);
      if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
        res.status(400).json({ error: 'This sign-in link is invalid, expired, or already used.' });
        return;
      }
    } else {
      if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'Enter your email address and the 6-digit code.' });
        return;
      }
      row = [...emailOtps.values()]
        .filter((r) => r.email === email && !r.used_at)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
        res.status(400).json({ error: 'This code is invalid or has expired. Request a new one.' });
        return;
      }
      if (row.attempts >= OTP_MAX_ATTEMPTS) {
        row.used_at = nowIso;
        res.status(400).json({ error: 'Too many incorrect attempts. Request a new sign-in code.' });
        return;
      }
      if (!timingSafeEqualStr(sha256Hex(`${email}:${code}`), row.code_hash)) {
        row.attempts += 1;
        if (row.attempts >= OTP_MAX_ATTEMPTS) {
          row.used_at = nowIso;
          res.status(400).json({ error: 'Too many incorrect attempts. Request a new sign-in code.' });
          return;
        }
        res.status(401).json({ error: 'Incorrect 6-digit code. Please check your email and try again.' });
        return;
      }
    }

    row.used_at = nowIso;
    let user = users.find((u) => u.email === row!.email);
    const isAdmin = previewAdminEmails.includes(row.email);
    const now = new Date().toISOString();
    if (!user) {
      user = {
        id: crypto.randomBytes(8).toString('hex'),
        email: row.email,
        name: '',
        password_hash: null,
        provider: 'email-otp',
        is_admin: isAdmin,
        role: isAdmin ? 'admin' : 'member',
        email_verified: true,
        status: 'active',
        created_at: now,
        consent_at: now,
        consent_version: CONSENT_VERSION,
        adult_confirmed_at: null,
      };
      users.push(user);
    } else {
      if (user.status === 'suspended') {
        res.status(403).json({ error: 'This account has been suspended. Please contact support.' });
        return;
      }
      user.email_verified = true;
      user.is_admin = isAdmin;
      user.role = isAdmin ? 'admin' : 'member';
    }

    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    setSessionCookie(req, res, token);
    res.json({ user: serializePreviewUser(user) });
  });

  // Passkeys / WebAuthn endpoints (preview mirror using Node Web Crypto).
  app.get('/api/auth/passkeys', (req, res) => {
    const user = getSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in to manage passkeys.' });
      return;
    }
    const list = [...previewPasskeys.values()]
      .filter((p) => p.user_id === user.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((p) => ({ id: p.id, device_name: p.device_name, created_at: p.created_at, last_used_at: p.last_used_at }));
    res.json({ passkeys: list });
  });

  app.delete('/api/auth/passkeys/:id', (req, res) => {
    const user = getSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in to manage passkeys.' });
      return;
    }
    const row = previewPasskeys.get(req.params.id);
    if (row && row.user_id === user.id) previewPasskeys.delete(req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/auth/passkey/register/options', (req, res) => {
    const user = getSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in before adding a passkey.' });
      return;
    }
    const origin = getReqOrigin(req);
    const rpId = new URL(origin).hostname;
    const challenge = crypto.randomBytes(32).toString('base64url');
    const id = crypto.randomBytes(12).toString('hex');
    previewChallenges.set(id, {
      id,
      challenge,
      user_id: user.id,
      purpose: 'register',
      expires_at: new Date(Date.now() + PASSKEY_CHALLENGE_MINUTES * 60_000).toISOString(),
      used_at: null,
    });
    const excludeCredentials = [...previewPasskeys.values()]
      .filter((p) => p.user_id === user.id)
      .map((p) => ({ id: p.id, type: 'public-key' }));
    res.json({
      challenge,
      rp: { name: 'BabaFintek Research', id: rpId },
      user: {
        id: Buffer.from(user.id, 'utf8').toString('base64url'),
        name: user.email,
        displayName: user.name || user.email,
      },
      pubKeyCredParams: [{ alg: -7, type: 'public-key' }, { alg: -257, type: 'public-key' }],
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
      timeout: PASSKEY_CHALLENGE_MINUTES * 60_000,
      attestation: 'none',
      excludeCredentials,
    });
  });

  app.post('/api/auth/passkey/register/verify', async (req, res) => {
    const user = getSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in before adding a passkey.' });
      return;
    }
    const credentialId = String(req.body?.id || '').trim();
    const deviceName = String(req.body?.deviceName || 'Passkey').trim().slice(0, 80) || 'Passkey';
    const clientDataB64 = String(req.body?.response?.clientDataJSON || '').trim();
    const authDataB64 = String(req.body?.response?.authenticatorData || '').trim();
    const publicKeyB64 = String(req.body?.response?.publicKey || '').trim();
    const alg = Number(req.body?.response?.publicKeyAlgorithm ?? -7);
    if (!credentialId || !clientDataB64 || !authDataB64 || !publicKeyB64) {
      res.status(400).json({ error: 'Incomplete passkey data returned by browser.' });
      return;
    }
    try {
      const origin = getReqOrigin(req);
      const clientData = JSON.parse(Buffer.from(clientDataB64, 'base64url').toString('utf8'));
      const authBytes = Buffer.from(authDataB64, 'base64url');
      if (clientData.type !== 'webauthn.create' || clientData.origin !== origin || authBytes.length < 37) {
        res.status(400).json({ error: 'Passkey origin or type verification failed.' });
        return;
      }
      const chRow = [...previewChallenges.values()].find((c) => c.challenge === clientData.challenge);
      if (!chRow || chRow.used_at || chRow.purpose !== 'register' || chRow.user_id !== user.id || new Date(chRow.expires_at).getTime() <= Date.now()) {
        res.status(400).json({ error: 'Passkey challenge expired or invalid.' });
        return;
      }
      const rpHash = sha256Hex(new URL(origin).hostname);
      if (!timingSafeEqualStr(authBytes.subarray(0, 32).toString('hex'), rpHash) || (authBytes[32] & 0x01) === 0) {
        res.status(400).json({ error: 'Passkey domain verification failed.' });
        return;
      }
      chRow.used_at = new Date().toISOString();
      const nowIso = chRow.used_at;
      const signCount = authBytes.readUInt32BE(33);
      previewPasskeys.set(credentialId, {
        id: credentialId,
        user_id: user.id,
        public_key_spki: publicKeyB64,
        alg,
        sign_count: signCount,
        device_name: deviceName,
        created_at: nowIso,
        last_used_at: null,
      });
      res.status(201).json({ ok: true, passkey: { id: credentialId, device_name: deviceName, created_at: nowIso } });
    } catch {
      res.status(400).json({ error: 'Could not verify passkey registration.' });
    }
  });

  app.post('/api/auth/passkey/login/options', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const origin = getReqOrigin(req);
    const rpId = new URL(origin).hostname;
    const challenge = crypto.randomBytes(32).toString('base64url');
    const id = crypto.randomBytes(12).toString('hex');
    previewChallenges.set(id, {
      id,
      challenge,
      user_id: null,
      purpose: 'login',
      expires_at: new Date(Date.now() + PASSKEY_CHALLENGE_MINUTES * 60_000).toISOString(),
      used_at: null,
    });
    let allowCredentials: { id: string; type: 'public-key' }[] = [];
    if (email && isValidEmail(email)) {
      const user = users.find((u) => u.email === email);
      if (user) {
        allowCredentials = [...previewPasskeys.values()]
          .filter((p) => p.user_id === user.id)
          .map((p) => ({ id: p.id, type: 'public-key' as const }));
      }
    }
    res.json({ challenge, rpId, timeout: PASSKEY_CHALLENGE_MINUTES * 60_000, userVerification: 'preferred', allowCredentials });
  });

  app.post('/api/auth/passkey/login/verify', async (req, res) => {
    const credentialId = String(req.body?.id || '').trim();
    const clientDataB64 = String(req.body?.response?.clientDataJSON || '').trim();
    const authDataB64 = String(req.body?.response?.authenticatorData || '').trim();
    const sigB64 = String(req.body?.response?.signature || '').trim();
    if (!credentialId || !clientDataB64 || !authDataB64 || !sigB64) {
      res.status(400).json({ error: 'Incomplete passkey assertion.' });
      return;
    }
    try {
      const origin = getReqOrigin(req);
      const clientRaw = Buffer.from(clientDataB64, 'base64url');
      const clientData = JSON.parse(clientRaw.toString('utf8'));
      const authBytes = Buffer.from(authDataB64, 'base64url');
      const sigBytes = Buffer.from(sigB64, 'base64url');
      if (clientData.type !== 'webauthn.get' || clientData.origin !== origin || authBytes.length < 37) {
        res.status(400).json({ error: 'Passkey origin or type verification failed.' });
        return;
      }
      const chRow = [...previewChallenges.values()].find((c) => c.challenge === clientData.challenge);
      if (!chRow || chRow.used_at || chRow.purpose !== 'login' || new Date(chRow.expires_at).getTime() <= Date.now()) {
        res.status(400).json({ error: 'Passkey challenge expired or invalid.' });
        return;
      }
      const pk = previewPasskeys.get(credentialId);
      if (!pk) {
        res.status(401).json({ error: 'No matching passkey found.' });
        return;
      }
      const rpHash = sha256Hex(new URL(origin).hostname);
      if (!timingSafeEqualStr(authBytes.subarray(0, 32).toString('hex'), rpHash) || (authBytes[32] & 0x01) === 0) {
        res.status(400).json({ error: 'Passkey domain verification failed.' });
        return;
      }
      const signed = Buffer.concat([authBytes, crypto.createHash('sha256').update(clientRaw).digest()]);
      const spki = Buffer.from(pk.public_key_spki, 'base64url');
      const subtle = crypto.webcrypto.subtle;
      let ok = false;
      if (pk.alg === -7) {
        const key = await subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
        const rawSig = derToRawEcdsa(sigBytes);
        if (rawSig) ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, rawSig, signed);
      } else if (pk.alg === -257) {
        const key = await subtle.importKey('spki', spki, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
        ok = await subtle.verify('RSASSA-PKCS1-v1_5', key, sigBytes, signed);
      }
      if (!ok) {
        res.status(401).json({ error: 'Passkey signature verification failed.' });
        return;
      }
      chRow.used_at = new Date().toISOString();
      pk.last_used_at = chRow.used_at;
      pk.sign_count = Math.max(pk.sign_count, authBytes.readUInt32BE(33));
      const user = users.find((u) => u.id === pk.user_id);
      if (!user) {
        res.status(401).json({ error: 'Account not found.' });
        return;
      }
      const token = crypto.randomBytes(24).toString('hex');
      sessions.set(token, user.id);
      setSessionCookie(req, res, token);
      res.json({
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          provider: user.provider,
          is_admin: user.is_admin,
          role: user.role,
        },
      });
    } catch {
      res.status(400).json({ error: 'Could not verify passkey assertion.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.bf_sid) sessions.delete(cookies.bf_sid);
    setSessionCookie(req, res, '', 0);
    res.json({ ok: true });
  });

  // Account Center (GDPR Art. 17/20, DPDP Sec. 12, CCPA)
  app.post('/api/account/password', (req, res) => {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      res.status(401).json({ error: 'Sign in to change your password.' });
      return;
    }
    const user = users.find((u) => u.id === sessionUser.id);
    if (!user || !user.password_hash) {
      res.status(400).json({ error: 'This account does not use a password. Sign in with your provider or passkey.' });
      return;
    }
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!verifyPassword(currentPassword, user.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    const pwCheck = validatePassword(newPassword);
    if (!pwCheck.ok) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }
    user.password_hash = hashPassword(newPassword);
    const currentSid = parseCookies(req.headers.cookie).bf_sid;
    for (const [sid, uid] of sessions.entries()) {
      if (uid === user.id && sid !== currentSid) sessions.delete(sid);
    }
    recordPreviewAudit({
      actor_user_id: user.id,
      actor_email: user.email,
      action: 'password.changed',
      target_type: 'user',
      target_id: user.id,
      details: 'revoked_other_sessions',
    });
    res.json({ ok: true, message: 'Password updated. All other devices have been signed out.' });
  });

  app.get('/api/account/export', (req, res) => {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      res.status(401).json({ error: 'Sign in to export your data.' });
      return;
    }
    const user = users.find((u) => u.id === sessionUser.id);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const passkeys = [...previewPasskeys.values()]
      .filter((p) => p.user_id === user.id)
      .map((p) => ({ id: p.id, device_name: p.device_name, created_at: p.created_at, last_used_at: p.last_used_at }));
    const activeSessions = [...sessions.values()].filter((uid) => uid === user.id).length;
    res.json({
      exported_at: new Date().toISOString(),
      service: 'BabaFintek Research',
      profile: {
        id: user.id,
        email: user.email,
        name: user.name,
        provider: user.provider,
        role: user.role,
        email_verified: user.email_verified,
        status: user.status,
        created_at: user.created_at,
        consent_at: user.consent_at,
        consent_version: user.consent_version,
        adult_confirmed_at: user.adult_confirmed_at,
      },
      active_sessions_count: activeSessions,
      passkeys,
    });
  });

  app.post('/api/account/sessions/revoke-all', (req, res) => {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      res.status(401).json({ error: 'Sign in to manage sessions.' });
      return;
    }
    const currentSid = parseCookies(req.headers.cookie).bf_sid;
    for (const [sid, uid] of sessions.entries()) {
      if (uid === sessionUser.id && sid !== currentSid) sessions.delete(sid);
    }
    recordPreviewAudit({
      actor_user_id: sessionUser.id,
      actor_email: sessionUser.email,
      action: 'sessions.revoked_others',
      target_type: 'user',
      target_id: sessionUser.id,
      details: 'self_service',
    });
    res.json({ ok: true, message: 'Signed out of all other devices.' });
  });

  app.delete('/api/account', (req, res) => {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
      res.status(401).json({ error: 'Sign in to delete your account.' });
      return;
    }
    const idx = users.findIndex((u) => u.id === sessionUser.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const user = users[idx];
    if (req.body?.confirm !== 'DELETE') {
      res.status(400).json({ error: 'Type DELETE to confirm permanent account deletion.' });
      return;
    }
    if (user.password_hash) {
      const pw = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!verifyPassword(pw, user.password_hash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
    }
    for (const [sid, uid] of sessions.entries()) if (uid === user.id) sessions.delete(sid);
    for (const [k, pk] of previewPasskeys.entries()) if (pk.user_id === user.id) previewPasskeys.delete(k);
    for (const [k, r] of emailVerifications.entries()) if (r.user_id === user.id) emailVerifications.delete(k);
    for (const [k, r] of emailOtps.entries()) if (r.email === user.email) emailOtps.delete(k);
    for (const [k, r] of passwordResets.entries()) if (r.user_id === user.id) passwordResets.delete(k);
    for (const [k, c] of previewChallenges.entries()) if (c.user_id === user.id) previewChallenges.delete(k);
    for (const entry of auditLogs) {
      if (entry.actor_user_id === user.id || entry.actor_email === user.email) {
        entry.actor_user_id = null;
        entry.actor_email = 'deleted-user';
      }
      if (entry.target_type === 'user' && entry.target_id === user.id) {
        entry.target_id = 'erased';
      }
    }
    users.splice(idx, 1);
    recordPreviewAudit({
      actor_user_id: null,
      actor_email: 'deleted-user',
      action: 'account.deleted',
      target_type: 'user',
      target_id: 'erased',
      details: 'self_service_erasure',
    });
    setSessionCookie(req, res, '', 0);
    res.json({ ok: true, message: 'Your account and personal data have been permanently deleted.' });
  });

  // Admin Users & Audit Logs
  app.get('/api/admin/users', (req, res) => {
    const user = getSessionUser(req);
    if (!user || !user.is_admin) {
      res.status(403).json({ error: 'Not authorised' });
      return;
    }
    const list = users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      provider: u.provider,
      is_admin: u.is_admin,
      role: u.role,
      email_verified: u.email_verified,
      status: u.status,
      created_at: u.created_at,
      consent_at: u.consent_at,
      consent_version: u.consent_version,
      active_sessions: [...sessions.values()].filter((uid) => uid === u.id).length,
      passkeys_count: [...previewPasskeys.values()].filter((p) => p.user_id === u.id).length,
    }));
    res.json({ users: list });
  });

  app.post('/api/admin/users/:id/status', (req, res) => {
    const user = getSessionUser(req);
    if (!user || !user.is_admin) {
      res.status(403).json({ error: 'Not authorised' });
      return;
    }
    const target = users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.id === user.id) {
      res.status(400).json({ error: 'You cannot suspend your own account.' });
      return;
    }
    const nextStatus = req.body?.status === 'suspended' ? 'suspended' : 'active';
    target.status = nextStatus;
    if (nextStatus === 'suspended') {
      for (const [sid, uid] of sessions.entries()) if (uid === target.id) sessions.delete(sid);
    }
    recordPreviewAudit({
      actor_user_id: user.id,
      actor_email: user.email,
      action: nextStatus === 'suspended' ? 'admin.user_suspended' : 'admin.user_activated',
      target_type: 'user',
      target_id: target.id,
      details: `status=${nextStatus}`,
    });
    res.json({ ok: true, status: nextStatus, message: `User ${nextStatus}.` });
  });

  app.post('/api/admin/users/:id/revoke-sessions', (req, res) => {
    const user = getSessionUser(req);
    if (!user || !user.is_admin) {
      res.status(403).json({ error: 'Not authorised' });
      return;
    }
    const target = users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    for (const [sid, uid] of sessions.entries()) if (uid === target.id) sessions.delete(sid);
    recordPreviewAudit({
      actor_user_id: user.id,
      actor_email: user.email,
      action: 'admin.sessions_revoked',
      target_type: 'user',
      target_id: target.id,
      details: 'revoked_all',
    });
    res.json({ ok: true, message: 'All sessions revoked for user.' });
  });

  app.delete('/api/admin/users/:id', (req, res) => {
    const user = getSessionUser(req);
    if (!user || !user.is_admin) {
      res.status(403).json({ error: 'Not authorised' });
      return;
    }
    if (req.params.id === user.id) {
      res.status(400).json({ error: 'Use Account settings to delete your own account.' });
      return;
    }
    const idx = users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const target = users[idx];
    for (const [sid, uid] of sessions.entries()) if (uid === target.id) sessions.delete(sid);
    for (const [k, pk] of previewPasskeys.entries()) if (pk.user_id === target.id) previewPasskeys.delete(k);
    for (const [k, r] of emailVerifications.entries()) if (r.user_id === target.id) emailVerifications.delete(k);
    for (const [k, r] of emailOtps.entries()) if (r.email === target.email) emailOtps.delete(k);
    for (const [k, r] of passwordResets.entries()) if (r.user_id === target.id) passwordResets.delete(k);
    for (const [k, c] of previewChallenges.entries()) if (c.user_id === target.id) previewChallenges.delete(k);
    for (const entry of auditLogs) {
      if (entry.actor_user_id === target.id || entry.actor_email === target.email) {
        entry.actor_user_id = null;
        entry.actor_email = 'deleted-user';
      }
      if (entry.target_type === 'user' && entry.target_id === target.id) {
        entry.target_id = 'erased';
      }
    }
    users.splice(idx, 1);
    recordPreviewAudit({
      actor_user_id: user.id,
      actor_email: user.email,
      action: 'admin.user_deleted',
      target_type: 'user',
      target_id: 'erased',
      details: 'admin_erasure',
    });
    res.json({ ok: true, message: 'User deleted permanently.' });
  });

  app.get('/api/admin/audit-logs', (req, res) => {
    const user = getSessionUser(req);
    if (!user || !user.is_admin) {
      res.status(403).json({ error: 'Not authorised' });
      return;
    }
    res.json({ logs: auditLogs.slice(0, 100) });
  });

  app.get('/api/recommendations', async (req, res) => {
    if (!getSessionUser(req)) {
      res.status(401).json({ error: 'Sign in to view ideas.' });
      return;
    }
    const baseRows = recommendations
      .filter((r) => r.status === 'active')
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const rows = await Promise.all(
      baseRows.map(async (r) => {
        const quote = await fetchYahooLtp(r.symbol, r.exchange, true);
        return {
          ...r,
          day_change_pct: quote?.day_change_pct ?? r.day_change_pct ?? null,
        };
      })
    );
    res.json({ rows });
  });

  app.get('/api/history', (req, res) => {
    if (!getSessionUser(req)) {
      res.status(401).json({ error: 'Sign in to view history.' });
      return;
    }
    const rows = recommendations
      .filter((r) => r.status === 'history')
      .sort((a, b) => (b.closed_at || '').localeCompare(a.closed_at || ''))
      .map(({ day_change_pct: _omit, ...rest }) => rest);
    res.json({ rows });
  });

  app.get('/api/chart', async (req, res) => {
    if (!getSessionUser(req)) {
      res.status(401).json({ error: 'Sign in to view price charts.' });
      return;
    }
    const symbol = String(req.query.symbol || '').trim().toUpperCase();
    const exchange = String(req.query.exchange || 'NSE').trim();
    const range = String(req.query.range || '6mo').trim();
    if (!symbol) {
      res.status(400).json({ error: 'symbol is required' });
      return;
    }
    const chart = await fetchYahooCandles(symbol, exchange, range);
    if (chart) {
      res.json(chart);
      return;
    }
    res.status(404).json({ error: `Live chart history is unavailable right now for ${symbol}.` });
  });

  app.get('/api/ltp', async (req, res) => {
    const user = getSessionUser(req);
    if (!user || !user.is_admin) {
      res.status(403).json({ error: 'Not authorised' });
      return;
    }
    const symbol = String(req.query.symbol || '').trim().toUpperCase();
    const exchange = String(req.query.exchange || 'NSE').trim();
    if (!symbol) {
      res.status(400).json({ error: 'symbol is required' });
      return;
    }
    const quote = await fetchYahooLtp(symbol, exchange);
    if (quote) {
      res.json(quote);
      return;
    }
    res.status(404).json({ error: `Live price lookup unavailable for ${symbol}. Enter LTP manually.` });
  });

  app.post('/api/admin/recommendations', async (req, res) => {
    const user = getSessionUser(req);
    if (!user || !user.is_admin) {
      res.status(403).json({ error: 'Not authorised' });
      return;
    }
    const body = req.body || {};
    const id = String(body.id || '').trim();
    const symbol = String(body.symbol || '').trim().toUpperCase();
    const buyLow = num(body.buy_low);
    const buyHigh = num(body.buy_high);
    if (!symbol) {
      res.status(400).json({ error: 'Stock symbol is required.' });
      return;
    }
    if (buyLow === null || buyHigh === null || buyLow <= 0 || buyHigh < buyLow) {
      res.status(400).json({ error: 'Enter a valid buy range (low <= high).' });
      return;
    }

    const exchange = String(body.exchange || 'NSE').trim().toUpperCase();
    const market = String(body.market || (exchange === 'NASDAQ' || exchange === 'NYSE' ? 'US' : exchange === 'XETRA' ? 'DE' : 'IN')).toUpperCase();
    const currency = String(body.currency || (market === 'US' ? 'USD' : market === 'DE' ? 'EUR' : 'INR')).toUpperCase();
    let ltp = num(body.ltp);
    if (ltp === null) {
      const q = await fetchYahooLtp(symbol, exchange);
      if (q) ltp = q.price;
    }
    const horizon = String(body.horizon || '').trim();
    const recDate = String(body.rec_date || '').trim() || todayIso();
    let horizonEnd = String(body.horizon_end || '').trim() || null;
    if (!horizonEnd && horizon) {
      const m = monthsFromHorizon(horizon);
      if (m) horizonEnd = addMonths(recDate, m);
    }

    const parseIsoDateOnly = (raw: unknown): { value: string | null; valid: boolean } => {
      const s = String(raw ?? '').trim();
      if (!s) return { value: null, valid: true };
      const datePart = s.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return { value: null, valid: false };
      const d = new Date(`${datePart}T00:00:00Z`);
      if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== datePart) {
        return { value: null, valid: false };
      }
      return { value: datePart, valid: true };
    };

    const hasTargetDate = Object.prototype.hasOwnProperty.call(body, 'target_date');
    const parsedTargetDate = parseIsoDateOnly(body.target_date);
    if (hasTargetDate && !parsedTargetDate.valid) {
      res.status(400).json({ error: 'Enter a valid Target achieved date (YYYY-MM-DD).' });
      return;
    }

    const hasClosedAt = Object.prototype.hasOwnProperty.call(body, 'closed_at');
    const parsedClosedAt = parseIsoDateOnly(body.closed_at);
    if (hasClosedAt && !parsedClosedAt.valid) {
      res.status(400).json({ error: 'Enter a valid Closed on date (YYYY-MM-DD).' });
      return;
    }

    const hasExitPrice = Object.prototype.hasOwnProperty.call(body, 'exit_price');
    let exitPriceInput: number | null = null;
    if (hasExitPrice) {
      const rawExit = String(body.exit_price ?? '').trim();
      if (rawExit !== '') {
        exitPriceInput = num(rawExit);
        if (exitPriceInput === null || exitPriceInput <= 0) {
          res.status(400).json({ error: 'Exit price must be a positive number.' });
          return;
        }
      }
    }
    const hasExitReason = Object.prototype.hasOwnProperty.call(body, 'exit_reason');
    const exitReasonInput = hasExitReason ? (String(body.exit_reason || '').trim() || null) : null;

    const now = new Date().toISOString();
    const existingIdx = id ? recommendations.findIndex((r) => r.id === id) : -1;
    const existing = existingIdx >= 0 ? recommendations[existingIdx] : null;
    const target = num(body.target);
    const stopLoss = num(body.stop_loss);
    const entryPrice = num(body.entry_price) ?? existing?.entry_price ?? ltp;
    let highPrice = num(body.high_price);
    if (highPrice === null) highPrice = Math.max(existing?.high_price || 0, ltp || 0) || null;
    else if (ltp !== null && ltp > highPrice) highPrice = ltp;

    let targetDate = hasTargetDate ? parsedTargetDate.value : (existing?.target_date || null);
    if (!hasTargetDate && !targetDate && target !== null && highPrice !== null && highPrice >= target) {
      targetDate = todayIso();
    }
    const rawOutcome = String(body.outcome || '').trim();
    const rawResult = String(body.result || '').trim();
    let outcome: 'Hit' | 'Miss' | null = rawOutcome === 'Hit' || rawOutcome === 'Miss' ? rawOutcome : null;
    let result: 'Success' | 'Failure' | null = rawResult === 'Success' || rawResult === 'Failure' ? rawResult : null;
    if (result && !outcome) outcome = result === 'Success' ? 'Hit' : 'Miss';
    if (outcome && !result) result = outcome === 'Hit' ? 'Success' : 'Failure';

    const lifecycle = evaluateLifecycle({ ltp, highPrice, target, stopLoss, horizonEnd });
    const finalOutcome = outcome || (lifecycle.shouldArchive ? lifecycle.outcome : null);
    const finalResult = result || (lifecycle.shouldArchive ? lifecycle.result : null) || (finalOutcome === 'Hit' ? 'Success' : finalOutcome === 'Miss' ? 'Failure' : null);
    const outcomeDate = finalOutcome ? (finalOutcome !== existing?.outcome ? todayIso() : existing?.outcome_date || todayIso()) : null;

    if (existing) {
      const archivedNow = lifecycle.shouldArchive && existing.status === 'active';
      let nextClosedAt = existing.closed_at;
      if (archivedNow) {
        nextClosedAt = parsedClosedAt.value ? `${parsedClosedAt.value}T00:00:00.000Z` : now;
      } else if (existing.status === 'history' && parsedClosedAt.value) {
        const existingDatePart = String(existing.closed_at || '').slice(0, 10);
        nextClosedAt =
          existingDatePart === parsedClosedAt.value
            ? existing.closed_at
            : `${parsedClosedAt.value}T00:00:00.000Z`;
      }

      const nextExitPrice = archivedNow
        ? (hasExitPrice && exitPriceInput !== null ? exitPriceInput : ltp)
        : (existing.status === 'history' && hasExitPrice ? exitPriceInput : existing.exit_price);
      const nextExitReason = archivedNow
        ? (hasExitReason && exitReasonInput ? exitReasonInput : lifecycle.exitReason)
        : (existing.status === 'history' && hasExitReason ? exitReasonInput : existing.exit_reason);

      const updated: RecRow = {
        ...existing,
        symbol,
        name: String(body.name || '').trim(),
        sector: String(body.sector || '').trim(),
        exchange,
        market,
        currency,
        buy_low: buyLow,
        buy_high: buyHigh,
        target,
        stop_loss: stopLoss,
        ltp,
        entry_price: entryPrice,
        high_price: highPrice,
        horizon,
        horizon_end: horizonEnd,
        risk: String(body.risk || '').trim(),
        thesis: String(body.thesis || '').trim(),
        rec_date: recDate,
        target_date: targetDate,
        outcome: finalOutcome,
        outcome_date: outcomeDate,
        result: finalResult,
        status: archivedNow ? 'history' : existing.status,
        exit_price: nextExitPrice,
        exit_reason: nextExitReason,
        closed_at: nextClosedAt,
        updated_at: now,
      };
      recommendations[existingIdx] = updated;
      res.json({
        recommendation: updated,
        message: archivedNow ? `${symbol} saved and moved to history (${nextExitReason}).` : `${symbol} updated.`,
      });
      return;
    }

    const nextExitPrice = lifecycle.shouldArchive
      ? (hasExitPrice && exitPriceInput !== null ? exitPriceInput : ltp)
      : null;
    const nextExitReason = lifecycle.shouldArchive
      ? (hasExitReason && exitReasonInput ? exitReasonInput : lifecycle.exitReason)
      : null;
    const nextClosedAt = lifecycle.shouldArchive
      ? (parsedClosedAt.value ? `${parsedClosedAt.value}T00:00:00.000Z` : now)
      : null;

    const created: RecRow = {
      id: crypto.randomBytes(8).toString('hex'),
      symbol,
      name: String(body.name || '').trim(),
      sector: String(body.sector || '').trim(),
      exchange,
      market,
      currency,
      buy_low: buyLow,
      buy_high: buyHigh,
      target,
      stop_loss: stopLoss,
      ltp,
      entry_price: entryPrice,
      high_price: highPrice,
      horizon,
      horizon_end: horizonEnd,
      risk: String(body.risk || '').trim(),
      thesis: String(body.thesis || '').trim(),
      rec_date: recDate,
      target_date: targetDate,
      outcome: finalOutcome,
      outcome_date: outcomeDate,
      result: finalResult,
      status: lifecycle.shouldArchive ? 'history' : 'active',
      exit_price: nextExitPrice,
      exit_reason: nextExitReason,
      closed_at: nextClosedAt,
      created_at: now,
      updated_at: now,
    };
    recommendations.unshift(created);
    res.status(201).json({
      recommendation: created,
      message: lifecycle.shouldArchive ? `${symbol} added directly to history (${nextExitReason}).` : `${symbol} published.`,
    });
  });

  app.post('/api/admin/recommendations/:id/action', (req, res) => {
    const user = getSessionUser(req);
    if (!user || !user.is_admin) {
      res.status(403).json({ error: 'Not authorised' });
      return;
    }
    const idx = recommendations.findIndex((r) => r.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: 'Idea not found.' });
      return;
    }
    const rec = recommendations[idx];
    const act = String(req.body?.act || '').trim();
    const now = new Date().toISOString();

    if (act === 'delete') {
      recommendations.splice(idx, 1);
      res.json({ ok: true, message: `${rec.symbol} deleted.` });
      return;
    }
    if (act === 'close') {
      rec.status = 'history';
      rec.exit_price = rec.ltp ?? rec.buy_high;
      rec.exit_reason = 'Archived by admin';
      rec.closed_at = now;
      rec.updated_at = now;
      res.json({ recommendation: rec, message: `${rec.symbol} moved to history.` });
      return;
    }
    if (act === 'restore') {
      rec.status = 'active';
      rec.exit_price = null;
      rec.exit_reason = null;
      rec.closed_at = null;
      rec.updated_at = now;
      res.json({ recommendation: rec, message: `${rec.symbol} restored to active.` });
      return;
    }
    if (act === 'outcome' || act === 'result') {
      const raw = String(req.body?.value || '').trim();
      let nextOutcome: 'Hit' | 'Miss' | null = null;
      let nextResult: 'Success' | 'Failure' | null = null;
      if (act === 'result') {
        if (raw !== 'Success' && raw !== 'Failure' && raw !== '') {
          res.status(400).json({ error: 'Invalid result value.' });
          return;
        }
        nextResult = raw ? (raw as 'Success' | 'Failure') : null;
        nextOutcome = nextResult === 'Success' ? 'Hit' : nextResult === 'Failure' ? 'Miss' : null;
      } else {
        if (raw !== 'Hit' && raw !== 'Miss' && raw !== '') {
          res.status(400).json({ error: 'Invalid outcome value.' });
          return;
        }
        nextOutcome = raw ? (raw as 'Hit' | 'Miss') : null;
        nextResult = nextOutcome === 'Hit' ? 'Success' : nextOutcome === 'Miss' ? 'Failure' : null;
      }
      rec.outcome = nextOutcome;
      rec.result = nextResult;
      rec.outcome_date = nextOutcome ? todayIso() : null;
      rec.updated_at = now;
      res.json({
        recommendation: rec,
        message: nextResult ? `${rec.symbol} marked as ${nextResult}.` : `${rec.symbol} result cleared to Pending.`,
      });
      return;
    }
    if (act === 'ltp') {
      const ltp = num(req.body?.ltp);
      if (ltp === null || ltp <= 0) {
        res.status(400).json({ error: 'Enter a valid last traded price.' });
        return;
      }
      rec.ltp = ltp;
      rec.high_price = Math.max(rec.high_price || 0, ltp);
      if (rec.target !== null && rec.high_price >= rec.target && !rec.target_date) {
        rec.target_date = todayIso();
      }
      const lifecycle = evaluateLifecycle({
        ltp,
        highPrice: rec.high_price,
        target: rec.target,
        stopLoss: rec.stop_loss,
        horizonEnd: rec.horizon_end,
      });
      if (lifecycle.outcome && !rec.outcome) {
        rec.outcome = lifecycle.outcome;
        rec.outcome_date = todayIso();
      }
      if (lifecycle.result && !rec.result) {
        rec.result = lifecycle.result;
      } else if (!rec.result && rec.outcome) {
        rec.result = rec.outcome === 'Hit' ? 'Success' : 'Failure';
      }
      rec.updated_at = now;
      if (lifecycle.shouldArchive && rec.status === 'active') {
        rec.status = 'history';
        rec.exit_price = ltp;
        rec.exit_reason = lifecycle.exitReason;
        rec.closed_at = now;
        res.json({ recommendation: rec, message: `${rec.symbol} moved to history (${lifecycle.exitReason}).` });
        return;
      }
      res.json({ recommendation: rec, message: `${rec.symbol} price updated.` });
      return;
    }
    res.status(400).json({ error: 'Unknown action.' });
  });

  const MARKET_CLOSE_SCHEDULE_UTC: Array<{ hour: number; minute: number; markets: string[]; label: string }> = [
    { hour: 10, minute: 15, markets: ['IN'], label: 'NSE/BSE (15:45 IST)' },
    { hour: 16, minute: 45, markets: ['DE'], label: 'XETRA (16:45 UTC)' },
    { hour: 21, minute: 15, markets: ['US'], label: 'NYSE/NASDAQ (21:15 UTC)' },
  ];

  function resolveRecMarket(rec: RecRow): string {
    const ex = String(rec.exchange || 'NSE').trim().toUpperCase();
    return String(
      rec.market || (ex === 'NASDAQ' || ex === 'NYSE' || ex === 'US' ? 'US' : ex === 'XETRA' || ex === 'DE' ? 'DE' : 'IN')
    ).toUpperCase();
  }

  async function refreshActiveRecommendations(markets: string[] | null = null) {
    const marketSet = markets && markets.length > 0 ? new Set(markets.map((m) => m.toUpperCase())) : null;
    const active = recommendations.filter(
      (r) => r.status === 'active' && (!marketSet || marketSet.has(resolveRecMarket(r)))
    );
    let updated = 0;
    let archived = 0;
    let failed = 0;
    let classified = 0;
    const now = new Date().toISOString();

    for (const r of active) {
      const quote = await fetchYahooLtp(r.symbol, r.exchange);
      if (!quote) {
        failed++;
        continue;
      }
      r.ltp = quote.price;
      r.day_change_pct = quote.day_change_pct;
      r.high_price = Math.max(r.high_price || 0, quote.price);
      if (r.target !== null && r.high_price >= r.target && !r.target_date) {
        r.target_date = todayIso();
      }
      const lifecycle = evaluateLifecycle({
        ltp: quote.price,
        highPrice: r.high_price,
        target: r.target,
        stopLoss: r.stop_loss,
        horizonEnd: r.horizon_end,
      });
      if (!r.outcome && lifecycle.outcome) {
        r.outcome = lifecycle.outcome;
        r.outcome_date = todayIso();
        classified++;
      }
      if (!r.result && (lifecycle.result || r.outcome)) {
        r.result = lifecycle.result || (r.outcome === 'Hit' ? 'Success' : 'Failure');
      }
      r.updated_at = now;
      if (lifecycle.shouldArchive) {
        r.status = 'history';
        r.exit_price = quote.price;
        r.exit_reason = lifecycle.exitReason;
        r.closed_at = now;
        archived++;
      } else {
        updated++;
      }
    }

    return { updated, archived, classified, failed };
  }

  function startMarketCloseScheduler() {
    const lastRunBySlot = new Map<string, string>();
    const timer = setInterval(() => {
      const now = new Date();
      const day = now.getUTCDay(); // 0 = Sun, 6 = Sat
      if (day === 0 || day === 6) return;
      const dateKey = now.toISOString().slice(0, 10);
      const hour = now.getUTCHours();
      const minute = now.getUTCMinutes();

      for (const slot of MARKET_CLOSE_SCHEDULE_UTC) {
        if (hour === slot.hour && minute === slot.minute) {
          const slotKey = slot.markets.join(',');
          if (lastRunBySlot.get(slotKey) === dateKey) continue;
          lastRunBySlot.set(slotKey, dateKey);
          void refreshActiveRecommendations(slot.markets)
            .then((summary) => {
              const total = summary.updated + summary.archived + summary.classified + summary.failed;
              if (total === 0) return;
              const details = [
                `updated=${summary.updated}`,
                `archived=${summary.archived}`,
                `classified=${summary.classified}`,
                ...(summary.failed > 0 ? [`failed=${summary.failed}`] : []),
              ].join(', ');
              console.log(`[auto-refresh] ${slot.label}: ${details}`);
            })
            .catch((err) => {
              console.error(`[auto-refresh] ${slot.label} error:`, err instanceof Error ? err.message : err);
            });
        }
      }
    }, 30_000);
    if (typeof timer.unref === 'function') timer.unref();
  }

  app.post('/api/admin/refresh', async (req, res) => {
    const user = getSessionUser(req);
    if (!user || !user.is_admin) {
      res.status(403).json({ error: 'Not authorised' });
      return;
    }
    const summary = await refreshActiveRecommendations(null);
    res.json({
      summary,
      message: `Prices refreshed: ${summary.updated} updated, ${summary.archived} archived, ${summary.classified} outcomes set, ${summary.failed} not found.`,
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BabaFintek Research preview server listening on http://localhost:${PORT}`);
    startMarketCloseScheduler();
  });
}

startServer();
