import {
  COOKIE_NAME,
  PBKDF2_ITERATIONS,
  SESSION_DAYS,
  b64,
  isValidEmail,
  json,
  newId,
  newToken,
  parseCookies,
  readBody,
  redirect,
  sessionCookie,
} from './config.js';
import { serializeUser } from './db.js';

export function adminEmails(env) {
  return String(env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(env, email) {
  return adminEmails(env).includes(String(email || '').trim().toLowerCase());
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
  if (!stored) return false;
  const parts = String(stored).split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  const salt = Uint8Array.from(atob(parts[2]), (c) => c.charCodeAt(0));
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
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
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

export async function handleSignup(request, env) {
  const body = await readBody(request);
  const name = String(body.name || '').trim().slice(0, 120);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (!isValidEmail(email)) return json({ error: 'Enter a valid email address.' }, 400);
  if (password.length < 8) return json({ error: 'Password must be at least 8 characters.' }, 400);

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
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (!isValidEmail(email) || !password) {
    return json({ error: 'Enter your email and password.' }, 400);
  }

  const row = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!row) {
    return json({ error: 'Invalid email or password.' }, 401);
  }
  if (!row.password_hash) {
    return json(
      { error: 'This account uses Google sign-in. Use Continue with Google instead.' },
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
    return redirect('/login?err=' + encodeURIComponent('Google sign-in is not configured yet. Use email and password.'));
  }
  const state = newToken();
  const authUrl =
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: `${url.origin}/auth/google/callback`,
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

  if (!code || !state || cookies.bf_state !== state) {
    return redirect('/login?err=' + encodeURIComponent('Google sign-in could not be verified. Please try again.'));
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${url.origin}/auth/google/callback`,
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
