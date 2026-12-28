import {
  SECURITY_HEADERS,
  SITE,
  isSameOrigin,
  json,
  newId,
  num,
  readBody,
  todayIso,
} from './config.js';
import { ensureSchema, serializeRecommendation } from './db.js';
import {
  getActiveEmailProvider,
  getUser,
  handleEmailOtpRequest,
  handleEmailOtpVerify,
  handleForgotPassword,
  handleGoogleCallback,
  handleGoogleStart,
  handleLogin,
  handleLogout,
  handleResetPassword,
  handleResetStatus,
  handleSignup,
  hasEmailProvider,
} from './auth.js';
import {
  handleDeletePasskey,
  handleListPasskeys,
  handlePasskeyLoginOptions,
  handlePasskeyLoginVerify,
  handlePasskeyRegisterOptions,
  handlePasskeyRegisterVerify,
} from './passkeys.js';
import {
  handleAppleCallback,
  handleAppleStart,
  handleMicrosoftCallback,
  handleMicrosoftStart,
  isAppleEnabled,
  isMicrosoftEnabled,
} from './oauth.js';
import {
  addMonths,
  evaluateOutcome,
  fetchDailyCandles,
  fetchLtp,
  monthsFromHorizon,
} from './market.js';

async function handleAdminSave(request, env) {
  const body = await readBody(request);
  const id = String(body.id || '').trim();
  const symbol = String(body.symbol || '').trim().toUpperCase();
  const name = String(body.name || '').trim();
  const sector = String(body.sector || '').trim();
  const exchange = String(body.exchange || 'NSE').trim().toUpperCase();
  const market = String(
    body.market || (exchange === 'NASDAQ' || exchange === 'NYSE' ? 'US' : exchange === 'XETRA' ? 'DE' : 'IN')
  ).toUpperCase();
  const currency = String(
    body.currency || (market === 'US' ? 'USD' : market === 'DE' ? 'EUR' : 'INR')
  ).toUpperCase();

  const buyLow = num(body.buy_low);
  const buyHigh = num(body.buy_high);
  const target = num(body.target);
  const stopLoss = num(body.stop_loss);
  let ltp = num(body.ltp);
  const horizon = String(body.horizon || '').trim();
  const risk = String(body.risk || '').trim();
  const thesis = String(body.thesis || '').trim();
  const recDate = String(body.rec_date || '').trim() || todayIso();
  let horizonEnd = String(body.horizon_end || '').trim() || null;
  let targetDate = String(body.target_date || '').trim() || null;
  let outcome = String(body.outcome || '').trim() || null;

  if (!symbol) return json({ error: 'Stock symbol is required.' }, 400);
  if (buyLow === null || buyHigh === null || buyLow <= 0 || buyHigh < buyLow) {
    return json({ error: 'Enter a valid buy range (low <= high).' }, 400);
  }
  if (outcome && outcome !== 'Hit' && outcome !== 'Miss') outcome = null;

  if (ltp === null) {
    const quote = await fetchLtp(symbol, exchange);
    if (quote) ltp = quote.price;
  }

  if (!horizonEnd && horizon) {
    const months = monthsFromHorizon(horizon);
    if (months) horizonEnd = addMonths(recDate, months);
  }

  const existing = id
    ? await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(id).first()
    : null;

  let entryPrice = num(body.entry_price);
  if (entryPrice === null) {
    entryPrice = existing?.entry_price ?? ltp;
  }

  let highPrice = num(body.high_price);
  if (highPrice === null) {
    highPrice = Math.max(Number(existing?.high_price) || 0, Number(ltp) || 0) || null;
  } else if (ltp !== null && ltp > highPrice) {
    highPrice = ltp;
  }

  if (!targetDate && target !== null && highPrice !== null && highPrice >= target) {
    targetDate = todayIso();
  }

  let outcomeDate = existing?.outcome_date || null;
  if (outcome && outcome !== existing?.outcome) {
    outcomeDate = todayIso();
  }

  const now = new Date().toISOString();
  const outOfRange = ltp !== null && ltp > buyHigh;

  if (existing) {
    if (outOfRange && existing.status === 'active') {
      await env.DB.prepare(
        'UPDATE recommendations SET symbol=?, name=?, sector=?, exchange=?, market=?, currency=?, buy_low=?, buy_high=?, target=?, stop_loss=?, ltp=?, entry_price=?, high_price=?, horizon=?, horizon_end=?, risk=?, thesis=?, rec_date=?, target_date=?, outcome=?, outcome_date=?, status=?, exit_price=?, exit_reason=?, closed_at=?, updated_at=? WHERE id=?'
      )
        .bind(
          symbol, name, sector, exchange, market, currency, buyLow, buyHigh, target, stopLoss, ltp,
          entryPrice, highPrice, horizon, horizonEnd, risk, thesis, recDate, targetDate, outcome,
          outcomeDate, 'history', ltp, 'Moved out of buying range', now, now, existing.id
        )
        .run();
      const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(existing.id).first();
      return json({
        recommendation: serializeRecommendation(updated),
        message: `${symbol} saved and moved to history (price above buy range).`,
      });
    }

    await env.DB.prepare(
      'UPDATE recommendations SET symbol=?, name=?, sector=?, exchange=?, market=?, currency=?, buy_low=?, buy_high=?, target=?, stop_loss=?, ltp=?, entry_price=?, high_price=?, horizon=?, horizon_end=?, risk=?, thesis=?, rec_date=?, target_date=?, outcome=?, outcome_date=?, updated_at=? WHERE id=?'
    )
      .bind(
        symbol, name, sector, exchange, market, currency, buyLow, buyHigh, target, stopLoss, ltp,
        entryPrice, highPrice, horizon, horizonEnd, risk, thesis, recDate, targetDate, outcome,
        outcomeDate, now, existing.id
      )
      .run();
    const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(existing.id).first();
    return json({ recommendation: serializeRecommendation(updated), message: `${symbol} updated.` });
  }

  const recId = newId();
  if (outOfRange) {
    await env.DB.prepare(
      'INSERT INTO recommendations (id, symbol, name, sector, exchange, market, currency, buy_low, buy_high, target, stop_loss, ltp, entry_price, high_price, horizon, horizon_end, risk, thesis, rec_date, target_date, outcome, outcome_date, status, exit_price, exit_reason, closed_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
    )
      .bind(
        recId, symbol, name, sector, exchange, market, currency, buyLow, buyHigh, target, stopLoss, ltp,
        entryPrice, highPrice, horizon, horizonEnd, risk, thesis, recDate, targetDate, outcome,
        outcomeDate, 'history', ltp, 'Moved out of buying range', now, now, now
      )
      .run();
    const created = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(recId).first();
    return json(
      {
        recommendation: serializeRecommendation(created),
        message: `${symbol} added directly to history (price above buy range).`,
      },
      201
    );
  }

  await env.DB.prepare(
    'INSERT INTO recommendations (id, symbol, name, sector, exchange, market, currency, buy_low, buy_high, target, stop_loss, ltp, entry_price, high_price, horizon, horizon_end, risk, thesis, rec_date, target_date, outcome, outcome_date, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  )
    .bind(
      recId, symbol, name, sector, exchange, market, currency, buyLow, buyHigh, target, stopLoss, ltp,
      entryPrice, highPrice, horizon, horizonEnd, risk, thesis, recDate, targetDate, outcome,
      outcomeDate, 'active', now, now
    )
    .run();
  const created = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(recId).first();
  return json({ recommendation: serializeRecommendation(created), message: `${symbol} published.` }, 201);
}

async function handleAdminAction(id, request, env) {
  const rec = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(id).first();
  if (!rec) return json({ error: 'Recommendation not found.' }, 404);

  const body = await readBody(request);
  const act = String(body.act || '').trim();
  const now = new Date().toISOString();

  if (act === 'delete') {
    await env.DB.prepare('DELETE FROM recommendations WHERE id = ?').bind(id).run();
    return json({ ok: true, message: `${rec.symbol} deleted.` });
  }

  if (act === 'close') {
    const exitPrice = rec.ltp !== null && rec.ltp !== undefined ? rec.ltp : rec.buy_high;
    await env.DB.prepare(
      'UPDATE recommendations SET status=?, exit_price=?, exit_reason=?, closed_at=?, updated_at=? WHERE id=?'
    )
      .bind('history', exitPrice, 'Archived by admin', now, now, id)
      .run();
    const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(id).first();
    return json({ recommendation: serializeRecommendation(updated), message: `${rec.symbol} moved to history.` });
  }

  if (act === 'restore') {
    await env.DB.prepare(
      'UPDATE recommendations SET status=?, exit_price=NULL, exit_reason=NULL, closed_at=NULL, updated_at=? WHERE id=?'
    )
      .bind('active', now, id)
      .run();
    const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(id).first();
    return json({ recommendation: serializeRecommendation(updated), message: `${rec.symbol} restored to active.` });
  }

  if (act === 'outcome') {
    const value = String(body.value || '').trim();
    if (value !== 'Hit' && value !== 'Miss') {
      return json({ error: 'Invalid outcome value.' }, 400);
    }
    await env.DB.prepare('UPDATE recommendations SET outcome=?, outcome_date=?, updated_at=? WHERE id=?')
      .bind(value, todayIso(), now, id)
      .run();
    const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(id).first();
    return json({
      recommendation: serializeRecommendation(updated),
      message: `${rec.symbol} marked as target ${value.toLowerCase()}.`,
    });
  }

  if (act === 'ltp') {
    const ltp = num(body.ltp);
    if (ltp === null || ltp <= 0) {
      return json({ error: 'Enter a valid last traded price.' }, 400);
    }
    const evaluated = await evaluateOutcome(rec, ltp);
    const highPrice = evaluated.best;
    const hitTarget = highPrice !== null && rec.target !== null && rec.target !== undefined && highPrice >= Number(rec.target);
    const targetDate = rec.target_date || (hitTarget ? todayIso() : null);
    const autoOutcome = evaluated.outcome;
    const outcome = rec.outcome || autoOutcome;
    const outcomeDate = rec.outcome_date || (autoOutcome ? todayIso() : null);

    if (ltp > Number(rec.buy_high)) {
      await env.DB.prepare(
        'UPDATE recommendations SET ltp=?, high_price=?, target_date=?, outcome=?, outcome_date=?, status=?, exit_price=?, exit_reason=?, closed_at=?, updated_at=? WHERE id=?'
      )
        .bind(ltp, highPrice, targetDate, outcome, outcomeDate, 'history', ltp, 'Moved out of buying range', now, now, id)
        .run();
      const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(id).first();
      return json({
        recommendation: serializeRecommendation(updated),
        message: `${rec.symbol} is above its buy range and was moved to history.`,
      });
    }

    await env.DB.prepare(
      'UPDATE recommendations SET ltp=?, high_price=?, target_date=?, outcome=?, outcome_date=?, updated_at=? WHERE id=?'
    )
      .bind(ltp, highPrice, targetDate, outcome, outcomeDate, now, id)
      .run();
    const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(id).first();
    return json({ recommendation: serializeRecommendation(updated), message: `${rec.symbol} price updated.` });
  }

  return json({ error: 'Unknown action.' }, 400);
}

async function handleRefreshAll(env) {
  const rows = await env.DB.prepare("SELECT * FROM recommendations WHERE status = 'active'").all();
  const list = rows.results || [];
  const now = new Date().toISOString();
  let updated = 0;
  let archived = 0;
  let failed = 0;
  let classified = 0;

  for (const r of list) {
    const quote = await fetchLtp(r.symbol, r.exchange);
    if (!quote) {
      failed++;
      continue;
    }
    const price = quote.price;
    const evaluated = await evaluateOutcome(r, price);
    const highPrice = evaluated.best;
    const hitTarget = highPrice !== null && r.target !== null && r.target !== undefined && highPrice >= Number(r.target);
    const targetDate = r.target_date || (hitTarget ? todayIso() : null);
    const autoOutcome = evaluated.outcome;
    const outcome = r.outcome || autoOutcome;
    const outcomeDate = r.outcome_date || (autoOutcome ? todayIso() : null);
    if (autoOutcome) classified++;

    if (price > Number(r.buy_high)) {
      await env.DB.prepare(
        'UPDATE recommendations SET ltp=?, high_price=?, target_date=?, outcome=?, outcome_date=?, status=?, exit_price=?, exit_reason=?, closed_at=?, updated_at=? WHERE id=?'
      )
        .bind(price, highPrice, targetDate, outcome, outcomeDate, 'history', price, 'Moved out of buying range', now, now, r.id)
        .run();
      archived++;
    } else {
      await env.DB.prepare(
        'UPDATE recommendations SET ltp=?, high_price=?, target_date=?, outcome=?, outcome_date=?, updated_at=? WHERE id=?'
      )
        .bind(price, highPrice, targetDate, outcome, outcomeDate, now, r.id)
        .run();
      updated++;
    }
  }

  return json({
    summary: { updated, archived, classified, failed },
    message: `Prices refreshed: ${updated} updated, ${archived} archived, ${classified} outcomes set, ${failed} not found.`,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let path = url.pathname;
    while (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
    const method = request.method;

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: SECURITY_HEADERS });
    }

    if (path === '/api/health') {
      return json({ status: 'ok', service: SITE.name, time: new Date().toISOString() });
    }

    if (path === '/robots.txt') {
      return new Response(
        ['User-agent: *', 'Disallow: /admin', 'Disallow: /recommendations', 'Disallow: /history', ''].join('\n'),
        { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
      );
    }

    // Handle API & OAuth routes via Worker + D1.
    if (path.startsWith('/api/') || path.startsWith('/auth/')) {
      if (!env || !env.DB) {
        return json({ error: 'Database binding DB is not configured on this Worker.' }, 500);
      }

      // Reject cross-origin browser mutations to protect cookie-authenticated endpoints.
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && path.startsWith('/api/') && !isSameOrigin(request)) {
        return json({ error: 'Cross-origin request rejected.' }, 403);
      }

      await ensureSchema(env);
      const user = await getUser(request, env);
      const googleEnabled = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
      const microsoftEnabled = isMicrosoftEnabled(env);
      const appleEnabled = isAppleEnabled(env);
      const passwordResetEnabled = hasEmailProvider(env);
      const emailOtpEnabled = hasEmailProvider(env);
      const emailProvider = getActiveEmailProvider(env);
      const turnstileSiteKey = env.TURNSTILE_SITE_KEY || null;

      // Auth endpoints
      if (path === '/api/auth/me' && method === 'GET') {
        return json({
          user,
          googleEnabled,
          microsoftEnabled,
          appleEnabled,
          passwordResetEnabled,
          emailOtpEnabled,
          emailProvider,
          turnstileSiteKey,
          previewMode: false,
        });
      }
      if (path === '/api/auth/signup' && method === 'POST') return handleSignup(request, env);
      if (path === '/api/auth/login' && method === 'POST') return handleLogin(request, env);
      if (path === '/api/auth/logout' && method === 'POST') return handleLogout(request, env);
      if (path === '/api/auth/forgot-password' && method === 'POST') return handleForgotPassword(request, env);
      if (path === '/api/auth/reset-status' && method === 'GET') return handleResetStatus(request, env);
      if (path === '/api/auth/reset-password' && method === 'POST') return handleResetPassword(request, env);

      // Passwordless Magic Link / 6-digit Email OTP endpoints
      if (path === '/api/auth/email-otp/request' && method === 'POST') return handleEmailOtpRequest(request, env);
      if (path === '/api/auth/email-otp/verify' && method === 'POST') return handleEmailOtpVerify(request, env);

      // Passkeys / WebAuthn endpoints
      if (path === '/api/auth/passkeys' && method === 'GET') return handleListPasskeys(user, env);
      const delPkMatch = path.match(/^\/api\/auth\/passkeys\/([^/]+)$/);
      if (delPkMatch && method === 'DELETE') return handleDeletePasskey(decodeURIComponent(delPkMatch[1]), user, env);
      if (path === '/api/auth/passkey/register/options' && method === 'POST') return handlePasskeyRegisterOptions(request, user, env);
      if (path === '/api/auth/passkey/register/verify' && method === 'POST') return handlePasskeyRegisterVerify(request, user, env);
      if (path === '/api/auth/passkey/login/options' && method === 'POST') return handlePasskeyLoginOptions(request, env);
      if (path === '/api/auth/passkey/login/verify' && method === 'POST') return handlePasskeyLoginVerify(request, env);

      // Social OAuth endpoints
      if (path === '/auth/google' && method === 'GET') return handleGoogleStart(request, env);
      if (path === '/auth/google/callback' && method === 'GET') return handleGoogleCallback(request, env);
      if (path === '/auth/microsoft' && method === 'GET') return handleMicrosoftStart(request, env);
      if (path === '/auth/microsoft/callback' && method === 'GET') return handleMicrosoftCallback(request, env);
      if (path === '/auth/apple' && method === 'GET') return handleAppleStart(request, env);
      if (path === '/auth/apple/callback' && method === 'POST') return handleAppleCallback(request, env);

      // Member endpoints
      if (path === '/api/recommendations' && method === 'GET') {
        if (!user) return json({ error: 'Sign in to view recommendations.' }, 401);
        const rows = await env.DB.prepare(
          "SELECT * FROM recommendations WHERE status = 'active' ORDER BY updated_at DESC"
        ).all();
        const serialized = (rows.results || []).map(serializeRecommendation);
        const enriched = await Promise.all(
          serialized.map(async (rec) => {
            const quote = await fetchLtp(rec.symbol, rec.exchange);
            return { ...rec, day_change_pct: quote?.day_change_pct ?? null };
          })
        );
        return json({ rows: enriched });
      }

      if (path === '/api/history' && method === 'GET') {
        if (!user) return json({ error: 'Sign in to view history.' }, 401);
        const rows = await env.DB.prepare(
          "SELECT * FROM recommendations WHERE status = 'history' ORDER BY closed_at DESC"
        ).all();
        return json({ rows: (rows.results || []).map(serializeRecommendation) });
      }

      if (path === '/api/chart' && method === 'GET') {
        if (!user) return json({ error: 'Sign in to view price charts.' }, 401);
        const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
        const exchange = (url.searchParams.get('exchange') || 'NSE').trim();
        const range = (url.searchParams.get('range') || '6mo').trim();
        if (!symbol) return json({ error: 'symbol is required' }, 400);
        const chart = await fetchDailyCandles(symbol, exchange, range);
        if (!chart) return json({ error: `No chart data found for ${symbol}` }, 404);
        return json(chart);
      }

      // Admin endpoints
      if (path === '/api/ltp' && method === 'GET') {
        if (!user || !user.is_admin) return json({ error: 'Not authorised' }, 403);
        const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
        const exchange = (url.searchParams.get('exchange') || 'NSE').trim();
        if (!symbol) return json({ error: 'symbol is required' }, 400);
        const quote = await fetchLtp(symbol, exchange);
        if (!quote) return json({ error: `No price found for ${symbol}` }, 404);
        return json(quote);
      }

      if (path === '/api/admin/recommendations' && method === 'POST') {
        if (!user || !user.is_admin) return json({ error: 'Not authorised' }, 403);
        return handleAdminSave(request, env);
      }

      if (path === '/api/admin/refresh' && method === 'POST') {
        if (!user || !user.is_admin) return json({ error: 'Not authorised' }, 403);
        return handleRefreshAll(env);
      }

      const actionMatch = path.match(/^\/api\/admin\/recommendations\/([^/]+)\/action$/);
      if (actionMatch && method === 'POST') {
        if (!user || !user.is_admin) return json({ error: 'Not authorised' }, 403);
        return handleAdminAction(decodeURIComponent(actionMatch[1]), request, env);
      }

      return json({ error: 'API route not found' }, 404);
    }

    // Serve built React SPA assets via Cloudflare Workers Static Assets binding.
    if (env && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Static assets binding ASSETS is not configured.', { status: 500 });
  },
};
