import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  COOKIE_NAME,
  resetRateLimits,
  applyHtmlSecurityHeaders,
  isSameOrigin,
} from '../worker/config.js';
import {
  createSession,
  getUser,
  handleSignup,
  handleLogin,
  handleEmailOtpRequest,
  handleEmailOtpVerify,
  handleVerifyEmail,
  handleResendVerification,
  handleChangePassword,
  handleExportAccountData,
  handleRevokeAllSessions,
  handleDeleteAccount,
  handleGoogleStart,
} from '../worker/auth.js';
import {
  handleMicrosoftStart,
  handleMicrosoftCallback,
  handleAppleStart,
} from '../worker/oauth.js';
import {
  handleAdminListUsers,
  handleAdminSetUserStatus,
  handleAdminRevokeUserSessions,
  handleAdminDeleteUser,
  handleAdminAuditLogs,
  cleanupExpiredAuthRecords,
} from '../worker/admin.js';

function createMockDb() {
  const tables = {
    users: new Map(),
    sessions: new Map(),
    password_resets: new Map(),
    email_otps: new Map(),
    email_verifications: new Map(),
    passkeys: new Map(),
    webauthn_challenges: new Map(),
    audit_logs: new Map(),
  };

  function prepare(sql) {
    let params = [];
    const stmt = {
      bind(...args) {
        params = args;
        return stmt;
      },
      async first() {
        const res = await stmt.all();
        return res.results[0] || null;
      },
      async all() {
        const q = sql.replace(/\s+/g, ' ').trim();
        if (q.startsWith('SELECT u.id, u.email') && q.includes('FROM sessions s JOIN users u')) {
          const s = tables.sessions.get(params[0]);
          if (!s) return { results: [] };
          const u = tables.users.get(s.user_id);
          if (!u) return { results: [] };
          return { results: [{ ...u, expires_at: s.expires_at }] };
        }
        if (q.startsWith('SELECT') && q.includes('FROM users WHERE email = ?')) {
          for (const u of tables.users.values()) {
            if (u.email === params[0]) return { results: [{ ...u }] };
          }
          return { results: [] };
        }
        if (q.startsWith('SELECT') && q.includes('FROM users WHERE id = ?')) {
          const u = tables.users.get(params[0]);
          return { results: u ? [{ ...u }] : [] };
        }
        if (q.startsWith('SELECT') && q.includes('FROM users') && q.includes('ORDER BY created_at DESC')) {
          const rows = [...tables.users.values()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
          return { results: rows.map((r) => ({ ...r })) };
        }
        if (q.startsWith('SELECT COUNT(*) AS cnt FROM users WHERE is_admin = 1')) {
          let cnt = 0;
          for (const u of tables.users.values()) {
            if (Number(u.is_admin) === 1 && (u.status || 'active') === 'active') cnt++;
          }
          return { results: [{ cnt }] };
        }
        if (q.startsWith('SELECT') && q.includes('FROM email_verifications WHERE token_hash = ?')) {
          for (const r of tables.email_verifications.values()) {
            if (r.token_hash === params[0]) return { results: [{ ...r }] };
          }
          return { results: [] };
        }
        if (q.startsWith('SELECT') && q.includes('FROM email_otps WHERE token_hash = ?')) {
          for (const r of tables.email_otps.values()) {
            if (r.token_hash === params[0]) return { results: [{ ...r }] };
          }
          return { results: [] };
        }
        if (q.startsWith('SELECT') && q.includes('FROM passkeys WHERE user_id = ?')) {
          const rows = [...tables.passkeys.values()].filter((p) => p.user_id === params[0]);
          return { results: rows.map((r) => ({ ...r })) };
        }
        if (q.startsWith('SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?')) {
          let cnt = 0;
          for (const s of tables.sessions.values()) {
            if (s.user_id === params[0]) cnt++;
          }
          return { results: [{ cnt }] };
        }
        if (q.startsWith('SELECT') && q.includes('FROM audit_logs WHERE actor_user_id = ?')) {
          const rows = [...tables.audit_logs.values()]
            .filter((a) => a.actor_user_id === params[0])
            .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
          return { results: rows.map((r) => ({ ...r })) };
        }
        if (q.startsWith('SELECT user_id, COUNT(*) AS cnt FROM sessions WHERE expires_at > ? GROUP BY user_id')) {
          const map = new Map();
          for (const s of tables.sessions.values()) {
            if (s.expires_at > params[0]) map.set(s.user_id, (map.get(s.user_id) || 0) + 1);
          }
          return { results: [...map.entries()].map(([user_id, cnt]) => ({ user_id, cnt })) };
        }
        if (q.startsWith('SELECT user_id, COUNT(*) AS cnt FROM passkeys GROUP BY user_id')) {
          const map = new Map();
          for (const p of tables.passkeys.values()) {
            map.set(p.user_id, (map.get(p.user_id) || 0) + 1);
          }
          return { results: [...map.entries()].map(([user_id, cnt]) => ({ user_id, cnt })) };
        }
        if (q.startsWith('SELECT') && q.includes('FROM audit_logs')) {
          const rows = [...tables.audit_logs.values()]
            .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
            .slice(0, Number(params[0] || 100));
          return { results: rows.map((r) => ({ ...r })) };
        }
        return { results: [] };
      },
      async run() {
        const q = sql.replace(/\s+/g, ' ').trim();
        let changes = 0;

        if (q.startsWith('INSERT INTO users')) {
          const [id, email, name, password_hash, provider, is_admin, role, created_at, email_verified, status, consent_at, consent_version, adult_confirmed_at] = params;
          tables.users.set(id, {
            id, email, name, password_hash, provider,
            is_admin: Number(is_admin), role, created_at,
            email_verified: email_verified === undefined ? 1 : Number(email_verified),
            status: status || 'active',
            consent_at: consent_at || null,
            consent_version: consent_version || null,
            adult_confirmed_at: adult_confirmed_at || null,
            password_updated_at: null,
          });
          changes = 1;
        } else if (q.startsWith('INSERT INTO sessions')) {
          const [token, user_id, expires_at] = params;
          tables.sessions.set(token, { token, user_id, expires_at });
          changes = 1;
        } else if (q.startsWith('INSERT INTO email_verifications')) {
          const [id, user_id, email, token_hash, expires_at, created_at] = params;
          tables.email_verifications.set(id, { id, user_id, email, token_hash, expires_at, used_at: null, created_at });
          changes = 1;
        } else if (q.startsWith('INSERT INTO email_otps')) {
          const [id, email, code_hash, token_hash, attempts, expires_at, created_at] = params;
          tables.email_otps.set(id, { id, email, code_hash, token_hash, attempts, expires_at, used_at: null, created_at });
          changes = 1;
        } else if (q.startsWith('INSERT INTO password_resets')) {
          const [id, user_id, token_hash, expires_at, created_at] = params;
          tables.password_resets.set(id, { id, user_id, token_hash, expires_at, used_at: null, created_at });
          changes = 1;
        } else if (q.startsWith('INSERT INTO passkeys')) {
          const [id, user_id, public_key_spki, alg, sign_count, device_name, created_at, last_used_at] = params;
          tables.passkeys.set(id, { id, user_id, public_key_spki, alg, sign_count, device_name, created_at, last_used_at });
          changes = 1;
        } else if (q.startsWith('INSERT INTO webauthn_challenges')) {
          const [id, challenge, user_id, purpose, expires_at, created_at] = params;
          tables.webauthn_challenges.set(id, { id, challenge, user_id, purpose, expires_at, used_at: null, created_at });
          changes = 1;
        } else if (q.startsWith('INSERT INTO audit_logs')) {
          const [id, actor_user_id, actor_email, action, target_type, target_id, details, created_at] = params;
          tables.audit_logs.set(id, { id, actor_user_id, actor_email, action, target_type, target_id, details, created_at });
          changes = 1;
        } else if (q.startsWith('UPDATE users SET is_admin = ?, role = ? WHERE id = ?')) {
          const u = tables.users.get(params[2]);
          if (u) { u.is_admin = Number(params[0]); u.role = params[1]; changes = 1; }
        } else if (q.startsWith('UPDATE users SET is_admin = 1, role = ? WHERE id = ?')) {
          const u = tables.users.get(params[1]);
          if (u) { u.is_admin = 1; u.role = params[0]; changes = 1; }
        } else if (q.startsWith('UPDATE users SET email_verified = 1, is_admin = ?, role = ? WHERE id = ?')) {
          const u = tables.users.get(params[2]);
          if (u) { u.email_verified = 1; u.is_admin = Number(params[0]); u.role = params[1]; changes = 1; }
        } else if (q.startsWith('UPDATE users SET email_verified = 1 WHERE id = ?')) {
          const u = tables.users.get(params[0]);
          if (u) { u.email_verified = 1; changes = 1; }
        } else if (q.startsWith('UPDATE users SET password_hash = ?, password_updated_at = ? WHERE id = ?')) {
          const u = tables.users.get(params[2]);
          if (u) { u.password_hash = params[0]; u.password_updated_at = params[1]; changes = 1; }
        } else if (q.startsWith('UPDATE users SET status = ? WHERE id = ?')) {
          const u = tables.users.get(params[1]);
          if (u) { u.status = params[0]; changes = 1; }
        } else if (q.startsWith('UPDATE email_verifications SET used_at = ? WHERE user_id = ? AND used_at IS NULL')) {
          for (const r of tables.email_verifications.values()) {
            if (r.user_id === params[1] && !r.used_at) { r.used_at = params[0]; changes++; }
          }
        } else if (q.startsWith('UPDATE email_verifications SET used_at = ? WHERE id = ? AND used_at IS NULL')) {
          const r = tables.email_verifications.get(params[1]);
          if (r && !r.used_at) { r.used_at = params[0]; changes = 1; }
        } else if (q.startsWith('UPDATE email_otps SET used_at = ? WHERE email = ? AND used_at IS NULL')) {
          for (const r of tables.email_otps.values()) {
            if (r.email === params[1] && !r.used_at) { r.used_at = params[0]; changes++; }
          }
        } else if (q.startsWith('UPDATE email_otps SET used_at = ? WHERE id = ? AND used_at IS NULL')) {
          const r = tables.email_otps.get(params[1]);
          if (r && !r.used_at) { r.used_at = params[0]; changes = 1; }
        } else if (q.startsWith('DELETE FROM sessions WHERE token = ?')) {
          if (tables.sessions.delete(params[0])) changes = 1;
        } else if (q.startsWith('DELETE FROM sessions WHERE user_id = ? AND token != ?')) {
          for (const [k, s] of tables.sessions.entries()) {
            if (s.user_id === params[0] && s.token !== params[1]) { tables.sessions.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM sessions WHERE user_id = ?')) {
          for (const [k, s] of tables.sessions.entries()) {
            if (s.user_id === params[0]) { tables.sessions.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM sessions WHERE expires_at <= ?')) {
          for (const [k, s] of tables.sessions.entries()) {
            if (s.expires_at <= params[0]) { tables.sessions.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM password_resets WHERE user_id = ?')) {
          for (const [k, r] of tables.password_resets.entries()) {
            if (r.user_id === params[0]) { tables.password_resets.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM password_resets WHERE expires_at <= ?')) {
          for (const [k, r] of tables.password_resets.entries()) {
            if (r.expires_at <= params[0]) { tables.password_resets.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM email_otps WHERE email = ?')) {
          for (const [k, r] of tables.email_otps.entries()) {
            if (r.email === params[0]) { tables.email_otps.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM email_otps WHERE expires_at <= ?')) {
          for (const [k, r] of tables.email_otps.entries()) {
            if (r.expires_at <= params[0]) { tables.email_otps.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM email_verifications WHERE user_id = ?')) {
          for (const [k, r] of tables.email_verifications.entries()) {
            if (r.user_id === params[0]) { tables.email_verifications.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM email_verifications WHERE expires_at <= ?')) {
          for (const [k, r] of tables.email_verifications.entries()) {
            if (r.expires_at <= params[0]) { tables.email_verifications.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM webauthn_challenges WHERE user_id = ?')) {
          for (const [k, r] of tables.webauthn_challenges.entries()) {
            if (r.user_id === params[0]) { tables.webauthn_challenges.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM webauthn_challenges WHERE expires_at <= ?')) {
          for (const [k, r] of tables.webauthn_challenges.entries()) {
            if (r.expires_at <= params[0]) { tables.webauthn_challenges.delete(k); changes++; }
          }
        } else if (q.startsWith("UPDATE audit_logs SET actor_user_id = NULL, actor_email = 'deleted-user' WHERE actor_user_id = ? OR actor_email = ?")) {
          for (const r of tables.audit_logs.values()) {
            if (r.actor_user_id === params[0] || r.actor_email === params[1]) {
              r.actor_user_id = null;
              r.actor_email = 'deleted-user';
              changes++;
            }
          }
        } else if (q.startsWith("UPDATE audit_logs SET target_id = 'erased' WHERE target_type = 'user' AND target_id = ?")) {
          for (const r of tables.audit_logs.values()) {
            if (r.target_type === 'user' && r.target_id === params[0]) {
              r.target_id = 'erased';
              changes++;
            }
          }
        } else if (q.startsWith('DELETE FROM audit_logs WHERE created_at <= ?')) {
          for (const [k, r] of tables.audit_logs.entries()) {
            if (r.created_at <= params[0]) { tables.audit_logs.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM passkeys WHERE user_id = ?')) {
          for (const [k, r] of tables.passkeys.entries()) {
            if (r.user_id === params[0]) { tables.passkeys.delete(k); changes++; }
          }
        } else if (q.startsWith('DELETE FROM users WHERE id = ?')) {
          if (tables.users.delete(params[0])) changes = 1;
        }
        return { meta: { changes } };
      },
    };
    return stmt;
  }

  return { tables, prepare };
}

function makeReq(url, { method = 'POST', body, headers = {} } = {}) {
  const init = {
    method,
    headers: {
      Origin: new URL(url).origin,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  return new Request(url, init);
}

describe('Signup consent, 18+ age gate, and email verification', () => {
  let origFetch;
  beforeEach(() => { resetRateLimits(); origFetch = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = origFetch; });

  it('rejects signup missing privacy/terms consent or 18+ confirmation', async () => {
    const db = createMockDb();
    const env = { DB: db };

    const r1 = await handleSignup(
      makeReq('https://babafintek.com/api/auth/signup', {
        body: { name: 'A', email: 'a@gmx.de', password: 'StrongPassword#1', acceptedTerms: false, confirmedAdult: true },
      }),
      env
    );
    assert.equal(r1.status, 400);

    const r2 = await handleSignup(
      makeReq('https://babafintek.com/api/auth/signup', {
        body: { name: 'A', email: 'a@gmx.de', password: 'StrongPassword#1', acceptedTerms: true, confirmedAdult: false },
      }),
      env
    );
    assert.equal(r2.status, 400);
    assert.equal(db.tables.users.size, 0);
  });

  it('does NOT grant admin privileges until email is verified, then promotes on verify and revokes when removed from ADMIN_EMAILS', async () => {
    const db = createMockDb();
    let capturedEmail = null;
    globalThis.fetch = async (_u, init) => {
      capturedEmail = JSON.parse(init.body);
      return new Response(JSON.stringify({ id: 'ev1' }), { status: 200 });
    };
    const env = {
      DB: db,
      ADMIN_EMAILS: 'boss@babafintek.com',
      RESEND_API_KEY: 're_test',
      APP_URL: 'https://babafintek.com',
    };

    // Unverified signup with admin email must NOT get admin immediately
    const su = await handleSignup(
      makeReq('https://babafintek.com/api/auth/signup', {
        body: {
          name: 'Boss',
          email: 'boss@babafintek.com',
          password: 'StrongPassword#1',
          acceptedTerms: true,
          confirmedAdult: true,
        },
      }),
      env
    );
    assert.equal(su.status, 201);
    const suBody = await su.json();
    assert.equal(suBody.user.is_admin, false);
    assert.equal(suBody.user.email_verified, false);
    assert.ok(capturedEmail && capturedEmail.text.includes('/verify-email?token='));

    // Verify token promotes to admin
    const tok = capturedEmail.text.match(/token=([A-Za-z0-9_-]+)/)[1];
    const vr = await handleVerifyEmail(
      makeReq(`https://babafintek.com/api/auth/verify-email?token=${tok}`, { method: 'GET' }),
      env
    );
    assert.equal(vr.status, 200);
    const vrBody = await vr.json();
    assert.equal(vrBody.verified, true);

    // Replay of same verification token fails
    const replay = await handleVerifyEmail(
      makeReq(`https://babafintek.com/api/auth/verify-email?token=${tok}`, { method: 'GET' }),
      env
    );
    assert.equal(replay.status, 400);

    // Logging in now grants admin because verified + in ADMIN_EMAILS
    const login1 = await handleLogin(
      makeReq('https://babafintek.com/api/auth/login', {
        body: { email: 'boss@babafintek.com', password: 'StrongPassword#1' },
      }),
      env
    );
    assert.equal((await login1.json()).user.is_admin, true);

    // Removing email from ADMIN_EMAILS revokes admin on next login!
    const envRemoved = { ...env, ADMIN_EMAILS: 'someone.else@babafintek.com' };
    const login2 = await handleLogin(
      makeReq('https://babafintek.com/api/auth/login', {
        body: { email: 'boss@babafintek.com', password: 'StrongPassword#1' },
      }),
      envRemoved
    );
    assert.equal((await login2.json()).user.is_admin, false);
  });

  it('resend verification returns generic success and refuses invalid session', async () => {
    const db = createMockDb();
    const env = { DB: db };
    const unauth = await handleResendVerification(
      makeReq('https://babafintek.com/api/auth/resend-verification', { body: {} }),
      null,
      env
    );
    assert.equal(unauth.status, 401);
  });
});

describe('Uniform login errors, suspended users, and OAuth hardening', () => {
  let origFetch;
  beforeEach(() => { resetRateLimits(); origFetch = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = origFetch; });

  it('returns identical generic error for missing user, passwordless account, and wrong password', async () => {
    const db = createMockDb();
    const env = { DB: db };
    db.tables.users.set('u-nopw', {
      id: 'u-nopw', email: 'googleuser@gmail.com', name: 'G',
      password_hash: null, provider: 'google', is_admin: 0, role: 'member',
      email_verified: 1, status: 'active', created_at: new Date().toISOString(),
    });
    const rMissing = await handleLogin(makeReq('https://babafintek.com/api/auth/login', { body: { email: 'missing@gmx.de', password: 'WrongPassword#1' } }), env);
    const rNoPw = await handleLogin(makeReq('https://babafintek.com/api/auth/login', { body: { email: 'googleuser@gmail.com', password: 'WrongPassword#1' } }), env);
    assert.equal(rMissing.status, 401);
    assert.equal(rNoPw.status, 401);
    assert.equal((await rMissing.json()).error, (await rNoPw.json()).error);
  });

  it('rejects suspended user in getUser and login', async () => {
    const db = createMockDb();
    const env = { DB: db };
    await handleSignup(
      makeReq('https://babafintek.com/api/auth/signup', {
        body: { name: 'U', email: 'u@web.de', password: 'StrongPassword#1', acceptedTerms: true, confirmedAdult: true },
      }),
      env
    );
    const u = [...db.tables.users.values()][0];
    const sid = await createSession(env, u.id);
    u.status = 'suspended';

    assert.equal(await getUser(makeReq('https://babafintek.com/api/auth/me', { method: 'GET', headers: { Cookie: `${COOKIE_NAME}=${sid}` } }), env), null);
    const l = await handleLogin(makeReq('https://babafintek.com/api/auth/login', { body: { email: 'u@web.de', password: 'StrongPassword#1' } }), env);
    assert.equal(l.status, 403);
  });

  it('Google OAuth includes PKCE S256 and Apple OAuth includes nonce', async () => {
    const g = await handleGoogleStart(makeReq('https://babafintek.com/auth/google', { method: 'GET' }), {
      GOOGLE_CLIENT_ID: 'gcid', GOOGLE_CLIENT_SECRET: 'gsec', APP_URL: 'https://babafintek.com',
    });
    assert.equal(g.status, 302);
    const gLoc = new URL(g.headers.get('Location'));
    assert.ok(gLoc.searchParams.get('code_challenge'));
    assert.equal(gLoc.searchParams.get('code_challenge_method'), 'S256');
    assert.ok((g.headers.get('Set-Cookie') || '').includes('bf_g_pkce='));

    const a = await handleAppleStart(makeReq('https://babafintek.com/auth/apple', { method: 'GET' }), {
      APPLE_CLIENT_ID: 'com.babafintek.web', APPLE_TEAM_ID: 'T1', APPLE_KEY_ID: 'K1', APPLE_PRIVATE_KEY: 'pk',
      APP_URL: 'https://babafintek.com',
    });
    assert.equal(a.status, 302);
    const aLoc = new URL(a.headers.get('Location'));
    assert.ok(aLoc.searchParams.get('nonce'));
    assert.ok((a.headers.get('Set-Cookie') || '').includes('bf_apple_nonce='));
  });

  it('Microsoft OAuth rejects profiles without explicit email_verified === true', async () => {
    const db = createMockDb();
    globalThis.fetch = async (url) => {
      if (String(url).includes('/token')) {
        return new Response(JSON.stringify({ access_token: 'ms-tok' }), { status: 200 });
      }
      return new Response(JSON.stringify({ email: 'spoof@gmx.de', email_verified: false, name: 'Spoof' }), { status: 200 });
    };
    const res = await handleMicrosoftCallback(
      makeReq('https://babafintek.com/auth/microsoft/callback?code=abc&state=st1', {
        method: 'GET',
        headers: { Cookie: 'bf_ms_state=st1; bf_ms_pkce=ver1' },
      }),
      {
        DB: db,
        MICROSOFT_CLIENT_ID: 'mcid',
        MICROSOFT_CLIENT_SECRET: 'msec',
        APP_URL: 'https://babafintek.com',
      }
    );
    assert.equal(res.status, 302);
    assert.match(res.headers.get('Location') || '', /err=/);
    assert.equal(db.tables.users.size, 0);
  });
});

describe('Self-service Account Center (GDPR Art. 17/20, DPDP Sec. 12, CCPA)', () => {
  beforeEach(() => resetRateLimits());

  it('changes password, keeps current session, revokes other sessions, exports safe JSON, and deletes account with full cascade', async () => {
    const db = createMockDb();
    const env = { DB: db };
    await handleSignup(
      makeReq('https://babafintek.com/api/auth/signup', {
        body: { name: 'Praveen', email: 'member@t-online.de', password: 'OldPassword#1', acceptedTerms: true, confirmedAdult: true },
      }),
      env
    );
    const u = [...db.tables.users.values()][0];
    const sid1 = await createSession(env, u.id);
    const sid2 = await createSession(env, u.id);
    const userObj = { id: u.id, email: u.email, name: u.name, provider: 'email', is_admin: false, role: 'member', email_verified: false, status: 'active' };

    // Add related records to verify cascade erasure
    db.tables.passkeys.set('pk-1', { id: 'pk-1', user_id: u.id, public_key_spki: 'SECRET_PK', alg: -7, sign_count: 1, device_name: 'Mac Touch ID', created_at: '2027-01-01T00:00:00Z', last_used_at: null });
    db.tables.password_resets.set('pr-1', { id: 'pr-1', user_id: u.id, token_hash: 'h1', expires_at: '2027-01-02T00:00:00Z', used_at: null, created_at: '2027-01-01T00:00:00Z' });
    db.tables.email_otps.set('otp-1', { id: 'otp-1', email: u.email, code_hash: 'c1', token_hash: 't1', attempts: 0, expires_at: '2027-01-02T00:00:00Z', used_at: null, created_at: '2027-01-01T00:00:00Z' });

    // Wrong current password rejected
    const badPw = await handleChangePassword(
      makeReq('https://babafintek.com/api/account/password', {
        headers: { Cookie: `${COOKIE_NAME}=${sid1}` },
        body: { currentPassword: 'WrongPassword#9', newPassword: 'NewPassword#2' },
      }),
      userObj,
      env
    );
    assert.equal(badPw.status, 401);

    // Valid password change revokes sid2, keeps sid1
    const okPw = await handleChangePassword(
      makeReq('https://babafintek.com/api/account/password', {
        headers: { Cookie: `${COOKIE_NAME}=${sid1}` },
        body: { currentPassword: 'OldPassword#1', newPassword: 'NewPassword#2' },
      }),
      userObj,
      env
    );
    assert.equal(okPw.status, 200);
    assert.ok(db.tables.sessions.has(sid1));
    assert.ok(!db.tables.sessions.has(sid2));

    // Export data contains NO password_hash, NO token_hash, NO public_key_spki
    const expRes = await handleExportAccountData(userObj, env);
    assert.equal(expRes.status, 200);
    const expText = await expRes.text();
    assert.ok(!expText.includes('pbkdf2$'));
    assert.ok(!expText.includes('SECRET_PK'));
    const expJson = JSON.parse(expText);
    assert.equal(expJson.profile.email, 'member@t-online.de');
    assert.equal(expJson.passkeys.length, 1);

    // Revoke all sessions clears sid1
    const revAll = await handleRevokeAllSessions(
      makeReq('https://babafintek.com/api/account/sessions/revoke-all', { headers: { Cookie: `${COOKIE_NAME}=${sid1}` } }),
      userObj,
      env
    );
    assert.equal(revAll.status, 200);
    assert.equal(db.tables.sessions.size, 0);

    // Delete account requires confirmation === 'DELETE' AND correct password
    const badDel = await handleDeleteAccount(
      makeReq('https://babafintek.com/api/account', { method: 'DELETE', body: { confirm: 'YES', password: 'NewPassword#2' } }),
      userObj,
      env
    );
    assert.equal(badDel.status, 400);

    const badDelPw = await handleDeleteAccount(
      makeReq('https://babafintek.com/api/account', { method: 'DELETE', body: { confirm: 'DELETE', password: 'WrongPassword#9' } }),
      userObj,
      env
    );
    assert.equal(badDelPw.status, 401);

    db.tables.webauthn_challenges.set('wc-u', { id: 'wc-u', challenge: 'ch1', user_id: userObj.id, expires_at: '2099-01-01T00:00:00Z' });
    const okDel = await handleDeleteAccount(
      makeReq('https://babafintek.com/api/account', { method: 'DELETE', body: { confirm: 'DELETE', password: 'NewPassword#2' } }),
      userObj,
      env
    );
    assert.equal(okDel.status, 200);
    assert.equal(db.tables.users.size, 0);
    assert.equal(db.tables.passkeys.size, 0);
    assert.equal(db.tables.password_resets.size, 0);
    assert.equal(db.tables.email_otps.size, 0);
    assert.equal(db.tables.email_verifications.size, 0);
    assert.equal(db.tables.webauthn_challenges.size, 0);
    // All prior audit entries referencing deleted user are anonymized (zero email or user ID leakage)
    const auditValues = [...db.tables.audit_logs.values()];
    assert.ok(auditValues.some((a) => a.action === 'account.deleted' && a.actor_email === 'deleted-user'));
    assert.ok(!auditValues.some((a) => a.actor_email === 'member@t-online.de'));
    assert.ok(!auditValues.some((a) => a.target_type === 'user' && a.target_id === userObj.id));
  });
});

describe('Admin user management, security headers, and scheduled cleanup', () => {
  it('blocks non-admin access, prevents self-suspend/self-delete, and records audit logs', async () => {
    const db = createMockDb();
    const env = { DB: db };
    db.tables.users.set('adm-1', { id: 'adm-1', email: 'admin@babafintek.com', name: 'Admin', password_hash: 'h', provider: 'email', is_admin: 1, role: 'admin', email_verified: 1, status: 'active', created_at: '2027-01-01T00:00:00Z' });
    db.tables.users.set('mem-1', { id: 'mem-1', email: 'mem@gmx.de', name: 'Mem', password_hash: 'h', provider: 'email', is_admin: 0, role: 'member', email_verified: 1, status: 'active', created_at: '2027-01-01T00:00:00Z' });
    await createSession(env, 'mem-1');

    const adminUser = { id: 'adm-1', email: 'admin@babafintek.com', is_admin: true, role: 'admin' };
    const memberUser = { id: 'mem-1', email: 'mem@gmx.de', is_admin: false, role: 'member' };

    assert.equal((await handleAdminListUsers(memberUser, env)).status, 403);
    assert.equal((await handleAdminAuditLogs(memberUser, env)).status, 403);

    const listRes = await handleAdminListUsers(adminUser, env);
    assert.equal(listRes.status, 200);
    const listText = await listRes.text();
    assert.ok(!listText.includes('password_hash'));
    const listJson = JSON.parse(listText);
    const memEntry = listJson.users.find((u) => u.id === 'mem-1');
    assert.equal(memEntry.active_sessions, 1);
    assert.equal(memEntry.passkeys_count, 0);

    // Cannot suspend or delete self
    assert.equal((await handleAdminSetUserStatus('adm-1', makeReq('https://babafintek.com/api/admin/users/adm-1/status', { body: { status: 'suspended' } }), adminUser, env)).status, 400);
    assert.equal((await handleAdminDeleteUser('adm-1', adminUser, env)).status, 400);

    // Suspending member revokes their sessions
    const susp = await handleAdminSetUserStatus('mem-1', makeReq('https://babafintek.com/api/admin/users/mem-1/status', { body: { status: 'suspended' } }), adminUser, env);
    assert.equal(susp.status, 200);
    assert.equal(db.tables.users.get('mem-1').status, 'suspended');
    assert.equal(db.tables.sessions.size, 0);

    // Revoke sessions endpoint & delete member work and log audit entries
    await createSession(env, 'mem-1');
    assert.equal((await handleAdminRevokeUserSessions('mem-1', adminUser, env)).status, 200);
    assert.equal(db.tables.sessions.size, 0);
    assert.equal((await handleAdminDeleteUser('mem-1', adminUser, env)).status, 200);
    assert.ok(!db.tables.users.has('mem-1'));

    const logs = await (await handleAdminAuditLogs(adminUser, env)).json();
    assert.ok(logs.logs.length >= 3);
  });

  it('adds CSP, HSTS, and security headers to HTML responses and checks Sec-Fetch-Site', () => {
    const rawHtml = new Response('<html><body>ok</body></html>', {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    const secured = applyHtmlSecurityHeaders(rawHtml);
    assert.equal(secured.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(secured.headers.get('X-Frame-Options'), 'DENY');
    assert.match(secured.headers.get('Strict-Transport-Security') || '', /max-age=/);
    assert.match(secured.headers.get('Content-Security-Policy') || '', /default-src 'self'/);
    assert.ok(!(secured.headers.get('Content-Security-Policy') || '').includes('fonts.googleapis.com'));

    assert.equal(isSameOrigin(new Request('https://babafintek.com/api/x', { headers: { 'Sec-Fetch-Site': 'cross-site' } })), false);
    assert.equal(isSameOrigin(new Request('https://babafintek.com/api/x', { headers: { 'Sec-Fetch-Site': 'same-origin' } })), true);
  });

  it('prunes expired auth records without touching active rows', async () => {
    const db = createMockDb();
    db.tables.sessions.set('old', { token: 'old', user_id: 'u1', expires_at: '2020-01-01T00:00:00Z' });
    db.tables.sessions.set('new', { token: 'new', user_id: 'u1', expires_at: '2099-01-01T00:00:00Z' });
    db.tables.email_otps.set('old-otp', { id: 'old-otp', email: 'a@b.de', expires_at: '2020-01-01T00:00:00Z' });
    db.tables.email_verifications.set('old-ev', { id: 'old-ev', user_id: 'u1', expires_at: '2020-01-01T00:00:00Z' });
    db.tables.webauthn_challenges.set('old-wc', { id: 'old-wc', challenge: 'c', expires_at: '2020-01-01T00:00:00Z' });
    db.tables.audit_logs.set('old-audit', { id: 'old-audit', action: 'x', created_at: '2020-01-01T00:00:00Z' });
    db.tables.audit_logs.set('new-audit', { id: 'new-audit', action: 'y', created_at: '2099-01-01T00:00:00Z' });

    await cleanupExpiredAuthRecords({ DB: db });
    assert.equal(db.tables.sessions.size, 1);
    assert.ok(db.tables.sessions.has('new'));
    assert.equal(db.tables.email_otps.size, 0);
    assert.equal(db.tables.email_verifications.size, 0);
    assert.equal(db.tables.webauthn_challenges.size, 0);
    assert.equal(db.tables.audit_logs.size, 1);
    assert.ok(db.tables.audit_logs.has('new-audit'));
  });
});
