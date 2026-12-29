import { todayIso } from './config.js';

const USER_AGENT = 'Mozilla/5.0 (compatible; BabaFintekResearch/2.0)';

/**
 * Resolves Yahoo Finance ticker suffixes by exchange.
 * Ready for future expansion to US (NYSE/NASDAQ) and Germany/EU (XETRA).
 */
export function yahooSuffixes(exchange) {
  const ex = String(exchange || 'NSE').toUpperCase();
  if (ex === 'BSE') return ['.BO', '.NS'];
  if (ex === 'NASDAQ' || ex === 'NYSE' || ex === 'US') return [''];
  if (ex === 'XETRA' || ex === 'DE') return ['.DE'];
  return ['.NS', '.BO'];
}

export function monthsFromHorizon(horizon) {
  const text = String(horizon || '').toLowerCase().trim();
  if (!text) return null;
  const matches = text.match(/(\d+(?:\.\d+)?)/g);
  if (!matches || !matches.length) return null;
  let best = 0;
  for (const m of matches) {
    const val = Number(m);
    if (Number.isFinite(val) && val > best) best = val;
  }
  if (best <= 0) return null;
  if (text.includes('year')) best *= 12;
  if (best > 120) return null;
  return Math.round(best);
}

export function addMonths(isoDate, months) {
  const parts = String(isoDate || '').slice(0, 10).split('-');
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return new Date(Date.UTC(y, m - 1 + months, d)).toISOString().slice(0, 10);
}

function computeDayChangePct(result, price) {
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
    const closes = rawCloses.filter((v) => typeof v === 'number' && Number.isFinite(v) && v > 0);
    if (closes.length >= 2) {
      const prev = closes[closes.length - 2];
      const latest = closes[closes.length - 1];
      return Math.round((((latest - prev) / prev) * 100) * 100) / 100;
    }
  }
  return null;
}

export async function fetchLtp(symbol, exchange) {
  const clean = String(symbol || '').trim().toUpperCase();
  if (!clean) return null;
  const suffixes = yahooSuffixes(exchange);
  for (const suffix of suffixes) {
    const ticker = clean.includes('.') ? clean : clean + suffix;
    try {
      const res = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=5d`,
        { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } }
      );
      if (!res.ok) continue;
      const data = await res.json();
      const result = data?.chart?.result?.[0];
      const meta = result?.meta;
      const price = meta?.regularMarketPrice;
      if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
        return {
          symbol: clean,
          exchange: suffix === '.BO' ? 'BSE' : suffix === '.DE' ? 'XETRA' : suffix === '' ? (exchange || 'US') : 'NSE',
          price: Math.round(price * 100) / 100,
          day_change_pct: computeDayChangePct(result, price),
          currency: meta.currency || (suffix === '.DE' ? 'EUR' : suffix === '' ? 'USD' : 'INR'),
          ticker,
          source: 'Yahoo Finance (delayed)',
        };
      }
    } catch {
      // Try next exchange suffix.
    }
  }
  return null;
}

export async function fetchHighSince(symbol, exchange, fromIso, toIso) {
  if (!symbol || !fromIso || !toIso) return null;
  const p1 = Math.floor(new Date(String(fromIso).slice(0, 10) + 'T00:00:00Z').getTime() / 1000);
  const p2 = Math.floor(new Date(String(toIso).slice(0, 10) + 'T23:59:59Z').getTime() / 1000);
  if (!Number.isFinite(p1) || !Number.isFinite(p2) || p2 <= p1) return null;

  for (const suffix of yahooSuffixes(exchange)) {
    const ticker = String(symbol).includes('.') ? symbol : symbol + suffix;
    try {
      const res = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?period1=${p1}&period2=${p2}&interval=1d`,
        { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } }
      );
      if (!res.ok) continue;
      const data = await res.json();
      const highs = data?.chart?.result?.[0]?.indicators?.quote?.[0]?.high;
      if (!Array.isArray(highs) || !highs.length) continue;
      let best = 0;
      for (const h of highs) {
        if (typeof h === 'number' && h > best) best = h;
      }
      if (best > 0) return Math.round(best * 100) / 100;
    } catch {
      // Try next suffix.
    }
  }
  return null;
}

export async function fetchDailyCandles(symbol, exchange, range = '6mo') {
  const clean = String(symbol || '').trim().toUpperCase();
  if (!clean) return null;
  const allowedRanges = new Set(['1mo', '3mo', '6mo', '1y', '2y']);
  const safeRange = allowedRanges.has(range) ? range : '6mo';

  for (const suffix of yahooSuffixes(exchange)) {
    const ticker = clean.includes('.') ? clean : clean + suffix;
    try {
      const res = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=${safeRange}&interval=1d`,
        { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } }
      );
      if (!res.ok) continue;
      const data = await res.json();
      const result = data?.chart?.result?.[0];
      const timestamps = result?.timestamp;
      const quote = result?.indicators?.quote?.[0];
      if (!Array.isArray(timestamps) || !quote) continue;
      const points = [];
      for (let i = 0; i < timestamps.length; i++) {
        const close = quote.close?.[i];
        const high = quote.high?.[i];
        const low = quote.low?.[i];
        if (typeof close === 'number' && Number.isFinite(close)) {
          points.push({
            date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10),
            close: Math.round(close * 100) / 100,
            high: typeof high === 'number' ? Math.round(high * 100) / 100 : Math.round(close * 100) / 100,
            low: typeof low === 'number' ? Math.round(low * 100) / 100 : Math.round(close * 100) / 100,
          });
        }
      }
      if (points.length) {
        return {
          symbol: clean,
          ticker,
          currency: result?.meta?.currency || 'INR',
          source: 'Yahoo Finance (delayed)',
          points,
        };
      }
    } catch {
      // Try next suffix.
    }
  }
  return null;
}

export async function evaluateOutcome(rec, price) {
  let best = Math.max(Number(rec.high_price) || 0, Number(price) || 0);
  let outcome = null;
  const hasTarget = rec.target !== null && rec.target !== undefined;
  const hasStop = rec.stop_loss !== null && rec.stop_loss !== undefined;
  const expired = Boolean(rec.horizon_end && String(rec.horizon_end) <= todayIso());

  if (!rec.outcome && expired && hasTarget) {
    const from = rec.rec_date || rec.created_at;
    const historical = await fetchHighSince(rec.symbol, rec.exchange, from, rec.horizon_end);
    if (historical && historical > best) best = historical;
    if (best > 0) outcome = best >= Number(rec.target) ? 'Hit' : 'Miss';
  } else if (!rec.outcome && hasTarget && best > 0 && best >= Number(rec.target)) {
    outcome = 'Hit';
  } else if (!rec.outcome && hasStop && price !== null && price !== undefined && Number(price) <= Number(rec.stop_loss)) {
    outcome = 'Miss';
  }
  return { outcome, best: best > 0 ? Math.round(best * 100) / 100 : null };
}

/**
 * Evaluates whether a recommendation should stay active or move to history.
 * A recommendation stays active until one of three conditions is met:
 * 1) Target achieved (high_price >= target or ltp >= target) -> Success / Hit
 * 2) Stop loss hit (ltp <= stop_loss) -> Failure / Miss
 * 3) Horizon date reached (horizon_end <= today) -> Success if target hit, else Failure (if target set)
 */
export function evaluateLifecycle({ ltp, highPrice, target, stopLoss, horizonEnd }) {
  const today = todayIso();
  const hasTarget = target !== null && target !== undefined && Number.isFinite(Number(target));
  const hasStop = stopLoss !== null && stopLoss !== undefined && Number.isFinite(Number(stopLoss));
  const t = hasTarget ? Number(target) : null;
  const sl = hasStop ? Number(stopLoss) : null;
  const cur = ltp !== null && ltp !== undefined && Number.isFinite(Number(ltp)) ? Number(ltp) : null;
  const peak = highPrice !== null && highPrice !== undefined && Number.isFinite(Number(highPrice)) ? Number(highPrice) : null;

  if (t !== null && ((cur !== null && cur >= t) || (peak !== null && peak >= t))) {
    return { shouldArchive: true, exitReason: 'Target achieved', outcome: 'Hit', result: 'Success' };
  }
  if (sl !== null && cur !== null && cur <= sl) {
    return { shouldArchive: true, exitReason: 'Stop loss hit', outcome: 'Miss', result: 'Failure' };
  }
  if (horizonEnd && String(horizonEnd).slice(0, 10) <= today) {
    const hit = t !== null && peak !== null && peak >= t;
    return {
      shouldArchive: true,
      exitReason: 'Horizon date reached',
      outcome: t !== null ? (hit ? 'Hit' : 'Miss') : null,
      result: t !== null ? (hit ? 'Success' : 'Failure') : null,
    };
  }
  return { shouldArchive: false, exitReason: null, outcome: null, result: null };
}
