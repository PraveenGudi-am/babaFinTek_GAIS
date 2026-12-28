import {
  COOKIE_NAME,
  EMAIL_OTP_MINUTES,
  OTP_MAX_ATTEMPTS,
  PBKDF2_ITERATIONS,
  RESET_TOKEN_MINUTES,
  SESSION_DAYS,
  b64,
  checkRateLimit,
  clientIpKey,
  generateOtpCode,
  isValidEmail,
  json,
  newId,
  newToken,
  parseCookies,
  readBody,
  redirect,
  resolveAppOrigin,
  sessionCookie,
  sha256Hex,
  timingSafeEqualStr,
  validatePassword,
  verifyTurnstile,
} from './config.js';
import { serializeUser } from './db.js';

const FORGOT_GENERIC_MESSAGE =
  'If an account exists for that email address, a password reset link has been sent. Check your inbox and spam folder.';

const OTP_GENERIC_MESSAGE =
  'If that email address is reachable, we have sent a 6-digit sign-in code and a one-click link. Check your inbox and spam folder.';

export function adminEmails(env) {
  return String(env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(env, email) {
  return adminEmails(env).includes(String(email || '').trim().toLowerCase());
}

export function hasEmailProvider(env) {
  return Boolean(env?.RESEND_API_KEY);
}

export function getActiveEmailProvider(env) {
  if (env?.RESEND_API_KEY) return 'resend';
  return null;
}

function escapeHtmlAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function hashPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

export async function verifyPassword(password, stored) {
  if (!stored || typeof password !== 'string') return false;
  const parts = String(stored).split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 10000 || iterations > 500000) return false;
  let salt;
  try {
    salt = Uint8Array.from(atob(parts[2]), (c) => c.charCodeAt(0));
  } catch {
    return false;
  }
  const expected = parts[3];
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    256
  );
  const actual = b64(new Uint8Array(bits));
  return timingSafeEqualStr(actual, expected);
}

export async function getUser(request, env) {
  const cookies = parseCookies(request);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  const row = await env.DB.prepare(
    'SELECT u.id, u.email, u.name, u.provider, u.is_admin, u.role, s.expires_at ' +
      'FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'
  )
    .bind(token)
    .first();
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return null;
  }
  return serializeUser(row);
}

export async function createSession(env, userId) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400 * 1000).toISOString();
  await env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)')
    .bind(token, userId, expiresAt)
    .run();
  return token;
}

/**
 * Optional HTTP email dispatcher (currently supports Resend when configured).
 * Never logs or returns API keys or secret tokens.
 */
async function sendTransactionalEmail(env, { toEmail, subject, textBody, htmlBody }) {
  const fromHeader = String(env?.EMAIL_FROM || 'BabaFintek Research <no-reply@babafintek.com>').trim();

  if (env?.RESEND_API_KEY) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromHeader,
          to: [toEmail],
          subject,
          text: textBody,
          html: htmlBody,
        }),
      });
      if (!resp.ok) return { sent: false, provider: 'resend', reason: 'provider_error' };
      return { sent: true, provider: 'resend' };
    } catch {
      return { sent: false, provider: 'resend', reason: 'network_error' };
    }
  }

  return { sent: false, provider: null, reason: 'not_configured' };
}

export async function sendResetEmail(env, toEmail, resetUrl) {
  const safeHref = escapeHtmlAttr(resetUrl);
  return sendTransactionalEmail(env, {
    toEmail,
    subject: 'Reset your BabaFintek Research password',
    textBody: [
      'Hello,',
      '',
      'We received a request to reset the password for your BabaFintek Research account.',
      `Use the link below within ${RESET_TOKEN_MINUTES} minutes to set a new password:`,
      '',
      resetUrl,
      '',
      'If you did not request this, you can safely ignore this email. Your account remains unchanged.',
      '',
      '— BabaFintek Research',
    ].join('\n'),
    htmlBody:
      '<div style="font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#181A1F;max-width:520px">' +
      '<h2 style="margin:0 0 12px;font-weight:600">Reset your password</h2>' +
      `<p>We received a request to reset the password for your BabaFintek Research account. Click the button below within ${RESET_TOKEN_MINUTES} minutes to choose a new password:</p>` +
      `<p style="margin:24px 0"><a href="${safeHref}" style="background:#144A86;color:#ffffff;padding:11px 20px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block">Choose new password</a></p>` +
      `<p style="font-size:12px;color:#5E6470">Or copy this link into your browser:<br>${safeHref}</p>` +
      '<p style="font-size:12px;color:#5E6470;margin-top:20px">If you did not request this reset, you can safely ignore this email.</p>' +
      '</div>',
  });
}

export async function sendEmailOtp(env, toEmail, otpCode, magicUrl) {
  const safeHref = escapeHtmlAttr(magicUrl);
  const safeCode = escapeHtmlAttr(otpCode);
  return sendTransactionalEmail(env, {
    toEmail,
    subject: `${otpCode} is your BabaFintek Research sign-in code`,
    textBody: [
      'Hello,',
      '',
      `Your 6-digit sign-in code is: ${otpCode}`,
      '',
      'Or click this one-click sign-in link:',
      magicUrl,
      '',
      `Both expire in ${EMAIL_OTP_MINUTES} minutes and can only be used once.`,
      'If you did not request this sign-in email, you can safely ignore it.',
      '',
      '— BabaFintek Research',
    ].join('\n'),
    htmlBody:
      '<div style="font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#181A1F;max-width:520px">' +
      '<h2 style="margin:0 0 12px;font-weight:600">Sign in to BabaFintek Research</h2>' +
      `<p>Enter this 6-digit code (valid for ${EMAIL_OTP_MINUTES} minutes):</p>` +
      `<p style="margin:18px 0;font-family:ui-monospace,monospace;font-size:28px;font-weight:700;letter-spacing:0.2em;color:#144A86">${safeCode}</p>` +
      `<p>Or sign in directly with one click:</p>` +
      `<p style="margin:20px 0"><a href="${safeHref}" style="background:#144A86;color:#ffffff;padding:11px 20px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block">Sign in now</a></p>` +
      '<p style="font-size:12px;color:#5E6470;margin-top:20px">If you did not request this email, you can safely ignore it.</p>' +
      '</div>',
  });
}

export async function handleSignup(request, env) {
  const ip = clientIpKey(request);
  const rl = checkRateLimit(`signup:${ip}`, 15, 10 * 60_000);
  if (!rl.allowed) {
    return json(
      { error: 'Too many signup attempts. Please wait a few minutes and try again.' },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  const body = await readBody(request);
  const turnstile = await verifyTurnstile(env, body?.turnstileToken, ip);
  if (!turnstile.ok) return json({ error: turnstile.error }, 400);

  const name = String(body?.name || '').trim().slice(0, 120);
  const email = String(body?.email || '').trim().toLowerCase();
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!isValidEmail(email)) return json({ error: 'Enter a valid email address.' }, 400);
  const pwCheck = validatePassword(password);
  if (!pwCheck.ok) return json({ error: pwCheck.error }, 400);

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) return json({ error: 'An account with this email already exists.' }, 409);

  const id = newId();
  const passwordHash = await hashPassword(password);
  const isAdmin = isAdminEmail(env, email) ? 1 : 0;
  const role = isAdmin ? 'admin' : 'member';
  const now = new Date().toISOString();

  await env.DB.prepare(
    'INSERT INTO users (id, email, name, password_hash, provider, is_admin, role, created_at) VALUES (?,?,?,?,?,?,?,?)'
  )
    .bind(id, email, name, passwordHash, 'email', isAdmin, role, now)
    .run();

  const token = await createSession(env, id);
  const isHttps = new URL(request.url).protocol === 'https:';
  return json(
    { user: { id, email, name, provider: 'email', is_admin: isAdmin === 1, role } },
    201,
    { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400, isHttps) }
  );
}

export async function handleLogin(request, env) {
  const body = await readBody(request);
  const email = String(body?.email || '').trim().toLowerCase();
  const password = typeof body?.password === 'string' ? body.password : '';

  const rlIp = checkRateLimit(`login-ip:${clientIpKey(request)}`, 30, 10 * 60_000);
  const rlEmail = email ? checkRateLimit(`login-email:${email}`, 12, 10 * 60_000) : { allowed: true };
  if (!rlIp.allowed || !rlEmail.allowed) {
    return json({ error: 'Too many sign-in attempts. Please wait a few minutes.' }, 429);
  }

  if (!isValidEmail(email) || !password) {
    return json({ error: 'Enter your email and password.' }, 400);
  }

  const row = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!row) {
    return json({ error: 'Invalid email or password.' }, 401);
  }
  if (!row.password_hash) {
    return json(
      { error: 'This account does not have a password yet. Use Magic Link / Email Code, Passkey, social sign-in, or Forgot password to set one.' },
      401
    );
  }
  if (!(await verifyPassword(password, row.password_hash))) {
    return json({ error: 'Invalid email or password.' }, 401);
  }

  let isAdmin = Number(row.is_admin) === 1;
  if (!isAdmin && isAdminEmail(env, email)) {
    isAdmin = true;
    await env.DB.prepare('UPDATE users SET is_admin = 1, role = ? WHERE id = ?')
      .bind('admin', row.id)
      .run();
  }

  const token = await createSession(env, row.id);
  const isHttps = new URL(request.url).protocol === 'https:';
  return json(
    { user: serializeUser({ ...row, is_admin: isAdmin ? 1 : 0 }) },
    200,
    { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400, isHttps) }
  );
}

export async function handleEmailOtpRequest(request, env) {
  const ip = clientIpKey(request);
  const body = await readBody(request);
  const email = String(body?.email || '').trim().toLowerCase();

  if (!isValidEmail(email)) {
    return json({ error: 'Enter a valid email address.' }, 400);
  }

  const turnstile = await verifyTurnstile(env, body?.turnstileToken, ip);
  if (!turnstile.ok) return json({ error: turnstile.error }, 400);

  const rlIp = checkRateLimit(`otp-req-ip:${ip}`, 20, 15 * 60_000);
  const rlEmail = checkRateLimit(`otp-req-email:${email}`, 5, 15 * 60_000);
  if (!rlIp.allowed) {
    return json({ error: 'Too many requests. Please wait a few minutes and try again.' }, 429);
  }
  if (!rlEmail.allowed) {
    return json({ ok: true, message: OTP_GENERIC_MESSAGE }, 200);
  }

  const nowIso = new Date().toISOString();
  await env.DB.prepare('DELETE FROM email_otps WHERE expires_at <= ?').bind(nowIso).run();
  await env.DB.prepare('UPDATE email_otps SET used_at = ? WHERE email = ? AND used_at IS NULL')
    .bind(nowIso, email)
    .run();

  const otpCode = generateOtpCode();
  const rawToken = newToken();
  const codeHash = await sha256Hex(`${email}:${otpCode}`);
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + EMAIL_OTP_MINUTES * 60_000).toISOString();

  await env.DB.prepare(
    'INSERT INTO email_otps (id, email, code_hash, token_hash, attempts, expires_at, created_at) VALUES (?,?,?,?,?,?,?)'
  )
    .bind(newId(), email, codeHash, tokenHash, 0, expiresAt, nowIso)
    .run();

  const origin = resolveAppOrigin(request, env);
  const magicUrl = `${origin}/magic-login?token=${encodeURIComponent(rawToken)}`;
  const result = await sendEmailOtp(env, email, otpCode, magicUrl);
  if (!result.sent) {
    console.warn(`Email OTP not delivered (reason=${result.reason}, provider=${result.provider || 'none'}).`);
  }

  return json({ ok: true, message: OTP_GENERIC_MESSAGE }, 200);
}

export async function handleEmailOtpVerify(request, env) {
  const ip = clientIpKey(request);
  const rl = checkRateLimit(`otp-verify:${ip}`, 30, 15 * 60_000);
  if (!rl.allowed) {
    return json({ error: 'Too many verification attempts. Please wait a few minutes.' }, 429);
  }

  const body = await readBody(request);
  const rawToken = String(body?.token || '').trim();
  const email = String(body?.email || '').trim().toLowerCase();
  const code = String(body?.code || '').replace(/\s+/g, '');

  const nowIso = new Date().toISOString();
  let row = null;

  if (rawToken) {
    if (rawToken.length < 20) {
      return json({ error: 'This sign-in link is invalid or incomplete.' }, 400);
    }
    const tokenHash = await sha256Hex(rawToken);
    row = await env.DB.prepare('SELECT * FROM email_otps WHERE token_hash = ?').bind(tokenHash).first();
    if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
      return json({ error: 'This sign-in link is invalid, expired, or already used. Request a new code.' }, 400);
    }
  } else {
    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return json({ error: 'Enter your email address and the 6-digit code from your inbox.' }, 400);
    }
    row = await env.DB.prepare(
      'SELECT * FROM email_otps WHERE email = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1'
    )
      .bind(email)
      .first();

    if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
      return json({ error: 'This code is invalid or has expired. Request a new one.' }, 400);
    }
    const attempts = Number(row.attempts || 0);
    if (attempts >= OTP_MAX_ATTEMPTS) {
      await env.DB.prepare('UPDATE email_otps SET used_at = ? WHERE id = ?').bind(nowIso, row.id).run();
      return json({ error: 'Too many incorrect attempts. Request a new sign-in code.' }, 400);
    }

    const expectedHash = await sha256Hex(`${email}:${code}`);
    if (!timingSafeEqualStr(expectedHash, row.code_hash)) {
      const nextAttempts = attempts + 1;
      if (nextAttempts >= OTP_MAX_ATTEMPTS) {
        await env.DB.prepare('UPDATE email_otps SET attempts = ?, used_at = ? WHERE id = ?')
          .bind(nextAttempts, nowIso, row.id)
          .run();
        return json({ error: 'Too many incorrect attempts. Request a new sign-in code.' }, 400);
      }
      await env.DB.prepare('UPDATE email_otps SET attempts = ? WHERE id = ?')
        .bind(nextAttempts, row.id)
        .run();
      return json({ error: 'Incorrect 6-digit code. Please check your email and try again.' }, 401);
    }
  }

  // Atomically claim the OTP/magic link so concurrent replays cannot both succeed.
  const claim = await env.DB.prepare('UPDATE email_otps SET used_at = ? WHERE id = ? AND used_at IS NULL')
    .bind(nowIso, row.id)
    .run();
  if (claim?.meta && typeof claim.meta.changes === 'number' && claim.meta.changes === 0) {
    return json({ error: 'This sign-in code or link was already used.' }, 400);
  }

  const verifiedEmail = String(row.email).trim().toLowerCase();
  let userRow = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(verifiedEmail).first();
  const isAdmin = isAdminEmail(env, verifiedEmail) ? 1 : 0;

  if (!userRow) {
    const id = newId();
    const role = isAdmin ? 'admin' : 'member';
    await env.DB.prepare(
      'INSERT INTO users (id, email, name, password_hash, provider, is_admin, role, created_at) VALUES (?,?,?,?,?,?,?,?)'
    )
      .bind(id, verifiedEmail, '', null, 'email-otp', isAdmin, role, nowIso)
      .run();
    userRow = { id, email: verifiedEmail, name: '', provider: 'email-otp', is_admin: isAdmin, role };
  } else if (isAdmin && !Number(userRow.is_admin)) {
    await env.DB.prepare('UPDATE users SET is_admin = 1, role = ? WHERE id = ?')
      .bind('admin', userRow.id)
      .run();
    userRow = { ...userRow, is_admin: 1, role: 'admin' };
  }

  const sid = await createSession(env, userRow.id);
  const isHttps = new URL(request.url).protocol === 'https:';
  return json(
    { user: serializeUser(userRow) },
    200,
    { 'Set-Cookie': sessionCookie(sid, SESSION_DAYS * 86400, isHttps) }
  );
}

export async function handleForgotPassword(request, env) {
  const ip = clientIpKey(request);
  const body = await readBody(request);
  const email = String(body?.email || '').trim().toLowerCase();

  if (!isValidEmail(email)) {
    return json({ error: 'Enter a valid email address.' }, 400);
  }

  const turnstile = await verifyTurnstile(env, body?.turnstileToken, ip);
  if (!turnstile.ok) return json({ error: turnstile.error }, 400);

  const rlIp = checkRateLimit(`forgot-ip:${ip}`, 20, 15 * 60_000);
  const rlEmail = checkRateLimit(`forgot-email:${email}`, 5, 15 * 60_000);
  if (!rlIp.allowed || !rlEmail.allowed) {
    if (!rlIp.allowed) {
      return json({ error: 'Too many requests. Please wait a few minutes and try again.' }, 429);
    }
    return json({ ok: true, message: FORGOT_GENERIC_MESSAGE }, 200);
  }

  const nowIso = new Date().toISOString();
  await env.DB.prepare('DELETE FROM password_resets WHERE expires_at <= ?').bind(nowIso).run();

  const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (user) {
    await env.DB.prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL')
      .bind(nowIso, user.id)
      .run();

    const rawToken = newToken();
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_MINUTES * 60_000).toISOString();

    await env.DB.prepare(
      'INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at) VALUES (?,?,?,?,?)'
    )
      .bind(newId(), user.id, tokenHash, expiresAt, nowIso)
      .run();

    const origin = resolveAppOrigin(request, env);
    const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(rawToken)}`;
    const result = await sendResetEmail(env, email, resetUrl);
    if (!result.sent) {
      console.warn(`Password reset email not delivered (reason=${result.reason}, provider=${result.provider || 'none'}).`);
    }
  }

  return json({ ok: true, message: FORGOT_GENERIC_MESSAGE }, 200);
}

export async function handleResetStatus(request, env) {
  const url = new URL(request.url);
  const rawToken = String(url.searchParams.get('token') || '').trim();
  if (!rawToken || rawToken.length < 20) {
    return json({ valid: false, reason: 'invalid' }, 200);
  }

  const tokenHash = await sha256Hex(rawToken);
  const row = await env.DB.prepare('SELECT * FROM password_resets WHERE token_hash = ?')
    .bind(tokenHash)
    .first();

  if (!row) return json({ valid: false, reason: 'invalid' }, 200);
  if (row.used_at) return json({ valid: false, reason: 'used' }, 200);
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    return json({ valid: false, reason: 'expired' }, 200);
  }

  return json({ valid: true }, 200);
}

export async function handleResetPassword(request, env) {
  const rl = checkRateLimit(`reset:${clientIpKey(request)}`, 20, 15 * 60_000);
  if (!rl.allowed) {
    return json({ error: 'Too many reset attempts. Please wait a few minutes.' }, 429);
  }

  const body = await readBody(request);
  const rawToken = String(body?.token || '').trim();
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!rawToken || rawToken.length < 20) {
    return json({ error: 'This reset link is invalid or incomplete. Please request a new one.' }, 400);
  }

  const pwCheck = validatePassword(password);
  if (!pwCheck.ok) {
    return json({ error: pwCheck.error }, 400);
  }

  const tokenHash = await sha256Hex(rawToken);
  const row = await env.DB.prepare('SELECT * FROM password_resets WHERE token_hash = ?')
    .bind(tokenHash)
    .first();

  if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
    return json({ error: 'This reset link is invalid, expired, or already used. Please request a new one.' }, 400);
  }

  const nowIso = new Date().toISOString();
  const claim = await env.DB.prepare('UPDATE password_resets SET used_at = ? WHERE id = ? AND used_at IS NULL')
    .bind(nowIso, row.id)
    .run();
  if (claim?.meta && typeof claim.meta.changes === 'number' && claim.meta.changes === 0) {
    return json({ error: 'This reset link is invalid, expired, or already used. Please request a new one.' }, 400);
  }

  const passwordHash = await hashPassword(password);

  await env.DB.prepare('UPDATE users SET password_hash = ?, password_updated_at = ? WHERE id = ?')
    .bind(passwordHash, nowIso, row.user_id)
    .run();

  await env.DB.prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL')
    .bind(nowIso, row.user_id)
    .run();

  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?')
    .bind(row.user_id)
    .run();

  const isHttps = new URL(request.url).protocol === 'https:';
  return json(
    { ok: true, message: 'Password updated. Please sign in with your new password.' },
    200,
    { 'Set-Cookie': sessionCookie('', 0, isHttps) }
  );
}

export async function handleLogout(request, env) {
  const cookies = parseCookies(request);
  if (cookies[COOKIE_NAME]) {
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(cookies[COOKIE_NAME]).run();
  }
  const isHttps = new URL(request.url).protocol === 'https:';
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0, isHttps) });
}

export function handleGoogleStart(request, env) {
  const url = new URL(request.url);
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return redirect('/login?err=' + encodeURIComponent('Google sign-in is not configured yet. Use email and password or email code.'));
  }
  const origin = resolveAppOrigin(request, env);
  const state = newToken();
  const authUrl =
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: `${origin}/auth/google/callback`,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    }).toString();

  return redirect(authUrl, {
    'Set-Cookie': `bf_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
  });
}

export async function handleGoogleCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookies = parseCookies(request);

  if (!code || !state || !cookies.bf_state || !timingSafeEqualStr(cookies.bf_state, state)) {
    return redirect('/login?err=' + encodeURIComponent('Google sign-in could not be verified. Please try again.'));
  }

  try {
    const origin = resolveAppOrigin(request, env);
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${origin}/auth/google/callback`,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      return redirect('/login?err=' + encodeURIComponent('Google token exchange failed.'));
    }
    const tokenData = await tokenRes.json();
    const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!infoRes.ok) {
      return redirect('/login?err=' + encodeURIComponent('Could not read Google profile.'));
    }
    const profile = await infoRes.json();
    const email = String(profile.email || '').trim().toLowerCase();
    const name = String(profile.name || '').trim();
    if (!email || !profile.email_verified) {
      return redirect('/login?err=' + encodeURIComponent('Google account email is not verified.'));
    }

    let user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
    const admin = isAdminEmail(env, email) ? 1 : 0;
    if (!user) {
      const id = newId();
      await env.DB.prepare(
        'INSERT INTO users (id, email, name, password_hash, provider, is_admin, role, created_at) VALUES (?,?,?,?,?,?,?,?)'
      )
        .bind(id, email, name, null, 'google', admin, admin ? 'admin' : 'member', new Date().toISOString())
        .run();
      user = { id };
    } else if (admin && !Number(user.is_admin)) {
      await env.DB.prepare('UPDATE users SET is_admin = 1, role = ? WHERE id = ?')
        .bind('admin', user.id)
        .run();
    }

    const token = await createSession(env, user.id);
    const isHttps = url.protocol === 'https:';
    const headers = new Headers();
    headers.set('Location', '/recommendations');
    headers.append('Set-Cookie', sessionCookie(token, SESSION_DAYS * 86400, isHttps));
    headers.append('Set-Cookie', 'bf_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    return new Response(null, { status: 302, headers });
  } catch {
    return redirect('/login?err=' + encodeURIComponent('Google sign-in failed unexpectedly.'));
  }
}
