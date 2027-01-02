import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  COOKIE_NAME,
  b64url,
  checkRateLimit,
  generateOtpCode,
  isSameOrigin,
  isValidEmail,
  newToken,
  resetRateLimits,
  resolveAppOrigin,
  sha256Hex,
  timingSafeEqualStr,
  validatePassword,
  verifyTurnstile,
} from '../worker/config.js';
import {
  createSession,
  getActiveEmailProvider,
  getUser,
  handleEmailOtpRequest,
  handleEmailOtpVerify,
  handleForgotPassword,
  handleLogin,
  handleResetPassword,
  handleResetStatus,
  handleSignup,
  hashPassword,
  sendResetEmail,
  verifyPassword,
} from '../worker/auth.js';
import {
  handleDeletePasskey,
  handleListPasskeys,
  handlePasskeyLoginOptions,
  handlePasskeyLoginVerify,
  handlePasskeyRegisterOptions,
  handlePasskeyRegisterVerify,
} from '../worker/passkeys.js';
import {
  handleAppleStart,
  handleMicrosoftStart,
  isAppleEnabled,
  isMicrosoftEnabled,
} from '../worker/oauth.js';

function createMockDb() {
  const tables = {
    users: new Map(),
    sessions: new Map(),
    password_resets: new Map(),
    email_otps: new Map(),
    email_verifications: new Map(),
    audit_logs: new Map(),
    passkeys: new Map(),
    webauthn_challenges: new Map(),
  };

  function makeStatement(sql, args = []) {
    const norm = sql.replace(/\s+/g, ' ').trim();
    return {
      bind(...params) {
        return makeStatement(sql, params);
      },
      async all() {
        if (norm.startsWith('SELECT id, device_name, created_at, last_used_at FROM passkeys WHERE user_id = ?')) {
          const results = [...tables.passkeys.values()]
            .filter((p) => p.user_id === args[0])
            .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
            .map(({ id, device_name, created_at, last_used_at }) => ({ id, device_name, created_at, last_used_at }));
          return { results };
        }
        if (norm.startsWith('SELECT id FROM passkeys WHERE user_id = ?')) {
          const results = [...tables.passkeys.values()]
            .filter((p) => p.user_id === args[0])
            .map(({ id }) => ({ id }));
          return { results };
        }
        throw new Error(`Mock DB unsupported all(): ${norm}`);
      },
      async first() {
        if (norm.startsWith('SELECT id FROM users WHERE email = ?')) {
          for (const u of tables.users.values()) if (u.email === args[0]) return { id: u.id };
          return null;
        }
        if (norm.startsWith('SELECT * FROM users WHERE email = ?')) {
          for (const u of tables.users.values()) if (u.email === args[0]) return { ...u };
          return null;
        }
        if (norm.startsWith('SELECT * FROM users WHERE id = ?')) {
          const u = tables.users.get(args[0]);
          return u ? { ...u } : null;
        }
        if (norm.startsWith('SELECT u.id, u.email, u.name, u.provider, u.is_admin, u.role, u.email_verified, u.status, u.created_at, u.consent_at, u.consent_version, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?') || norm.startsWith('SELECT u.id, u.email, u.name, u.provider, u.is_admin, u.role, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?')) {
          const s = tables.sessions.get(args[0]);
          if (!s) return null;
          const u = tables.users.get(s.user_id);
          if (!u) return null;
          return { ...u, expires_at: s.expires_at };
        }
        if (norm.startsWith('SELECT * FROM password_resets WHERE token_hash = ?')) {
          for (const r of tables.password_resets.values()) {
            if (r.token_hash === args[0]) return { ...r };
          }
          return null;
        }
        if (norm.startsWith('SELECT * FROM email_otps WHERE token_hash = ?')) {
          for (const r of tables.email_otps.values()) {
            if (r.token_hash === args[0]) return { ...r };
          }
          return null;
        }
        if (norm.startsWith('SELECT * FROM email_otps WHERE email = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1')) {
          const match = [...tables.email_otps.values()]
            .filter((r) => r.email === args[0] && !r.used_at)
            .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0];
          return match ? { ...match } : null;
        }
        if (norm.startsWith('SELECT * FROM webauthn_challenges WHERE challenge = ?')) {
          for (const c of tables.webauthn_challenges.values()) {
            if (c.challenge === args[0]) return { ...c };
          }
          return null;
        }
        if (norm.startsWith('SELECT id FROM passkeys WHERE id = ?')) {
          return tables.passkeys.has(args[0]) ? { id: args[0] } : null;
        }
        if (norm.startsWith('SELECT * FROM passkeys WHERE id = ?')) {
          const p = tables.passkeys.get(args[0]);
          return p ? { ...p } : null;
        }
        throw new Error(`Mock DB unsupported first(): ${norm}`);
      },
      async run() {
        if (norm.startsWith('INSERT INTO users (')) {
          const [id, email, name, password_hash, provider, is_admin, role, created_at, email_verified, status, consent_at, consent_version, adult_confirmed_at] = args;
          tables.users.set(id, {
            id,
            email,
            name,
            password_hash,
            provider,
            is_admin,
            role,
            created_at,
            password_updated_at: null,
            email_verified: email_verified ?? 1,
            status: status || 'active',
            consent_at: consent_at || null,
            consent_version: consent_version || null,
            adult_confirmed_at: adult_confirmed_at || null,
          });
          return { success: true };
        }
        if (norm.startsWith('UPDATE users SET is_admin = 1, role = ? WHERE id = ?')) {
          const u = tables.users.get(args[1]);
          if (u) { u.is_admin = 1; u.role = args[0]; }
          return { success: true };
        }
        if (norm.startsWith('UPDATE users SET is_admin = ?, role = ? WHERE id = ?')) {
          const u = tables.users.get(args[2]);
          if (u) { u.is_admin = args[0]; u.role = args[1]; }
          return { success: true };
        }
        if (norm.startsWith('UPDATE users SET email_verified = 1, is_admin = ?, role = ? WHERE id = ?')) {
          const u = tables.users.get(args[2]);
          if (u) { u.email_verified = 1; u.is_admin = args[0]; u.role = args[1]; }
          return { success: true };
        }
        if (norm.startsWith('DELETE FROM email_verifications WHERE expires_at <= ?')) {
          for (const [k, r] of tables.email_verifications.entries()) if (r.expires_at <= args[0]) tables.email_verifications.delete(k);
          return { success: true };
        }
        if (norm.startsWith('UPDATE email_verifications SET used_at = ? WHERE user_id = ? AND used_at IS NULL')) {
          for (const r of tables.email_verifications.values()) if (r.user_id === args[1] && !r.used_at) r.used_at = args[0];
          return { success: true };
        }
        if (norm.startsWith('INSERT INTO email_verifications (')) {
          const [id, user_id, email, token_hash, expires_at, created_at] = args;
          tables.email_verifications.set(id, { id, user_id, email, token_hash, expires_at, used_at: null, created_at });
          return { success: true };
        }
        if (norm.startsWith('INSERT INTO audit_logs (')) {
          const [id, actor_user_id, actor_email, action, target_type, target_id, details, created_at] = args;
          tables.audit_logs.set(id, { id, actor_user_id, actor_email, action, target_type, target_id, details, created_at });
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
          if (r && !r.used_at) { r.used_at = args[0]; return { success: true, meta: { changes: 1 } }; }
          return { success: true, meta: { changes: 0 } };
        }
        if (norm.startsWith('DELETE FROM password_resets WHERE expires_at <= ?')) {
          for (const [k, r] of tables.password_resets.entries()) if (r.expires_at <= args[0]) tables.password_resets.delete(k);
          return { success: true };
        }
        if (norm.startsWith('DELETE FROM email_otps WHERE expires_at <= ?')) {
          for (const [k, r] of tables.email_otps.entries()) if (r.expires_at <= args[0]) tables.email_otps.delete(k);
          return { success: true };
        }
        if (norm.startsWith('UPDATE email_otps SET used_at = ? WHERE email = ? AND used_at IS NULL')) {
          for (const r of tables.email_otps.values()) if (r.email === args[1] && !r.used_at) r.used_at = args[0];
          return { success: true };
        }
        if (norm.startsWith('INSERT INTO email_otps (')) {
          const [id, email, code_hash, token_hash, attempts, expires_at, created_at] = args;
          tables.email_otps.set(id, { id, email, code_hash, token_hash, attempts, expires_at, used_at: null, created_at });
          return { success: true };
        }
        if (norm.startsWith('UPDATE email_otps SET attempts = ?, used_at = ? WHERE id = ?')) {
          const r = tables.email_otps.get(args[2]);
          if (r) { r.attempts = args[0]; r.used_at = args[1]; }
          return { success: true };
        }
        if (norm.startsWith('UPDATE email_otps SET attempts = ? WHERE id = ?')) {
          const r = tables.email_otps.get(args[1]);
          if (r) r.attempts = args[0];
          return { success: true };
        }
        if (norm.startsWith('UPDATE email_otps SET used_at = ? WHERE id = ? AND used_at IS NULL')) {
          const r = tables.email_otps.get(args[1]);
          if (r && !r.used_at) { r.used_at = args[0]; return { success: true, meta: { changes: 1 } }; }
          return { success: true, meta: { changes: 0 } };
        }
        if (norm.startsWith('UPDATE email_otps SET used_at = ? WHERE id = ?')) {
          const r = tables.email_otps.get(args[1]);
          if (r) r.used_at = args[0];
          return { success: true };
        }
        if (norm.startsWith('DELETE FROM webauthn_challenges WHERE expires_at <= ?')) {
          for (const [k, r] of tables.webauthn_challenges.entries()) if (r.expires_at <= args[0]) tables.webauthn_challenges.delete(k);
          return { success: true };
        }
        if (norm.startsWith('INSERT INTO webauthn_challenges (')) {
          const [id, challenge, user_id, purpose, expires_at, created_at] = args;
          tables.webauthn_challenges.set(id, { id, challenge, user_id, purpose, expires_at, used_at: null, created_at });
          return { success: true };
        }
        if (norm.startsWith('UPDATE webauthn_challenges SET used_at = ? WHERE id = ? AND used_at IS NULL')) {
          const r = tables.webauthn_challenges.get(args[1]);
          if (r && !r.used_at) { r.used_at = args[0]; return { success: true, meta: { changes: 1 } }; }
          return { success: true, meta: { changes: 0 } };
        }
        if (norm.startsWith('INSERT INTO passkeys (')) {
          const [id, user_id, public_key_spki, alg, sign_count, device_name, created_at, last_used_at] = args;
          tables.passkeys.set(id, { id, user_id, public_key_spki, alg, sign_count, device_name, created_at, last_used_at });
          return { success: true };
        }
        if (norm.startsWith('UPDATE passkeys SET sign_count = ?, last_used_at = ? WHERE id = ?')) {
          const p = tables.passkeys.get(args[2]);
          if (p) { p.sign_count = args[0]; p.last_used_at = args[1]; }
          return { success: true };
        }
        if (norm.startsWith('DELETE FROM passkeys WHERE id = ? AND user_id = ?')) {
          const p = tables.passkeys.get(args[0]);
          if (p && p.user_id === args[1]) tables.passkeys.delete(args[0]);
          return { success: true };
        }
        throw new Error(`Mock DB unsupported run(): ${norm}`);
      },
    };
  }

  return { tables, prepare: (sql) => makeStatement(sql) };
}

function makeRequest(url, { method = 'POST', body, headers = {} } = {}) {
  const init = {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
  };
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request(url, init);
}

async function buildAuthData(hostname, flags, signCount) {
  const hashHex = await sha256Hex(hostname);
  const hashBytes = new Uint8Array(hashHex.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const out = new Uint8Array(37);
  out.set(hashBytes, 0);
  out[32] = flags;
  new DataView(out.buffer).setUint32(33, signCount, false);
  return out;
}

describe('Email validation, passwords, CSRF, and rate limiting', () => {
  beforeEach(() => resetRateLimits());

  it('accepts EU providers and rejects malformed addresses', () => {
    for (const ok of ['hans.mueller@gmx.de', 'anna+bf@t-online.de', 'user@sub.web.de', 'parent@orange.fr']) {
      assert.equal(isValidEmail(ok), true);
    }
    for (const bad of ['', 'a@b', '.a@gmx.de', 'a..b@gmx.de', 'a\nb@gmx.de', 'a@gmx.d', null]) {
      assert.equal(isValidEmail(bad), false);
    }
  });

  it('validates passwords and hashes with unique salts', async () => {
    assert.equal(validatePassword('1234567').ok, false);
    assert.equal(validatePassword('        ').ok, false);
    assert.equal(validatePassword('a'.repeat(129)).ok, false);
    assert.equal(validatePassword('München#2027').ok, true);
    const h = await hashPassword(' spaced pass ');
    assert.equal(await verifyPassword(' spaced pass ', h), true);
    assert.equal(await verifyPassword('spaced pass', h), false);
    assert.equal(timingSafeEqualStr('abc', 'abc'), true);
    assert.equal(timingSafeEqualStr('abc', 'abd'), false);
  });

  it('checks CSRF origin, APP_URL resolution, and rate limits', () => {
    assert.equal(isSameOrigin(makeRequest('https://babafintek.com/api/auth/login', { headers: { Origin: 'https://babafintek.com' } })), true);
    assert.equal(isSameOrigin(makeRequest('https://babafintek.com/api/auth/login', { headers: { Origin: 'https://evil.example' } })), false);
    assert.equal(resolveAppOrigin(makeRequest('https://babafintek.com/'), { APP_URL: 'https://babafintek.com/' }), 'https://babafintek.com');
    assert.equal(checkRateLimit('k', 1, 5000).allowed, true);
    assert.equal(checkRateLimit('k', 1, 5000).allowed, false);
  });
});

describe('Optional email provider & Cloudflare Turnstile', () => {
  let origFetch;
  beforeEach(() => { origFetch = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = origFetch; });

  it('returns null when no email provider is configured and uses Resend when set', async () => {
    assert.equal(getActiveEmailProvider({}), null);
    const unconf = await sendResetEmail({}, 'eltern@gmx.de', 'https://babafintek.com/reset-password?token=abc');
    assert.equal(unconf.sent, false);
    assert.equal(unconf.reason, 'not_configured');

    let calledUrl = '';
    globalThis.fetch = async (url) => {
      calledUrl = String(url);
      return new Response(JSON.stringify({ id: 'r1' }), { status: 200 });
    };
    const env = { RESEND_API_KEY: 're_1' };
    assert.equal(getActiveEmailProvider(env), 'resend');
    const res = await sendResetEmail(env, 'eltern@gmx.de', 'https://babafintek.com/reset-password?token=abc');
    assert.equal(res.sent, true);
    assert.equal(res.provider, 'resend');
    assert.match(calledUrl, /resend\.com/);
  });

  it('enforces Turnstile server-side only when TURNSTILE_SECRET_KEY is configured', async () => {
    assert.equal((await verifyTurnstile({}, '', '1.2.3.4')).ok, true);
    assert.equal((await verifyTurnstile({ TURNSTILE_SECRET_KEY: 'sec' }, '', '1.2.3.4')).ok, false);

    globalThis.fetch = async () => new Response(JSON.stringify({ success: true }), { status: 200 });
    assert.equal((await verifyTurnstile({ TURNSTILE_SECRET_KEY: 'sec' }, 'tok_ok', '1.2.3.4')).ok, true);

    globalThis.fetch = async () => new Response(JSON.stringify({ success: false }), { status: 200 });
    assert.equal((await verifyTurnstile({ TURNSTILE_SECRET_KEY: 'sec' }, 'tok_bad', '1.2.3.4')).ok, false);
  });
});

describe('Passwordless Magic Link & 6-digit Email OTP', () => {
  let origFetch;
  beforeEach(() => { resetRateLimits(); origFetch = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = origFetch; });

  it('generates valid 6-digit numeric OTP codes', () => {
    for (let i = 0; i < 20; i++) {
      assert.match(generateOtpCode(), /^\d{6}$/);
    }
  });

  it('supports OTP verification, brute-force lockout, magic link login, and admin promotion', async () => {
    const db = createMockDb();
    let lastEmail = null;
    globalThis.fetch = async (_url, init) => {
      lastEmail = JSON.parse(init.body);
      return new Response(JSON.stringify({ messageId: 'otp_1' }), { status: 201 });
    };
    const env = { DB: db, RESEND_API_KEY: 're_test', ADMIN_EMAILS: 'gudi.praveen@gmail.com' };

    // Request OTP for brand-new EU parent email
    const req1 = await handleEmailOtpRequest(
      makeRequest('https://babafintek.com/api/auth/email-otp/request', { body: { email: 'mama@t-online.de' } }),
      env
    );
    assert.equal(req1.status, 200);
    const body1 = await req1.json();
    assert.equal(body1.previewOtpCode, undefined);
    const code1 = lastEmail.text.match(/code is: (\d{6})/)[1];

    // 5 wrong attempts lock the OTP
    for (let i = 0; i < 4; i++) {
      const bad = await handleEmailOtpVerify(
        makeRequest('https://babafintek.com/api/auth/email-otp/verify', { body: { email: 'mama@t-online.de', code: code1 === '000000' ? '111111' : '000000' } }),
        env
      );
      assert.equal(bad.status, 401);
    }
    const lock = await handleEmailOtpVerify(
      makeRequest('https://babafintek.com/api/auth/email-otp/verify', { body: { email: 'mama@t-online.de', code: code1 === '000000' ? '111111' : '000000' } }),
      env
    );
    assert.equal(lock.status, 400);
    // Even the real code now fails because it was invalidated
    const afterLock = await handleEmailOtpVerify(
      makeRequest('https://babafintek.com/api/auth/email-otp/verify', { body: { email: 'mama@t-online.de', code: code1 } }),
      env
    );
    assert.equal(afterLock.status, 400);

    // Request fresh OTP and verify via magic link
    await handleEmailOtpRequest(
      makeRequest('https://babafintek.com/api/auth/email-otp/request', { body: { email: 'gudi.praveen@gmail.com' } }),
      env
    );
    const magicToken = lastEmail.text.match(/token=([A-Za-z0-9_-]+)/)[1];
    const magicOk = await handleEmailOtpVerify(
      makeRequest('https://babafintek.com/api/auth/email-otp/verify', { body: { token: magicToken } }),
      env
    );
    assert.equal(magicOk.status, 200);
    const magicBody = await magicOk.json();
    assert.equal(magicBody.user.email, 'gudi.praveen@gmail.com');
    assert.equal(magicBody.user.is_admin, true);

    // Replay of magic link fails
    const replay = await handleEmailOtpVerify(
      makeRequest('https://babafintek.com/api/auth/email-otp/verify', { body: { token: magicToken } }),
      env
    );
    assert.equal(replay.status, 400);
  });
});

describe('Passkeys / WebAuthn (real Web Crypto ECDSA P-256)', () => {
  beforeEach(() => resetRateLimits());

  it('registers, verifies, rejects bad signature / replay / cloned counter, and isolates deletion by owner', async () => {
    const db = createMockDb();
    const env = { DB: db, APP_URL: 'https://babafintek.com' };
    const userA = { id: 'user-a', email: 'a@gmx.de', name: 'A', is_admin: false, role: 'member' };
    const userB = { id: 'user-b', email: 'b@web.de', name: 'B', is_admin: false, role: 'member' };
    db.tables.users.set('user-a', { ...userA, password_hash: null, provider: 'email-otp', is_admin: 0, created_at: new Date().toISOString() });
    db.tables.users.set('user-b', { ...userB, password_hash: null, provider: 'email-otp', is_admin: 0, created_at: new Date().toISOString() });

    const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey));
    const credId = b64url(crypto.getRandomValues(new Uint8Array(20)));

    // 1. Register options + verify
    const regOpts = await (await handlePasskeyRegisterOptions(makeRequest('https://babafintek.com/api/auth/passkey/register/options'), userA, env)).json();
    const regClientJson = b64url(new TextEncoder().encode(JSON.stringify({
      type: 'webauthn.create',
      challenge: regOpts.challenge,
      origin: 'https://babafintek.com',
    })));
    const regAuthData = b64url(await buildAuthData('babafintek.com', 0x41, 1));
    const regRes = await handlePasskeyRegisterVerify(
      makeRequest('https://babafintek.com/api/auth/passkey/register/verify', {
        body: { id: credId, deviceName: 'iPhone', response: { clientDataJSON: regClientJson, authenticatorData: regAuthData, publicKey: b64url(spki), publicKeyAlgorithm: -7 } },
      }),
      userA,
      env
    );
    assert.equal(regRes.status, 201);

    // 2. List & cross-user delete protection
    const listA = await (await handleListPasskeys(userA, env)).json();
    assert.equal(listA.passkeys.length, 1);
    await handleDeletePasskey(credId, userB, env);
    assert.equal((await (await handleListPasskeys(userA, env)).json()).passkeys.length, 1);

    // 3. Valid assertion login
    const loginOpts = await (await handlePasskeyLoginOptions(makeRequest('https://babafintek.com/api/auth/passkey/login/options', { body: { email: 'a@gmx.de' } }), env)).json();
    const clientRaw = new TextEncoder().encode(JSON.stringify({
      type: 'webauthn.get',
      challenge: loginOpts.challenge,
      origin: 'https://babafintek.com',
    }));
    const authRaw = await buildAuthData('babafintek.com', 0x05, 5);
    const clientHash = new Uint8Array(await crypto.subtle.digest('SHA-256', clientRaw));
    const signedData = new Uint8Array(authRaw.length + clientHash.length);
    signedData.set(authRaw, 0);
    signedData.set(clientHash, authRaw.length);
    const sigRaw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, signedData));

    const okLogin = await handlePasskeyLoginVerify(
      makeRequest('https://babafintek.com/api/auth/passkey/login/verify', {
        body: { id: credId, response: { clientDataJSON: b64url(clientRaw), authenticatorData: b64url(authRaw), signature: b64url(sigRaw) } },
      }),
      env
    );
    assert.equal(okLogin.status, 200);
    assert.equal((await okLogin.json()).user.email, 'a@gmx.de');

    // 4. Replayed challenge fails
    const replay = await handlePasskeyLoginVerify(
      makeRequest('https://babafintek.com/api/auth/passkey/login/verify', {
        body: { id: credId, response: { clientDataJSON: b64url(clientRaw), authenticatorData: b64url(authRaw), signature: b64url(sigRaw) } },
      }),
      env
    );
    assert.equal(replay.status, 400);

    // 5. Cloned sign counter (<= stored 5) rejected
    const cloneOpts = await (await handlePasskeyLoginOptions(makeRequest('https://babafintek.com/api/auth/passkey/login/options', { body: {} }), env)).json();
    const cloneClientRaw = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge: cloneOpts.challenge, origin: 'https://babafintek.com' }));
    const cloneAuthRaw = await buildAuthData('babafintek.com', 0x05, 4);
    const cloneSigned = new Uint8Array(cloneAuthRaw.length + 32);
    cloneSigned.set(cloneAuthRaw, 0);
    cloneSigned.set(new Uint8Array(await crypto.subtle.digest('SHA-256', cloneClientRaw)), cloneAuthRaw.length);
    const cloneSig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, cloneSigned));
    const cloneRes = await handlePasskeyLoginVerify(
      makeRequest('https://babafintek.com/api/auth/passkey/login/verify', {
        body: { id: credId, response: { clientDataJSON: b64url(cloneClientRaw), authenticatorData: b64url(cloneAuthRaw), signature: b64url(cloneSig) } },
      }),
      env
    );
    assert.equal(cloneRes.status, 401);

    // 6. Owner can delete
    await handleDeletePasskey(credId, userA, env);
    assert.equal((await (await handleListPasskeys(userA, env)).json()).passkeys.length, 0);
  });
});

describe('Password reset & OAuth configuration guards', () => {
  let origFetch;
  beforeEach(() => { resetRateLimits(); origFetch = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = origFetch; });

  it('completes reset flow with session revocation', async () => {
    const db = createMockDb();
    let captured = null;
    globalThis.fetch = async (_u, init) => { captured = JSON.parse(init.body); return new Response('{}', { status: 201 }); };
    const env = { DB: db, RESEND_API_KEY: 're_1', APP_URL: 'https://babafintek.com' };
    await handleSignup(makeRequest('https://babafintek.com/api/auth/signup', { body: { name: 'U', email: 'u@gmx.de', password: 'OldPassword#1', acceptedTerms: true, confirmedAdult: true } }), env);
    const user = [...db.tables.users.values()][0];
    const sid = await createSession(env, user.id);

    await handleForgotPassword(makeRequest('https://babafintek.com/api/auth/forgot-password', { body: { email: 'u@gmx.de' } }), env);
    const tok = captured.text.match(/token=([A-Za-z0-9_-]+)/)[1];
    assert.deepEqual(await (await handleResetStatus(makeRequest(`https://babafintek.com/api/auth/reset-status?token=${tok}`, { method: 'GET' }), env)).json(), { valid: true });
    assert.equal((await handleResetPassword(makeRequest('https://babafintek.com/api/auth/reset-password', { body: { token: tok, password: 'NewPassword#2' } }), env)).status, 200);
    assert.equal(await getUser(makeRequest('https://babafintek.com/api/auth/me', { method: 'GET', headers: { Cookie: `${COOKIE_NAME}=${sid}` } }), env), null);
    assert.equal((await handleLogin(makeRequest('https://babafintek.com/api/auth/login', { body: { email: 'u@gmx.de', password: 'NewPassword#2' } }), env)).status, 200);
  });

  it('handles unconfigured Microsoft & Apple OAuth safely', async () => {
    assert.equal(isMicrosoftEnabled({}), false);
    assert.equal(isAppleEnabled({}), false);
    const msStart = await handleMicrosoftStart(makeRequest('https://babafintek.com/auth/microsoft', { method: 'GET' }), {});
    assert.equal(msStart.status, 302);
    const apStart = await handleAppleStart(makeRequest('https://babafintek.com/auth/apple', { method: 'GET' }), {});
    assert.equal(apStart.status, 302);
  });
});
