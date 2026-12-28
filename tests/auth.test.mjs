import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  COOKIE_NAME,
  checkRateLimit,
  isSameOrigin,
  isValidEmail,
  newToken,
  resetRateLimits,
  resolveAppOrigin,
  sha256Hex,
  timingSafeEqualStr,
  validatePassword,
} from '../worker/config.js';
import {
  createSession,
  getUser,
  handleForgotPassword,
  handleLogin,
  handleResetPassword,
  handleResetStatus,
  handleSignup,
  hashPassword,
  sendResetEmail,
  verifyPassword,
} from '../worker/auth.js';

/**
 * Minimal parameterized in-memory D1 mock supporting the exact SQL patterns used by worker/auth.js.
 */
function createMockDb() {
  const tables = {
    users: new Map(),
    sessions: new Map(),
    password_resets: new Map(),
  };

  function makeStatement(sql, args = []) {
    const norm = sql.replace(/\s+/g, ' ').trim();
    return {
      bind(...params) {
        return makeStatement(sql, params);
      },
      async first() {
        if (norm.startsWith('SELECT id FROM users WHERE email = ?')) {
          const email = args[0];
          for (const u of tables.users.values()) if (u.email === email) return { id: u.id };
          return null;
        }
        if (norm.startsWith('SELECT * FROM users WHERE email = ?')) {
          const email = args[0];
          for (const u of tables.users.values()) if (u.email === email) return { ...u };
          return null;
        }
        if (norm.startsWith('SELECT u.id, u.email, u.name, u.provider, u.is_admin, u.role, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?')) {
          const s = tables.sessions.get(args[0]);
          if (!s) return null;
          const u = tables.users.get(s.user_id);
          if (!u) return null;
          return {
            id: u.id,
            email: u.email,
            name: u.name,
            provider: u.provider,
            is_admin: u.is_admin,
            role: u.role,
            expires_at: s.expires_at,
          };
        }
        if (norm.startsWith('SELECT * FROM password_resets WHERE token_hash = ?')) {
          for (const r of tables.password_resets.values()) {
            if (r.token_hash === args[0]) return { ...r };
          }
          return null;
        }
        throw new Error(`Mock DB unsupported first(): ${norm}`);
      },
      async run() {
        if (norm.startsWith('INSERT INTO users (')) {
          const [id, email, name, password_hash, provider, is_admin, role, created_at] = args;
          tables.users.set(id, { id, email, name, password_hash, provider, is_admin, role, created_at, password_updated_at: null });
          return { success: true };
        }
        if (norm.startsWith('UPDATE users SET is_admin = 1, role = ? WHERE id = ?')) {
          const u = tables.users.get(args[1]);
          if (u) { u.is_admin = 1; u.role = args[0]; }
          return { success: true };
        }
        if (norm.startsWith('UPDATE users SET password_hash = ?, password_updated_at = ? WHERE id = ?')) {
          const u = tables.users.get(args[2]);
          if (u) { u.password_hash = args[0]; u.password_updated_at = args[1]; }
          return { success: true };
        }
        if (norm.startsWith('INSERT INTO sessions (')) {
          const [token, user_id, expires_at] = args;
          tables.sessions.set(token, { token, user_id, expires_at });
          return { success: true };
        }
        if (norm.startsWith('DELETE FROM sessions WHERE token = ?')) {
          tables.sessions.delete(args[0]);
          return { success: true };
        }
        if (norm.startsWith('DELETE FROM sessions WHERE user_id = ?')) {
          for (const [k, s] of tables.sessions.entries()) {
            if (s.user_id === args[0]) tables.sessions.delete(k);
          }
          return { success: true };
        }
        if (norm.startsWith('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL')) {
          for (const r of tables.password_resets.values()) {
            if (r.user_id === args[1] && !r.used_at) r.used_at = args[0];
          }
          return { success: true };
        }
        if (norm.startsWith('INSERT INTO password_resets (')) {
          const [id, user_id, token_hash, expires_at, created_at] = args;
          tables.password_resets.set(id, { id, user_id, token_hash, expires_at, used_at: null, created_at });
          return { success: true };
        }
        if (norm.startsWith('UPDATE password_resets SET used_at = ? WHERE id = ? AND used_at IS NULL')) {
          const r = tables.password_resets.get(args[1]);
          if (r && !r.used_at) {
            r.used_at = args[0];
            return { success: true, meta: { changes: 1 } };
          }
          return { success: true, meta: { changes: 0 } };
        }
        if (norm.startsWith('UPDATE password_resets SET used_at = ? WHERE id = ?')) {
          const r = tables.password_resets.get(args[1]);
          if (r) r.used_at = args[0];
          return { success: true };
        }
        if (norm.startsWith('DELETE FROM password_resets WHERE expires_at <= ?')) {
          for (const [k, r] of tables.password_resets.entries()) {
            if (r.expires_at <= args[0]) tables.password_resets.delete(k);
          }
          return { success: true };
        }
        throw new Error(`Mock DB unsupported run(): ${norm}`);
      },
    };
  }

  return {
    tables,
    prepare(sql) {
      return makeStatement(sql);
    },
  };
}

function makeRequest(url, { method = 'POST', body, headers = {} } = {}) {
  const init = {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
  };
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  return new Request(url, init);
}

describe('Email validation (EU & international corner cases)', () => {
  it('accepts common European and international email providers', () => {
    const valid = [
      'hans.mueller@gmx.de',
      'anna+invest@t-online.de',
      'user_01@sub.web.de',
      'eltern@freenet.de',
      'famille@orange.fr',
      'UPPER.CASE@GMX.NET',
      'a@b.co',
      'parent-eu@mail.telekom.de',
      '  trimmed@posteo.de  ',
      'first.last@proton.me',
    ];
    for (const email of valid) {
      assert.equal(isValidEmail(email), true, `Expected valid: ${email}`);
    }
  });

  it('rejects malformed, blank, injection, and oversized emails', () => {
    const invalid = [
      '',
      '   ',
      null,
      undefined,
      12345,
      'notanemail',
      'a@b',
      'a@b.',
      'a@.b.de',
      '.a@gmx.de',
      'a.@gmx.de',
      'a..b@gmx.de',
      'a@gmx..de',
      'a b@gmx.de',
      'a\nb@gmx.de',
      'a\rb@gmx.de',
      'a\u0000@gmx.de',
      'a@@gmx.de',
      'a@-gmx.de',
      'a@gmx-.de',
      'a@gmx.d',
      `${'a'.repeat(65)}@gmx.de`,
      `${'a'.repeat(50)}@${'b'.repeat(210)}.de`,
    ];
    for (const email of invalid) {
      assert.equal(isValidEmail(email), false, `Expected invalid: ${String(email)}`);
    }
  });
});

describe('Password validation and PBKDF2 hashing', () => {
  it('validates password length and rejects whitespace-only passwords', () => {
    assert.equal(validatePassword('').ok, false);
    assert.equal(validatePassword('1234567').ok, false);
    assert.equal(validatePassword('        ').ok, false);
    assert.equal(validatePassword('a'.repeat(129)).ok, false);
    assert.equal(validatePassword(null).ok, false);

    assert.equal(validatePassword('abcd1234').ok, true);
    assert.equal(validatePassword('a'.repeat(128)).ok, true);
    assert.equal(validatePassword('München#2025!').ok, true);
  });

  it('hashes with unique salts and preserves leading/trailing spaces verbatim', async () => {
    const pw = ' München#2025 ';
    const h1 = await hashPassword(pw);
    const h2 = await hashPassword(pw);
    assert.notEqual(h1, h2);
    assert.equal(await verifyPassword(pw, h1), true);
    assert.equal(await verifyPassword(pw.trim(), h1), false);
    assert.equal(await verifyPassword('wrong-password', h1), false);
    assert.equal(await verifyPassword(pw, null), false);
    assert.equal(await verifyPassword(pw, 'pbkdf2$bad$data'), false);
    assert.equal(await verifyPassword(pw, 'pbkdf2$100000$!!!$!!!'), false);
  });

  it('compares strings in constant time', () => {
    assert.equal(timingSafeEqualStr('abc123', 'abc123'), true);
    assert.equal(timingSafeEqualStr('abc123', 'abc124'), false);
    assert.equal(timingSafeEqualStr('abc123', 'abc12'), false);
    assert.equal(timingSafeEqualStr('', ''), true);
  });
});

describe('Token hashing, CSRF origin check, and rate limiting', () => {
  beforeEach(() => resetRateLimits());

  it('produces deterministic SHA-256 hex digest distinct from raw token', async () => {
    const raw = newToken();
    assert.ok(raw.length >= 40);
    const h1 = await sha256Hex(raw);
    const h2 = await sha256Hex(raw);
    assert.equal(h1, h2);
    assert.match(h1, /^[0-9a-f]{64}$/);
    assert.notEqual(h1, raw);
  });

  it('enforces same-origin on browser POST requests while allowing missing Origin', () => {
    assert.equal(isSameOrigin(makeRequest('https://babafintek.com/api/auth/login')), true);
    assert.equal(
      isSameOrigin(
        makeRequest('https://babafintek.com/api/auth/login', {
          headers: { Origin: 'https://babafintek.com' },
        })
      ),
      true
    );
    assert.equal(
      isSameOrigin(
        makeRequest('https://babafintek.com/api/auth/login', {
          headers: { Origin: 'https://evil.example' },
        })
      ),
      false
    );
    assert.equal(
      isSameOrigin(
        makeRequest('https://babafintek.com/api/auth/login', {
          headers: { Origin: 'not-a-url' },
        })
      ),
      false
    );
  });

  it('resolves APP_URL safely without falling for malformed config', () => {
    const req = makeRequest('https://babafintek.com/api/auth/forgot-password');
    assert.equal(resolveAppOrigin(req, { APP_URL: 'https://babafintek.com/' }), 'https://babafintek.com');
    assert.equal(resolveAppOrigin(req, { APP_URL: 'javascript:alert(1)' }), 'https://babafintek.com');
    assert.equal(resolveAppOrigin(req, {}), 'https://babafintek.com');
  });

  it('rate-limits bursts per key and resets cleanly', () => {
    assert.equal(checkRateLimit('forgot:a@gmx.de', 2, 1000).allowed, true);
    assert.equal(checkRateLimit('forgot:a@gmx.de', 2, 1000).allowed, true);
    const blocked = checkRateLimit('forgot:a@gmx.de', 2, 1000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);
    assert.equal(checkRateLimit('forgot:b@web.de', 2, 1000).allowed, true);
  });
});

describe('Password reset & EU email auth flows (worker/auth.js)', () => {
  let originalFetch;

  beforeEach(() => {
    resetRateLimits();
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('signs up EU email users, normalizes case, promotes admins, and blocks duplicates', async () => {
    const env = { DB: createMockDb(), ADMIN_EMAILS: 'avinashbarai@gmail.com' };

    const res1 = await handleSignup(
      makeRequest('https://babafintek.com/api/auth/signup', {
        body: { name: 'Hans Müller', email: 'Hans.Mueller@GMX.DE', password: ' München#2025 ' },
      }),
      env
    );
    assert.equal(res1.status, 201);
    const body1 = await res1.json();
    assert.equal(body1.user.email, 'hans.mueller@gmx.de');
    assert.equal(body1.user.is_admin, false);

    // Duplicate email with different case -> 409
    const dup = await handleSignup(
      makeRequest('https://babafintek.com/api/auth/signup', {
        body: { name: 'Hans', email: 'hans.mueller@gmx.de', password: 'AnotherPassword1' },
      }),
      env
    );
    assert.equal(dup.status, 409);

    // Exact password with spaces works; trimmed password fails
    const badLogin = await handleLogin(
      makeRequest('https://babafintek.com/api/auth/login', {
        body: { email: 'hans.mueller@gmx.de', password: 'München#2025' },
      }),
      env
    );
    assert.equal(badLogin.status, 401);

    const okLogin = await handleLogin(
      makeRequest('https://babafintek.com/api/auth/login', {
        body: { email: 'hans.mueller@gmx.de', password: ' München#2025 ' },
      }),
      env
    );
    assert.equal(okLogin.status, 200);
  });

  it('completes non-enumerating forgot -> status -> reset flow and revokes all existing sessions', async () => {
    const db = createMockDb();
    const capturedEmails = [];
    globalThis.fetch = async (url, init) => {
      capturedEmails.push({ url: String(url), init });
      return new Response(JSON.stringify({ id: 'email_123' }), { status: 200 });
    };

    const env = {
      DB: db,
      RESEND_API_KEY: 're_test_key',
      EMAIL_FROM: 'BabaFintek Research <no-reply@babafintek.com>',
      APP_URL: 'https://babafintek.com',
    };

    // Create target user + an unrelated user
    await handleSignup(
      makeRequest('https://babafintek.com/api/auth/signup', {
        body: { name: 'Anna', email: 'anna@t-online.de', password: 'OldPassword#2024' },
      }),
      env
    );
    await handleSignup(
      makeRequest('https://babafintek.com/api/auth/signup', {
        body: { name: 'Other', email: 'other@web.de', password: 'OtherPassword#2024' },
      }),
      env
    );

    const [annaUser, otherUser] = [...db.tables.users.values()];
    const annaSession1 = await createSession(env, annaUser.id);
    const annaSession2 = await createSession(env, annaUser.id);
    const otherSession = await createSession(env, otherUser.id);

    // Non-existent email returns identical generic 200
    const ghostRes = await handleForgotPassword(
      makeRequest('https://babafintek.com/api/auth/forgot-password', {
        body: { email: 'nobody@gmx.de' },
      }),
      env
    );
    assert.equal(ghostRes.status, 200);
    const ghostBody = await ghostRes.json();

    // Existing email returns identical generic 200 without leaking raw token
    const realRes1 = await handleForgotPassword(
      makeRequest('https://babafintek.com/api/auth/forgot-password', {
        body: { email: 'anna@t-online.de' },
      }),
      env
    );
    assert.equal(realRes1.status, 200);
    const realBody1 = await realRes1.json();
    assert.deepEqual(realBody1, ghostBody);
    assert.equal(realBody1.previewResetUrl, undefined);

    // Request a second reset — invalidates first token
    const realRes2 = await handleForgotPassword(
      makeRequest('https://babafintek.com/api/auth/forgot-password', {
        body: { email: 'anna@t-online.de' },
      }),
      env
    );
    assert.equal(realRes2.status, 200);
    assert.equal(capturedEmails.length, 2);

    const extractToken = (call) => {
      const payload = JSON.parse(call.init.body);
      const match = String(payload.text).match(/token=([A-Za-z0-9_-]+)/);
      assert.ok(match, 'Reset email must contain token query parameter');
      return match[1];
    };
    const token1 = extractToken(capturedEmails[0]);
    const token2 = extractToken(capturedEmails[1]);

    // DB stores SHA-256 hash only, never raw token
    for (const row of db.tables.password_resets.values()) {
      assert.notEqual(row.token_hash, token1);
      assert.notEqual(row.token_hash, token2);
      assert.match(row.token_hash, /^[0-9a-f]{64}$/);
    }

    // Superseded token1 is marked used
    const status1 = await handleResetStatus(
      makeRequest(`https://babafintek.com/api/auth/reset-status?token=${encodeURIComponent(token1)}`, {
        method: 'GET',
      }),
      env
    );
    assert.deepEqual(await status1.json(), { valid: false, reason: 'used' });

    // Current token2 is valid and does not expose user email
    const status2 = await handleResetStatus(
      makeRequest(`https://babafintek.com/api/auth/reset-status?token=${encodeURIComponent(token2)}`, {
        method: 'GET',
      }),
      env
    );
    const status2Body = await status2.json();
    assert.deepEqual(status2Body, { valid: true });

    // Weak password rejected without consuming token
    const weakRes = await handleResetPassword(
      makeRequest('https://babafintek.com/api/auth/reset-password', {
        body: { token: token2, password: 'short' },
      }),
      env
    );
    assert.equal(weakRes.status, 400);

    // Valid reset succeeds
    const resetRes = await handleResetPassword(
      makeRequest('https://babafintek.com/api/auth/reset-password', {
        body: { token: token2, password: 'NewPassword#2025!' },
      }),
      env
    );
    assert.equal(resetRes.status, 200);

    // Replay of token2 rejected
    const replayRes = await handleResetPassword(
      makeRequest('https://babafintek.com/api/auth/reset-password', {
        body: { token: token2, password: 'AnotherPassword#2025!' },
      }),
      env
    );
    assert.equal(replayRes.status, 400);

    // All existing sessions for Anna are revoked; Other user session remains valid
    assert.equal(
      await getUser(makeRequest('https://babafintek.com/api/auth/me', { method: 'GET', headers: { Cookie: `${COOKIE_NAME}=${annaSession1}` } }), env),
      null
    );
    assert.equal(
      await getUser(makeRequest('https://babafintek.com/api/auth/me', { method: 'GET', headers: { Cookie: `${COOKIE_NAME}=${annaSession2}` } }), env),
      null
    );
    assert.equal(
      (await getUser(makeRequest('https://babafintek.com/api/auth/me', { method: 'GET', headers: { Cookie: `${COOKIE_NAME}=${otherSession}` } }), env))?.email,
      'other@web.de'
    );

    // Old password fails, new password works
    const oldLogin = await handleLogin(
      makeRequest('https://babafintek.com/api/auth/login', {
        body: { email: 'anna@t-online.de', password: 'OldPassword#2024' },
      }),
      env
    );
    assert.equal(oldLogin.status, 401);

    const newLogin = await handleLogin(
      makeRequest('https://babafintek.com/api/auth/login', {
        body: { email: 'anna@t-online.de', password: 'NewPassword#2025!' },
      }),
      env
    );
    assert.equal(newLogin.status, 200);
  });

  it('rejects expired reset tokens and handles Google-only account setting a password', async () => {
    const db = createMockDb();
    let lastUrl = '';
    globalThis.fetch = async (url, init) => {
      const payload = JSON.parse(init.body);
      const m = String(payload.htmlContent || payload.text || '').match(/https:\/\/babafintek\.com\/reset-password\?token=([A-Za-z0-9_-]+)/);
      if (m) lastUrl = m[1];
      return new Response(JSON.stringify({ messageId: 'brevo_1' }), { status: 201 });
    };

    const env = {
      DB: db,
      BREVO_API_KEY: 'xkeysib-test',
      EMAIL_FROM: 'BabaFintek Research <no-reply@babafintek.com>',
    };

    // Seed Google-only user
    db.tables.users.set('g-1', {
      id: 'g-1',
      email: 'parent@gmail.com',
      name: 'Google Parent',
      password_hash: null,
      provider: 'google',
      is_admin: 0,
      role: 'member',
      created_at: new Date().toISOString(),
    });

    // Direct email login explains Google sign-in
    const directRes = await handleLogin(
      makeRequest('https://babafintek.com/api/auth/login', {
        body: { email: 'parent@gmail.com', password: 'SomePassword1' },
      }),
      env
    );
    assert.equal(directRes.status, 401);
    assert.match((await directRes.json()).error, /Google/i);

    // Request reset -> Brevo used -> allows setting a password
    const fRes = await handleForgotPassword(
      makeRequest('https://babafintek.com/api/auth/forgot-password', {
        body: { email: 'parent@gmail.com' },
      }),
      env
    );
    assert.equal(fRes.status, 200);
    assert.ok(lastUrl.length > 20);

    // Expired token rejected
    const expiredRaw = newToken();
    db.tables.password_resets.set('exp-1', {
      id: 'exp-1',
      user_id: 'g-1',
      token_hash: await sha256Hex(expiredRaw),
      expires_at: new Date(Date.now() - 60_000).toISOString(),
      used_at: null,
      created_at: new Date(Date.now() - 3600_000).toISOString(),
    });
    const expStatus = await handleResetStatus(
      makeRequest(`https://babafintek.com/api/auth/reset-status?token=${encodeURIComponent(expiredRaw)}`, {
        method: 'GET',
      }),
      env
    );
    assert.deepEqual(await expStatus.json(), { valid: false, reason: 'expired' });
    const expReset = await handleResetPassword(
      makeRequest('https://babafintek.com/api/auth/reset-password', {
        body: { token: expiredRaw, password: 'ValidNewPassword1!' },
      }),
      env
    );
    assert.equal(expReset.status, 400);

    // Valid token sets password on Google-only account
    const okReset = await handleResetPassword(
      makeRequest('https://babafintek.com/api/auth/reset-password', {
        body: { token: lastUrl, password: 'SetViaReset#2025' },
      }),
      env
    );
    assert.equal(okReset.status, 200);

    const loginAfter = await handleLogin(
      makeRequest('https://babafintek.com/api/auth/login', {
        body: { email: 'parent@gmail.com', password: 'SetViaReset#2025' },
      }),
      env
    );
    assert.equal(loginAfter.status, 200);
  });

  it('handles unconfigured or failing email providers without leaking secrets or tokens', async () => {
    const resNoKey = await sendResetEmail({}, 'user@gmx.de', 'https://babafintek.com/reset-password?token=SECRET');
    assert.equal(resNoKey.sent, false);
    assert.equal(resNoKey.reason, 'not_configured');
    assert.equal(JSON.stringify(resNoKey).includes('SECRET'), false);

    globalThis.fetch = async () => new Response('upstream error', { status: 500 });
    const resFail = await sendResetEmail(
      { RESEND_API_KEY: 're_super_secret' },
      'user@gmx.de',
      'https://babafintek.com/reset-password?token=SECRET'
    );
    assert.equal(resFail.sent, false);
    assert.equal(resFail.reason, 'provider_error');
    const serialized = JSON.stringify(resFail);
    assert.equal(serialized.includes('re_super_secret'), false);
    assert.equal(serialized.includes('SECRET'), false);
  });

  it('handles invalid email format on forgot-password and malformed JSON body safely', async () => {
    const env = { DB: createMockDb() };
    const bad = await handleForgotPassword(
      makeRequest('https://babafintek.com/api/auth/forgot-password', {
        body: { email: 'not-an-email' },
      }),
      env
    );
    assert.equal(bad.status, 400);

    const badJson = await handleSignup(
      makeRequest('https://babafintek.com/api/auth/signup', {
        body: '{invalid-json',
        headers: { 'Content-Type': 'application/json' },
      }),
      env
    );
    assert.equal(badJson.status, 400);
  });
});
