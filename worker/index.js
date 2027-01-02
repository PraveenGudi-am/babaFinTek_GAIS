import {
  SECURITY_HEADERS,
  SITE,
  applyHtmlSecurityHeaders,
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
  handleChangePassword,
  handleDeleteAccount,
  handleEmailOtpRequest,
  handleEmailOtpVerify,
  handleExportAccountData,
  handleForgotPassword,
  handleGoogleCallback,
  handleGoogleStart,
  handleLogin,
  handleLogout,
  handleResendVerification,
  handleResetPassword,
  handleResetStatus,
  handleRevokeAllSessions,
  handleSignup,
  handleVerifyEmail,
  hasEmailProvider,
} from './auth.js';
import {
  cleanupExpiredAuthRecords,
  handleAdminAuditLogs,
  handleAdminDeleteUser,
  handleAdminListUsers,
  handleAdminRevokeUserSessions,
  handleAdminSetUserStatus,
  recordAuditLog,
} from './admin.js';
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
  evaluateLifecycle,
  evaluateOutcome,
  fetchDailyCandles,
  fetchLtp,
  monthsFromHorizon,
} from './market.js';

function parseIsoDateOnly(raw) {
  const s = String(raw || '').trim();
  if (!s) return { value: null, valid: true };
  const datePart = s.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return { value: null, valid: false };
  const d = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== datePart) {
    return { value: null, valid: false };
  }
  return { value: datePart, valid: true };
}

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
  const hasTargetDate = Object.prototype.hasOwnProperty.call(body, 'target_date');
  const parsedTargetDate = parseIsoDateOnly(body.target_date);
  if (hasTargetDate && !parsedTargetDate.valid) {
    return json({ error: 'Enter a valid Target achieved date (YYYY-MM-DD).' }, 400);
  }
  let targetDate = parsedTargetDate.value;

  const hasClosedAt = Object.prototype.hasOwnProperty.call(body, 'closed_at');
  const parsedClosedAt = parseIsoDateOnly(body.closed_at);
  if (hasClosedAt && !parsedClosedAt.valid) {
    return json({ error: 'Enter a valid Closed on date (YYYY-MM-DD).' }, 400);
  }

  const hasExitPrice = Object.prototype.hasOwnProperty.call(body, 'exit_price');
  let exitPriceInput = null;
  if (hasExitPrice) {
    const rawExit = String(body.exit_price ?? '').trim();
    if (rawExit !== '') {
      exitPriceInput = num(rawExit);
      if (exitPriceInput === null || exitPriceInput <= 0) {
        return json({ error: 'Exit price must be a positive number.' }, 400);
      }
    }
  }
  const hasExitReason = Object.prototype.hasOwnProperty.call(body, 'exit_reason');
  const exitReasonInput = hasExitReason ? (String(body.exit_reason || '').trim() || null) : null;

  let outcome = String(body.outcome || '').trim() || null;
  let result = String(body.result || '').trim() || null;

  if (!symbol) return json({ error: 'Stock symbol is required.' }, 400);
  if (buyLow === null || buyHigh === null || buyLow <= 0 || buyHigh < buyLow) {
    return json({ error: 'Enter a valid buy range (low <= high).' }, 400);
  }
  if (outcome && outcome !== 'Hit' && outcome !== 'Miss') outcome = null;
  if (result && result !== 'Success' && result !== 'Failure') result = null;
  if (result && !outcome) outcome = result === 'Success' ? 'Hit' : 'Miss';
  if (outcome && !result) result = outcome === 'Hit' ? 'Success' : 'Failure';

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

  const lifecycle = evaluateLifecycle({ ltp, highPrice, target, stopLoss, horizonEnd });
  const finalOutcome = outcome || (lifecycle.shouldArchive ? lifecycle.outcome : null);
  const finalResult = result || (lifecycle.shouldArchive ? lifecycle.result : null) || (finalOutcome === 'Hit' ? 'Success' : finalOutcome === 'Miss' ? 'Failure' : null);

  if (!hasTargetDate) {
    targetDate = existing?.target_date || null;
    if (!targetDate && target !== null && highPrice !== null && highPrice >= target) {
      targetDate = todayIso();
    }
  }

  let outcomeDate = existing?.outcome_date || null;
  if (finalOutcome && finalOutcome !== existing?.outcome) {
    outcomeDate = todayIso();
  } else if (!finalOutcome) {
    outcomeDate = null;
  }

  const now = new Date().toISOString();

  if (existing) {
    if (lifecycle.shouldArchive && existing.status === 'active') {
      const nextExitPrice = hasExitPrice && exitPriceInput !== null ? exitPriceInput : ltp;
      const nextExitReason = hasExitReason && exitReasonInput ? exitReasonInput : lifecycle.exitReason;
      const nextClosedAt = parsedClosedAt.value ? `${parsedClosedAt.value}T00:00:00.000Z` : now;
      await env.DB.prepare(
        'UPDATE recommendations SET symbol=?, name=?, sector=?, exchange=?, market=?, currency=?, buy_low=?, buy_high=?, target=?, stop_loss=?, ltp=?, entry_price=?, high_price=?, horizon=?, horizon_end=?, risk=?, thesis=?, rec_date=?, target_date=?, outcome=?, outcome_date=?, result=?, status=?, exit_price=?, exit_reason=?, closed_at=?, updated_at=? WHERE id=?'
      )
        .bind(
          symbol, name, sector, exchange, market, currency, buyLow, buyHigh, target, stopLoss, ltp,
          entryPrice, highPrice, horizon, horizonEnd, risk, thesis, recDate, targetDate, finalOutcome,
          outcomeDate, finalResult, 'history', nextExitPrice, nextExitReason, nextClosedAt, now, existing.id
        )
        .run();
      const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(existing.id).first();
      return json({
        recommendation: serializeRecommendation(updated),
        message: `${symbol} saved and moved to history (${nextExitReason}).`,
      });
    }

    const nextExitPrice =
      existing.status === 'history' && hasExitPrice ? exitPriceInput : existing.exit_price ?? null;
    const nextExitReason =
      existing.status === 'history' && hasExitReason ? exitReasonInput : existing.exit_reason ?? null;
    let nextClosedAt = existing.closed_at || null;
    if (existing.status === 'history' && parsedClosedAt.value) {
      const existingDatePart = String(existing.closed_at || '').slice(0, 10);
      nextClosedAt =
        existingDatePart === parsedClosedAt.value
          ? existing.closed_at
          : `${parsedClosedAt.value}T00:00:00.000Z`;
    }

    await env.DB.prepare(
      'UPDATE recommendations SET symbol=?, name=?, sector=?, exchange=?, market=?, currency=?, buy_low=?, buy_high=?, target=?, stop_loss=?, ltp=?, entry_price=?, high_price=?, horizon=?, horizon_end=?, risk=?, thesis=?, rec_date=?, target_date=?, outcome=?, outcome_date=?, result=?, exit_price=?, exit_reason=?, closed_at=?, updated_at=? WHERE id=?'
    )
      .bind(
        symbol, name, sector, exchange, market, currency, buyLow, buyHigh, target, stopLoss, ltp,
        entryPrice, highPrice, horizon, horizonEnd, risk, thesis, recDate, targetDate, finalOutcome,
        outcomeDate, finalResult, nextExitPrice, nextExitReason, nextClosedAt, now, existing.id
      )
      .run();
    const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(existing.id).first();
    return json({ recommendation: serializeRecommendation(updated), message: `${symbol} updated.` });
  }

  const recId = newId();
  if (lifecycle.shouldArchive) {
    const nextExitPrice = hasExitPrice && exitPriceInput !== null ? exitPriceInput : ltp;
    const nextExitReason = hasExitReason && exitReasonInput ? exitReasonInput : lifecycle.exitReason;
    const nextClosedAt = parsedClosedAt.value ? `${parsedClosedAt.value}T00:00:00.000Z` : now;
    await env.DB.prepare(
      'INSERT INTO recommendations (id, symbol, name, sector, exchange, market, currency, buy_low, buy_high, target, stop_loss, ltp, entry_price, high_price, horizon, horizon_end, risk, thesis, rec_date, target_date, outcome, outcome_date, result, status, exit_price, exit_reason, closed_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
    )
      .bind(
        recId, symbol, name, sector, exchange, market, currency, buyLow, buyHigh, target, stopLoss, ltp,
        entryPrice, highPrice, horizon, horizonEnd, risk, thesis, recDate, targetDate, finalOutcome,
        outcomeDate, finalResult, 'history', nextExitPrice, nextExitReason, nextClosedAt, now, now
      )
      .run();
    const created = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(recId).first();
    return json(
      {
        recommendation: serializeRecommendation(created),
        message: `${symbol} added directly to history (${nextExitReason}).`,
      },
      201
    );
  }

  await env.DB.prepare(
    'INSERT INTO recommendations (id, symbol, name, sector, exchange, market, currency, buy_low, buy_high, target, stop_loss, ltp, entry_price, high_price, horizon, horizon_end, risk, thesis, rec_date, target_date, outcome, outcome_date, result, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
  )
    .bind(
      recId, symbol, name, sector, exchange, market, currency, buyLow, buyHigh, target, stopLoss, ltp,
      entryPrice, highPrice, horizon, horizonEnd, risk, thesis, recDate, targetDate, finalOutcome,
      outcomeDate, finalResult, 'active', now, now
    )
    .run();
  const created = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(recId).first();
  return json({ recommendation: serializeRecommendation(created), message: `${symbol} published.` }, 201);
}

async function handleAdminAction(id, request, env) {
  const rec = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(id).first();
  if (!rec) return json({ error: 'Idea not found.' }, 404);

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

  if (act === 'outcome' || act === 'result') {
    const raw = String(body.value || '').trim();
    let nextOutcome = null;
    let nextResult = null;
    if (act === 'result') {
      if (raw !== 'Success' && raw !== 'Failure' && raw !== '') {
        return json({ error: 'Invalid result value.' }, 400);
      }
      nextResult = raw || null;
      nextOutcome = nextResult === 'Success' ? 'Hit' : nextResult === 'Failure' ? 'Miss' : null;
    } else {
      if (raw !== 'Hit' && raw !== 'Miss' && raw !== '') {
        return json({ error: 'Invalid outcome value.' }, 400);
      }
      nextOutcome = raw || null;
      nextResult = nextOutcome === 'Hit' ? 'Success' : nextOutcome === 'Miss' ? 'Failure' : null;
    }
    const nextOutcomeDate = nextOutcome ? todayIso() : null;
    await env.DB.prepare('UPDATE recommendations SET outcome=?, result=?, outcome_date=?, updated_at=? WHERE id=?')
      .bind(nextOutcome, nextResult, nextOutcomeDate, now, id)
      .run();
    const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(id).first();
    return json({
      recommendation: serializeRecommendation(updated),
      message: nextResult
        ? `${rec.symbol} marked as ${nextResult}.`
        : `${rec.symbol} result cleared to Pending.`,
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
    const lifecycle = evaluateLifecycle({
      ltp,
      highPrice,
      target: rec.target,
      stopLoss: rec.stop_loss,
      horizonEnd: rec.horizon_end,
    });
    const autoOutcome = evaluated.outcome || lifecycle.outcome;
    const outcome = rec.outcome || autoOutcome;
    const outcomeDate = rec.outcome_date || (outcome ? todayIso() : null);
    const result = rec.result || lifecycle.result || (outcome === 'Hit' ? 'Success' : outcome === 'Miss' ? 'Failure' : null);

    if (lifecycle.shouldArchive && rec.status === 'active') {
      await env.DB.prepare(
        'UPDATE recommendations SET ltp=?, high_price=?, target_date=?, outcome=?, outcome_date=?, result=?, status=?, exit_price=?, exit_reason=?, closed_at=?, updated_at=? WHERE id=?'
      )
        .bind(ltp, highPrice, targetDate, outcome, outcomeDate, result, 'history', ltp, lifecycle.exitReason, now, now, id)
        .run();
      const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(id).first();
      return json({
        recommendation: serializeRecommendation(updated),
        message: `${rec.symbol} moved to history (${lifecycle.exitReason}).`,
      });
    }

    await env.DB.prepare(
      'UPDATE recommendations SET ltp=?, high_price=?, target_date=?, outcome=?, outcome_date=?, result=?, updated_at=? WHERE id=?'
    )
      .bind(ltp, highPrice, targetDate, outcome, outcomeDate, result, now, id)
      .run();
    const updated = await env.DB.prepare('SELECT * FROM recommendations WHERE id = ?').bind(id).first();
    return json({ recommendation: serializeRecommendation(updated), message: `${rec.symbol} price updated.` });
  }

  return json({ error: 'Unknown action.' }, 400);
}

const CRON_MARKET_MAP = {
  '15 10 * * MON-FRI': ['IN'], // 15:45 IST (NSE/BSE close 15:30 IST)
  '45 16 * * MON-FRI': ['DE'], // 17:45 CET / 18:45 CEST (XETRA close 17:30 local)
  '15 21 * * MON-FRI': ['US'], // 16:15 EST / 17:15 EDT (NYSE/NASDAQ close 16:00 ET)
};

function resolveRecMarket(rec) {
  const ex = String(rec.exchange || 'NSE').trim().toUpperCase();
  return String(
    rec.market || (ex === 'NASDAQ' || ex === 'NYSE' || ex === 'US' ? 'US' : ex === 'XETRA' || ex === 'DE' ? 'DE' : 'IN')
  ).toUpperCase();
}

async function refreshActiveRecommendations(env, markets = null) {
  const rows = await env.DB.prepare("SELECT * FROM recommendations WHERE status = 'active'").all();
  const marketSet = Array.isArray(markets) && markets.length > 0 ? new Set(markets.map((m) => String(m).toUpperCase())) : null;
  const list = (rows.results || []).filter((r) => !marketSet || marketSet.has(resolveRecMarket(r)));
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
    const lifecycle = evaluateLifecycle({
      ltp: price,
      highPrice,
      target: r.target,
      stopLoss: r.stop_loss,
      horizonEnd: r.horizon_end,
    });
    const autoOutcome = evaluated.outcome || lifecycle.outcome;
    const outcome = r.outcome || autoOutcome;
    const outcomeDate = r.outcome_date || (autoOutcome ? todayIso() : null);
    const result = r.result || lifecycle.result || (outcome === 'Hit' ? 'Success' : outcome === 'Miss' ? 'Failure' : null);
    if (autoOutcome && !r.outcome) classified++;

    if (lifecycle.shouldArchive) {
      await env.DB.prepare(
        'UPDATE recommendations SET ltp=?, high_price=?, target_date=?, outcome=?, outcome_date=?, result=?, status=?, exit_price=?, exit_reason=?, closed_at=?, updated_at=? WHERE id=?'
      )
        .bind(price, highPrice, targetDate, outcome, outcomeDate, result, 'history', price, lifecycle.exitReason, now, now, r.id)
        .run();
      archived++;
    } else {
      await env.DB.prepare(
        'UPDATE recommendations SET ltp=?, high_price=?, target_date=?, outcome=?, outcome_date=?, result=?, updated_at=? WHERE id=?'
      )
        .bind(price, highPrice, targetDate, outcome, outcomeDate, result, now, r.id)
        .run();
      updated++;
    }
  }

  return { updated, archived, classified, failed, total: list.length };
}

async function handleRefreshAll(env) {
  const summary = await refreshActiveRecommendations(env, null);
  return json({
    summary: {
      updated: summary.updated,
      archived: summary.archived,
      classified: summary.classified,
      failed: summary.failed,
    },
    message: `Prices refreshed: ${summary.updated} updated, ${summary.archived} archived, ${summary.classified} outcomes set, ${summary.failed} not found.`,
  });
}

async function runScheduledRefresh(cron, env) {
  if (!env || !env.DB) return;
  // Cloudflare accepts both named weekdays and its numeric equivalent (2-6).
  const key = String(cron || '').trim().toUpperCase().replace(/\s+/g, ' ').replace(/ 2-6$/, ' MON-FRI');
  const markets = CRON_MARKET_MAP[key];
  if (!markets) {
    console.warn(JSON.stringify({ event: 'unknown_market_close_cron', cron }));
    return;
  }
  await ensureSchema(env);
  await cleanupExpiredAuthRecords(env);
  const summary = await refreshActiveRecommendations(env, markets);
  console.log(
    JSON.stringify({
      event: 'market_close_refresh',
      cron: cron || 'manual',
      markets: markets || 'ALL',
      ...summary,
      at: new Date().toISOString(),
    })
  );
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
      if (path === '/api/auth/verify-email' && method === 'GET') return handleVerifyEmail(request, env);
      if (path === '/api/auth/resend-verification' && method === 'POST') return handleResendVerification(request, user, env);

      // Self-service account privacy & security endpoints (GDPR / DPDP / CCPA)
      if (path === '/api/account/password' && method === 'POST') return handleChangePassword(request, user, env);
      if (path === '/api/account/export' && method === 'GET') return handleExportAccountData(user, env);
      if (path === '/api/account/sessions/revoke-all' && method === 'POST') return handleRevokeAllSessions(request, user, env);
      if (path === '/api/account' && method === 'DELETE') return handleDeleteAccount(request, user, env);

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
        if (!user) return json({ error: 'Sign in to view ideas.' }, 401);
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
        const res = await handleAdminSave(request, env);
        if (res.ok) {
          await recordAuditLog(env, { actorUserId: user.id, actorEmail: user.email, action: 'admin.recommendation_saved', targetType: 'recommendation', details: 'Saved recommendation' });
        }
        return res;
      }

      if (path === '/api/admin/refresh' && method === 'POST') {
        if (!user || !user.is_admin) return json({ error: 'Not authorised' }, 403);
        const res = await handleRefreshAll(env);
        await recordAuditLog(env, { actorUserId: user.id, actorEmail: user.email, action: 'admin.refresh_all', targetType: 'recommendation', details: 'Manual market refresh' });
        return res;
      }

      const actionMatch = path.match(/^\/api\/admin\/recommendations\/([^/]+)\/action$/);
      if (actionMatch && method === 'POST') {
        if (!user || !user.is_admin) return json({ error: 'Not authorised' }, 403);
        const targetId = decodeURIComponent(actionMatch[1]);
        const res = await handleAdminAction(targetId, request, env);
        if (res.ok) {
          await recordAuditLog(env, { actorUserId: user.id, actorEmail: user.email, action: 'admin.recommendation_action', targetType: 'recommendation', targetId, details: 'Recommendation updated/closed/deleted' });
        }
        return res;
      }

      if (path === '/api/admin/users' && method === 'GET') {
        return handleAdminListUsers(user, env);
      }
      const userStatusMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
      if (userStatusMatch && method === 'POST') {
        return handleAdminSetUserStatus(decodeURIComponent(userStatusMatch[1]), request, user, env);
      }
      const userRevokeMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/revoke-sessions$/);
      if (userRevokeMatch && method === 'POST') {
        return handleAdminRevokeUserSessions(decodeURIComponent(userRevokeMatch[1]), user, env);
      }
      const userDelMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
      if (userDelMatch && method === 'DELETE') {
        return handleAdminDeleteUser(decodeURIComponent(userDelMatch[1]), user, env);
      }
      if (path === '/api/admin/audit-logs' && method === 'GET') {
        return handleAdminAuditLogs(user, env);
      }

      return json({ error: 'API route not found' }, 404);
    }

    // Serve built React SPA assets via Cloudflare Workers Static Assets binding.
    if (env && env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      return applyHtmlSecurityHeaders(assetRes);
    }

    return new Response('Static assets binding ASSETS is not configured.', { status: 500 });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(runScheduledRefresh(event?.cron, env));
  },
};
