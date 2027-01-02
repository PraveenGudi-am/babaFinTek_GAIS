import {
  CONSENT_VERSION,
  SESSION_DAYS,
  b64url,
  b64urlDecode,
  newId,
  newToken,
  parseCookies,
  readBody,
  redirect,
  resolveAppOrigin,
  sessionCookie,
  sha256Hex,
  timingSafeEqualStr,
} from './config.js';
import { createSession, isAdminEmail } from './auth.js';

function pemToArrayBuffer(pem) {
  const clean = String(pem || '')
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function jsonB64url(obj) {
  return b64url(new TextEncoder().encode(JSON.stringify(obj)));
}

async function generateAppleClientSecret(env) {
  const now = Math.floor(Date.now() / 1000);
  const header = jsonB64url({ alg: 'ES256', kid: env.APPLE_KEY_ID });
  const payload = jsonB64url({
    iss: env.APPLE_TEAM_ID,
    iat: now,
    exp: now + 300,
    aud: 'https://appleid.apple.com',
    sub: env.APPLE_CLIENT_ID,
  });
  const signingInput = `${header}.${payload}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(env.APPLE_PRIVATE_KEY),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: { name: 'SHA-256' } },
    key,
    new TextEncoder().encode(signingInput)
  );
  return `${signingInput}.${b64url(new Uint8Array(signature))}`;
}

async function verifyAppleIdToken(idToken, expectedClientId, expectedNonce) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) return null;

  const header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
  if (header.alg !== 'RS256' || !header.kid) return null;

  const jwksResp = await fetch('https://appleid.apple.com/auth/keys');
  if (!jwksResp.ok) return null;
  const jwks = await jwksResp.json();
  const jwk = (jwks?.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) return null;

  const pubKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const sigBytes = b64urlDecode(parts[2]);
  const dataBytes = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pubKey, sigBytes, dataBytes);
  if (!ok) return null;

  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== 'https://appleid.apple.com') return null;
  if (payload.aud !== expectedClientId) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= now) return null;
  if (expectedNonce && !timingSafeEqualStr(String(payload.nonce || ''), expectedNonce)) return null;

  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
  if (!payload.email || !emailVerified) return null;
  return payload;
}

async function upsertOAuthUser(env, { email, name, provider }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(name || '').trim().slice(0, 120);
  const admin = isAdminEmail(env, cleanEmail) ? 1 : 0;
  const nowIso = new Date().toISOString();

  let user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(cleanEmail).first();
  if (!user) {
    const id = newId();
    await env.DB.prepare(
      'INSERT INTO users (id, email, name, password_hash, provider, is_admin, role, created_at, email_verified, status, consent_at, consent_version, adult_confirmed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
    )
      .bind(id, cleanEmail, cleanName, null, provider, admin, admin ? 'admin' : 'member', nowIso, 1, 'active', nowIso, CONSENT_VERSION, nowIso)
      .run();
    return { id, suspended: false };
  }

  if ((user.status || 'active') === 'suspended') {
    return { id: user.id, suspended: true };
  }

  await env.DB.prepare('UPDATE users SET email_verified = 1, is_admin = ?, role = ? WHERE id = ?')
    .bind(admin, admin ? 'admin' : 'member', user.id)
    .run();
  return { id: user.id, suspended: false };
}

export function isMicrosoftEnabled(env) {
  return Boolean(env?.MICROSOFT_CLIENT_ID && env?.MICROSOFT_CLIENT_SECRET);
}

export function isAppleEnabled(env) {
  return Boolean(
    env?.APPLE_CLIENT_ID && env?.APPLE_TEAM_ID && env?.APPLE_KEY_ID && env?.APPLE_PRIVATE_KEY
  );
}

export async function handleMicrosoftStart(request, env) {
  if (!isMicrosoftEnabled(env)) {
    return redirect('/login?err=' + encodeURIComponent('Microsoft sign-in is not configured yet.'));
  }
  const origin = resolveAppOrigin(request, env);
  const tenant = String(env.MICROSOFT_TENANT || 'common').trim();
  const state = newToken();
  const codeVerifier = newToken();
  const codeChallenge = b64url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier)))
  );

  const authUrl =
    `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/authorize?` +
    new URLSearchParams({
      client_id: env.MICROSOFT_CLIENT_ID,
      response_type: 'code',
      redirect_uri: `${origin}/auth/microsoft/callback`,
      response_mode: 'query',
      scope: 'openid email profile',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();

  const headers = new Headers({ Location: authUrl });
  headers.append('Set-Cookie', `bf_ms_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  headers.append('Set-Cookie', `bf_ms_pkce=${codeVerifier}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  return new Response(null, { status: 302, headers });
}

export async function handleMicrosoftCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookies = parseCookies(request);
  const clearCookies = (res) => {
    res.headers.append('Set-Cookie', 'bf_ms_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    res.headers.append('Set-Cookie', 'bf_ms_pkce=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    return res;
  };

  if (!code || !state || !cookies.bf_ms_state || !timingSafeEqualStr(cookies.bf_ms_state, state)) {
    return clearCookies(
      redirect('/login?err=' + encodeURIComponent('Microsoft sign-in could not be verified. Please try again.'))
    );
  }

  try {
    const origin = resolveAppOrigin(request, env);
    const tenant = String(env.MICROSOFT_TENANT || 'common').trim();
    const tokenRes = await fetch(
      `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: env.MICROSOFT_CLIENT_ID,
          client_secret: env.MICROSOFT_CLIENT_SECRET,
          code,
          redirect_uri: `${origin}/auth/microsoft/callback`,
          grant_type: 'authorization_code',
          code_verifier: cookies.bf_ms_pkce || '',
        }),
      }
    );
    if (!tokenRes.ok) {
      return clearCookies(redirect('/login?err=' + encodeURIComponent('Microsoft token exchange failed.')));
    }
    const tokenData = await tokenRes.json();
    const infoRes = await fetch('https://graph.microsoft.com/oidc/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!infoRes.ok) {
      return clearCookies(redirect('/login?err=' + encodeURIComponent('Could not read Microsoft profile.')));
    }
    const profile = await infoRes.json();
    const emailVerified = profile.email_verified === true || profile.email_verified === 'true';
    const email = String(profile.email || '').trim().toLowerCase();
    if (!email || !email.includes('@') || !emailVerified) {
      return clearCookies(
        redirect('/login?err=' + encodeURIComponent('Your Microsoft account must have a verified email address to sign in.'))
      );
    }

    const result = await upsertOAuthUser(env, {
      email,
      name: String(profile.name || '').trim(),
      provider: 'microsoft',
    });
    if (result.suspended) {
      return clearCookies(redirect('/login?err=' + encodeURIComponent('This account has been suspended.')));
    }
    const sid = await createSession(env, result.id);
    const isHttps = url.protocol === 'https:';
    const headers = new Headers({ Location: '/recommendations' });
    headers.append('Set-Cookie', sessionCookie(sid, SESSION_DAYS * 86400, isHttps));
    headers.append('Set-Cookie', 'bf_ms_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    headers.append('Set-Cookie', 'bf_ms_pkce=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    return new Response(null, { status: 302, headers });
  } catch {
    return clearCookies(redirect('/login?err=' + encodeURIComponent('Microsoft sign-in failed unexpectedly.')));
  }
}

export async function handleAppleStart(request, env) {
  if (!isAppleEnabled(env)) {
    return redirect('/login?err=' + encodeURIComponent('Apple sign-in is not configured yet.'));
  }
  const origin = resolveAppOrigin(request, env);
  const state = newToken();
  const nonce = newToken();
  const authUrl =
    'https://appleid.apple.com/auth/authorize?' +
    new URLSearchParams({
      client_id: env.APPLE_CLIENT_ID,
      redirect_uri: `${origin}/auth/apple/callback`,
      response_type: 'code',
      response_mode: 'form_post',
      scope: 'name email',
      state,
      nonce,
    }).toString();

  // SameSite=None is required because Apple posts the callback cross-site (form_post).
  const headers = new Headers({ Location: authUrl });
  headers.append('Set-Cookie', `bf_apple_state=${state}; Path=/auth/apple/callback; HttpOnly; Secure; SameSite=None; Max-Age=600`);
  headers.append('Set-Cookie', `bf_apple_nonce=${nonce}; Path=/auth/apple/callback; HttpOnly; Secure; SameSite=None; Max-Age=600`);
  return new Response(null, { status: 302, headers });
}

export async function handleAppleCallback(request, env) {
  const url = new URL(request.url);
  const cookies = parseCookies(request);
  const clearAppleCookies = (res) => {
    res.headers.append('Set-Cookie', 'bf_apple_state=; Path=/auth/apple/callback; HttpOnly; Secure; SameSite=None; Max-Age=0');
    res.headers.append('Set-Cookie', 'bf_apple_nonce=; Path=/auth/apple/callback; HttpOnly; Secure; SameSite=None; Max-Age=0');
    return res;
  };

  if (!isAppleEnabled(env)) {
    return clearAppleCookies(
      redirect('/login?err=' + encodeURIComponent('Apple sign-in is not configured yet.'))
    );
  }

  const body = await readBody(request);
  const code = String(body?.code || '').trim();
  const state = String(body?.state || '').trim();
  let suppliedName = '';
  if (body?.user) {
    try {
      const parsedUser = typeof body.user === 'string' ? JSON.parse(body.user) : body.user;
      suppliedName = [parsedUser?.name?.firstName, parsedUser?.name?.lastName].filter(Boolean).join(' ').trim();
    } catch {
      suppliedName = '';
    }
  }

  if (!code || !state || !cookies.bf_apple_state || !timingSafeEqualStr(cookies.bf_apple_state, state) || !cookies.bf_apple_nonce) {
    return clearAppleCookies(
      redirect('/login?err=' + encodeURIComponent('Apple sign-in could not be verified. Please try again.'))
    );
  }

  try {
    const origin = resolveAppOrigin(request, env);
    const clientSecret = await generateAppleClientSecret(env);
    const tokenRes = await fetch('https://appleid.apple.com/auth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.APPLE_CLIENT_ID,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: `${origin}/auth/apple/callback`,
      }),
    });
    if (!tokenRes.ok) {
      return clearAppleCookies(redirect('/login?err=' + encodeURIComponent('Apple token exchange failed.')));
    }
    const tokenData = await tokenRes.json();
    const verifiedClaims = await verifyAppleIdToken(tokenData.id_token, env.APPLE_CLIENT_ID, cookies.bf_apple_nonce);
    if (!verifiedClaims) {
      return clearAppleCookies(redirect('/login?err=' + encodeURIComponent('Apple identity token could not be verified.')));
    }

    const result = await upsertOAuthUser(env, {
      email: verifiedClaims.email,
      name: suppliedName,
      provider: 'apple',
    });
    if (result.suspended) {
      return clearAppleCookies(redirect('/login?err=' + encodeURIComponent('This account has been suspended.')));
    }
    const sid = await createSession(env, result.id);
    const isHttps = url.protocol === 'https:';
    const headers = new Headers({ Location: '/recommendations' });
    headers.append('Set-Cookie', sessionCookie(sid, SESSION_DAYS * 86400, isHttps));
    headers.append('Set-Cookie', 'bf_apple_state=; Path=/auth/apple/callback; HttpOnly; Secure; SameSite=None; Max-Age=0');
    headers.append('Set-Cookie', 'bf_apple_nonce=; Path=/auth/apple/callback; HttpOnly; Secure; SameSite=None; Max-Age=0');
    return new Response(null, { status: 302, headers });
  } catch {
    return clearAppleCookies(redirect('/login?err=' + encodeURIComponent('Apple sign-in failed unexpectedly.')));
  }
}

export async function createEmailHashPair(email, code) {
  return sha256Hex(`${String(email).trim().toLowerCase()}:${String(code).trim()}`);
}
