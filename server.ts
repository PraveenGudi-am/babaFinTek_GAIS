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
  },
  {
    id: 'preview-member',
    email: 'member@babafintek.com',
    name: 'Preview Member',
    password_hash: null,
    provider: 'preview',
    is_admin: false,
    role: 'member',
  },
];

const sessions = new Map<string, string>();

function todayIso() {
  return new Date().toISOString().slice(0, 10);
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
  if (!stored) return false;
  const [salt, expected] = stored.split('$');
  if (!salt || !expected) return false;
  const actual = crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('base64');
  return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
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
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    provider: user.provider,
    is_admin: user.is_admin,
    role: user.role,
  };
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

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'BabaFintek Research', time: new Date().toISOString(), previewMode: true });
  });

  app.get('/api/auth/me', (req, res) => {
    res.json({ user: getSessionUser(req), googleEnabled: false, previewMode: true });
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

  app.post('/api/auth/signup', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim();
    const password = String(req.body?.password || '');
    if (!email.includes('@') || !email.includes('.')) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    if (users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const isAdmin = previewAdminEmails.includes(email);
    const user: UserRow = {
      id: crypto.randomBytes(8).toString('hex'),
      email,
      name,
      password_hash: hashPassword(password),
      provider: 'email',
      is_admin: isAdmin,
      role: isAdmin ? 'admin' : 'member',
    };
    users.push(user);
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    setSessionCookie(req, res, token);
    res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        provider: user.provider,
        is_admin: isAdmin,
        role: user.role,
      },
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const user = users.find((u) => u.email === email);
    if (!user) {
      res.status(401).json({
        error:
          'No account found in local preview memory (this preview does not connect to your live Cloudflare D1 users). Click Preview as Admin below or create a preview account.',
      });
      return;
    }
    if (!user.password_hash) {
      res.status(401).json({
        error: 'This preview account has no password. Use the Preview sign-in buttons below.',
      });
      return;
    }
    if (!verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (!user.is_admin && previewAdminEmails.includes(email)) {
      user.is_admin = true;
      user.role = 'admin';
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
  });

  app.post('/api/auth/logout', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.bf_sid) sessions.delete(cookies.bf_sid);
    setSessionCookie(req, res, '', 0);
    res.json({ ok: true });
  });

  app.get('/api/recommendations', async (req, res) => {
    if (!getSessionUser(req)) {
      res.status(401).json({ error: 'Sign in to view recommendations.' });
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
      .sort((a, b) => (b.closed_at || '').localeCompare(a.closed_at || ''));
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

    const now = new Date().toISOString();
    const existingIdx = id ? recommendations.findIndex((r) => r.id === id) : -1;
    const existing = existingIdx >= 0 ? recommendations[existingIdx] : null;
    const target = num(body.target);
    const stopLoss = num(body.stop_loss);
    const entryPrice = num(body.entry_price) ?? existing?.entry_price ?? ltp;
    let highPrice = num(body.high_price);
    if (highPrice === null) highPrice = Math.max(existing?.high_price || 0, ltp || 0) || null;
    else if (ltp !== null && ltp > highPrice) highPrice = ltp;

    const targetDate = String(body.target_date || '').trim() || (target !== null && highPrice !== null && highPrice >= target ? todayIso() : null);
    const rawOutcome = String(body.outcome || '').trim();
    const outcome = rawOutcome === 'Hit' || rawOutcome === 'Miss' ? rawOutcome : null;
    const outcomeDate = outcome ? (outcome !== existing?.outcome ? todayIso() : existing?.outcome_date || todayIso()) : null;
    const outOfRange = ltp !== null && ltp > buyHigh;

    if (existing) {
      const archivedNow = outOfRange && existing.status === 'active';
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
        outcome,
        outcome_date: outcomeDate,
        status: archivedNow ? 'history' : existing.status,
        exit_price: archivedNow ? ltp : existing.exit_price,
        exit_reason: archivedNow ? 'Moved out of buying range' : existing.exit_reason,
        closed_at: archivedNow ? now : existing.closed_at,
        updated_at: now,
      };
      recommendations[existingIdx] = updated;
      res.json({
        recommendation: updated,
        message: archivedNow ? `${symbol} saved and moved to history (price above buy range).` : `${symbol} updated.`,
      });
      return;
    }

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
      outcome,
      outcome_date: outcomeDate,
      status: outOfRange ? 'history' : 'active',
      exit_price: outOfRange ? ltp : null,
      exit_reason: outOfRange ? 'Moved out of buying range' : null,
      closed_at: outOfRange ? now : null,
      created_at: now,
      updated_at: now,
    };
    recommendations.unshift(created);
    res.status(201).json({
      recommendation: created,
      message: outOfRange ? `${symbol} added directly to history (price above buy range).` : `${symbol} published.`,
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
      res.status(404).json({ error: 'Recommendation not found.' });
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
    if (act === 'outcome') {
      const value = String(req.body?.value || '').trim();
      if (value !== 'Hit' && value !== 'Miss') {
        res.status(400).json({ error: 'Invalid outcome value.' });
        return;
      }
      rec.outcome = value;
      rec.outcome_date = todayIso();
      rec.updated_at = now;
      res.json({ recommendation: rec, message: `${rec.symbol} marked as target ${value.toLowerCase()}.` });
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
      rec.updated_at = now;
      if (ltp > rec.buy_high) {
        rec.status = 'history';
        rec.exit_price = ltp;
        rec.exit_reason = 'Moved out of buying range';
        rec.closed_at = now;
        res.json({ recommendation: rec, message: `${rec.symbol} is above its buy range and was moved to history.` });
        return;
      }
      res.json({ recommendation: rec, message: `${rec.symbol} price updated.` });
      return;
    }
    res.status(400).json({ error: 'Unknown action.' });
  });

  app.post('/api/admin/refresh', async (req, res) => {
    const user = getSessionUser(req);
    if (!user || !user.is_admin) {
      res.status(403).json({ error: 'Not authorised' });
      return;
    }
    const active = recommendations.filter((r) => r.status === 'active');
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
      if (!r.outcome && r.horizon_end && r.horizon_end <= todayIso() && r.target !== null) {
        r.outcome = r.high_price >= r.target ? 'Hit' : 'Miss';
        r.outcome_date = todayIso();
        classified++;
      }
      r.updated_at = now;
      if (quote.price > r.buy_high) {
        r.status = 'history';
        r.exit_price = quote.price;
        r.exit_reason = 'Moved out of buying range';
        r.closed_at = now;
        archived++;
      } else {
        updated++;
      }
    }

    res.json({
      summary: { updated, archived, classified, failed },
      message: `Prices refreshed: ${updated} updated, ${archived} archived, ${classified} outcomes set, ${failed} not found.`,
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
  });
}

startServer();
