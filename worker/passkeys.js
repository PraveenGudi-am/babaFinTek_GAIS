import {
  PASSKEY_CHALLENGE_MINUTES,
  SESSION_DAYS,
  b64url,
  b64urlDecode,
  checkRateLimit,
  clientIpKey,
  isValidEmail,
  json,
  newId,
  newToken,
  readBody,
  resolveAppOrigin,
  sessionCookie,
  sha256Hex,
  timingSafeEqualStr,
} from './config.js';
import { serializeUser } from './db.js';
import { createSession, isAdminEmail } from './auth.js';

function getRpId(origin) {
  return new URL(origin).hostname;
}

function parseAuthenticatorData(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 37) return null;
  const rpIdHash = bytes.slice(0, 32);
  const flags = bytes[32];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const signCount = view.getUint32(33, false);
  return {
    rpIdHash,
    userPresent: (flags & 0x01) !== 0,
    userVerified: (flags & 0x04) !== 0,
    signCount,
  };
}

/**
 * Converts an ASN.1 DER ECDSA signature (as returned by WebAuthn) into the
 * fixed 64-byte IEEE P1363 raw (r || s) format expected by Web Crypto.
 */
export function derToRawEcdsa(derBytes) {
  if (!(derBytes instanceof Uint8Array)) return null;
  // Already raw P1363 (64 bytes)
  if (derBytes.length === 64) return derBytes;
  if (derBytes.length < 8 || derBytes[0] !== 0x30) return null;
  let offset = 2;
  if (derBytes[1] & 0x80) {
    const lenBytes = derBytes[1] & 0x7f;
    offset = 2 + lenBytes;
  }
  if (derBytes[offset] !== 0x02) return null;
  const rLen = derBytes[offset + 1];
  const rStart = offset + 2;
  const rEnd = rStart + rLen;
  if (rEnd >= derBytes.length) return null;
  const r = derBytes.slice(rStart, rEnd);

  offset = rEnd;
  if (derBytes[offset] !== 0x02) return null;
  const sLen = derBytes[offset + 1];
  const sStart = offset + 2;
  const sEnd = sStart + sLen;
  if (sEnd > derBytes.length) return null;
  const s = derBytes.slice(sStart, sEnd);

  const out = new Uint8Array(64);
  const rTrim = r[0] === 0 && r.length > 32 ? r.slice(r.length - 32) : r;
  const sTrim = s[0] === 0 && s.length > 32 ? s.slice(s.length - 32) : s;
  if (rTrim.length > 32 || sTrim.length > 32) return null;
  out.set(rTrim, 32 - rTrim.length);
  out.set(sTrim, 64 - sTrim.length);
  return out;
}

function bytesEqualHex(bytes, expectedHex) {
  const actualHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return timingSafeEqualStr(actualHex, expectedHex);
}

async function importPasskeyPublicKey(spkiBytes, alg) {
  if (alg === -7) {
    return crypto.subtle.importKey(
      'spki',
      spkiBytes,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
  }
  if (alg === -257) {
    return crypto.subtle.importKey(
      'spki',
      spkiBytes,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
  }
  throw new Error('Unsupported passkey algorithm');
}

async function verifyPasskeySignature(publicKey, alg, signatureBytes, signedData) {
  if (alg === -7) {
    const rawSig = derToRawEcdsa(signatureBytes);
    if (!rawSig) return false;
    return crypto.subtle.verify(
      { name: 'ECDSA', hash: { name: 'SHA-256' } },
      publicKey,
      rawSig,
      signedData
    );
  }
  if (alg === -257) {
    return crypto.subtle.verify(
      { name: 'RSASSA-PKCS1-v1_5' },
      publicKey,
      signatureBytes,
      signedData
    );
  }
  return false;
}

function decodeClientData(clientDataB64) {
  const raw = b64urlDecode(clientDataB64);
  const text = new TextDecoder().decode(raw);
  const parsed = JSON.parse(text);
  return { raw, parsed };
}

export async function handleListPasskeys(user, env) {
  if (!user) return json({ error: 'Sign in to manage passkeys.' }, 401);
  const rows = await env.DB.prepare(
    'SELECT id, device_name, created_at, last_used_at FROM passkeys WHERE user_id = ? ORDER BY created_at DESC'
  )
    .bind(user.id)
    .all();
  return json({ passkeys: rows.results || [] });
}

export async function handleDeletePasskey(id, user, env) {
  if (!user) return json({ error: 'Sign in to manage passkeys.' }, 401);
  const cleanId = String(id || '').trim();
  if (!cleanId) return json({ error: 'Passkey ID is required.' }, 400);
  await env.DB.prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?')
    .bind(cleanId, user.id)
    .run();
  return json({ ok: true });
}

export async function handlePasskeyRegisterOptions(request, user, env) {
  if (!user) return json({ error: 'Sign in before adding a passkey.' }, 401);
  const rl = checkRateLimit(`pk-reg:${user.id}`, 15, 10 * 60_000);
  if (!rl.allowed) return json({ error: 'Too many requests. Please wait a moment.' }, 429);

  const origin = resolveAppOrigin(request, env);
  const rpId = getRpId(origin);
  const challenge = newToken();
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + PASSKEY_CHALLENGE_MINUTES * 60_000).toISOString();

  await env.DB.prepare('DELETE FROM webauthn_challenges WHERE expires_at <= ?').bind(nowIso).run();
  await env.DB.prepare(
    'INSERT INTO webauthn_challenges (id, challenge, user_id, purpose, expires_at, created_at) VALUES (?,?,?,?,?,?)'
  )
    .bind(newId(), challenge, user.id, 'register', expiresAt, nowIso)
    .run();

  const existing = await env.DB.prepare('SELECT id FROM passkeys WHERE user_id = ?').bind(user.id).all();
  const excludeCredentials = (existing.results || []).map((row) => ({
    id: row.id,
    type: 'public-key',
  }));

  return json({
    challenge,
    rp: { name: 'BabaFintek Research', id: rpId },
    user: {
      id: b64url(new TextEncoder().encode(user.id)),
      name: user.email,
      displayName: user.name || user.email,
    },
    pubKeyCredParams: [
      { alg: -7, type: 'public-key' },
      { alg: -257, type: 'public-key' },
    ],
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'preferred',
    },
    timeout: PASSKEY_CHALLENGE_MINUTES * 60_000,
    attestation: 'none',
    excludeCredentials,
  });
}

export async function handlePasskeyRegisterVerify(request, user, env) {
  if (!user) return json({ error: 'Sign in before adding a passkey.' }, 401);
  const body = await readBody(request);
  const credentialId = String(body?.id || '').trim();
  const deviceName = String(body?.deviceName || 'Passkey').trim().slice(0, 80) || 'Passkey';
  const clientDataB64 = String(body?.response?.clientDataJSON || '').trim();
  const authDataB64 = String(body?.response?.authenticatorData || '').trim();
  const publicKeyB64 = String(body?.response?.publicKey || '').trim();
  const alg = Number(body?.response?.publicKeyAlgorithm ?? -7);

  if (!credentialId || !clientDataB64 || !authDataB64 || !publicKeyB64) {
    return json({ error: 'Incomplete passkey data returned by browser.' }, 400);
  }
  if (alg !== -7 && alg !== -257) {
    return json({ error: 'This authenticator algorithm is not supported.' }, 400);
  }

  let clientData;
  let authData;
  let spkiBytes;
  try {
    clientData = decodeClientData(clientDataB64);
    authData = parseAuthenticatorData(b64urlDecode(authDataB64));
    spkiBytes = b64urlDecode(publicKeyB64);
  } catch {
    return json({ error: 'Could not parse passkey response.' }, 400);
  }

  if (clientData.parsed?.type !== 'webauthn.create') {
    return json({ error: 'Invalid passkey registration type.' }, 400);
  }

  const origin = resolveAppOrigin(request, env);
  if (clientData.parsed?.origin !== origin) {
    return json({ error: 'Passkey origin mismatch.' }, 400);
  }

  const challenge = String(clientData.parsed?.challenge || '');
  const challengeRow = await env.DB.prepare('SELECT * FROM webauthn_challenges WHERE challenge = ?')
    .bind(challenge)
    .first();

  if (
    !challengeRow ||
    challengeRow.used_at ||
    challengeRow.purpose !== 'register' ||
    challengeRow.user_id !== user.id ||
    new Date(challengeRow.expires_at).getTime() <= Date.now()
  ) {
    return json({ error: 'Passkey challenge expired or invalid. Please try again.' }, 400);
  }

  const expectedRpHash = await sha256Hex(getRpId(origin));
  if (!authData || !bytesEqualHex(authData.rpIdHash, expectedRpHash) || !authData.userPresent) {
    return json({ error: 'Passkey verification failed for this domain.' }, 400);
  }

  try {
    await importPasskeyPublicKey(spkiBytes, alg);
  } catch {
    return json({ error: 'Invalid passkey public key format.' }, 400);
  }

  const nowIso = new Date().toISOString();
  const claim = await env.DB.prepare(
    'UPDATE webauthn_challenges SET used_at = ? WHERE id = ? AND used_at IS NULL'
  )
    .bind(nowIso, challengeRow.id)
    .run();
  if (claim?.meta && typeof claim.meta.changes === 'number' && claim.meta.changes === 0) {
    return json({ error: 'Passkey challenge was already used.' }, 400);
  }

  const existing = await env.DB.prepare('SELECT id FROM passkeys WHERE id = ?').bind(credentialId).first();
  if (existing) {
    return json({ error: 'This passkey is already registered.' }, 409);
  }

  await env.DB.prepare(
    'INSERT INTO passkeys (id, user_id, public_key_spki, alg, sign_count, device_name, created_at, last_used_at) VALUES (?,?,?,?,?,?,?,?)'
  )
    .bind(credentialId, user.id, publicKeyB64, alg, authData.signCount, deviceName, nowIso, null)
    .run();

  return json({ ok: true, passkey: { id: credentialId, device_name: deviceName, created_at: nowIso } }, 201);
}

export async function handlePasskeyLoginOptions(request, env) {
  const rl = checkRateLimit(`pk-opt:${clientIpKey(request)}`, 30, 10 * 60_000);
  if (!rl.allowed) return json({ error: 'Too many requests. Please wait a moment.' }, 429);

  const body = await readBody(request);
  const email = String(body?.email || '').trim().toLowerCase();
  const origin = resolveAppOrigin(request, env);
  const rpId = getRpId(origin);
  const challenge = newToken();
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + PASSKEY_CHALLENGE_MINUTES * 60_000).toISOString();

  await env.DB.prepare('DELETE FROM webauthn_challenges WHERE expires_at <= ?').bind(nowIso).run();
  await env.DB.prepare(
    'INSERT INTO webauthn_challenges (id, challenge, user_id, purpose, expires_at, created_at) VALUES (?,?,?,?,?,?)'
  )
    .bind(newId(), challenge, null, 'login', expiresAt, nowIso)
    .run();

  let allowCredentials = [];
  if (email && isValidEmail(email)) {
    const userRow = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (userRow) {
      const pks = await env.DB.prepare('SELECT id FROM passkeys WHERE user_id = ?').bind(userRow.id).all();
      allowCredentials = (pks.results || []).map((r) => ({ id: r.id, type: 'public-key' }));
    }
  }

  return json({
    challenge,
    rpId,
    timeout: PASSKEY_CHALLENGE_MINUTES * 60_000,
    userVerification: 'preferred',
    allowCredentials,
  });
}

export async function handlePasskeyLoginVerify(request, env) {
  const rl = checkRateLimit(`pk-login:${clientIpKey(request)}`, 30, 10 * 60_000);
  if (!rl.allowed) return json({ error: 'Too many sign-in attempts. Please wait a moment.' }, 429);

  const body = await readBody(request);
  const credentialId = String(body?.id || '').trim();
  const clientDataB64 = String(body?.response?.clientDataJSON || '').trim();
  const authDataB64 = String(body?.response?.authenticatorData || '').trim();
  const signatureB64 = String(body?.response?.signature || '').trim();

  if (!credentialId || !clientDataB64 || !authDataB64 || !signatureB64) {
    return json({ error: 'Incomplete passkey assertion.' }, 400);
  }

  let clientData;
  let authDataBytes;
  let authData;
  let signatureBytes;
  try {
    clientData = decodeClientData(clientDataB64);
    authDataBytes = b64urlDecode(authDataB64);
    authData = parseAuthenticatorData(authDataBytes);
    signatureBytes = b64urlDecode(signatureB64);
  } catch {
    return json({ error: 'Could not read passkey assertion.' }, 400);
  }

  if (clientData.parsed?.type !== 'webauthn.get') {
    return json({ error: 'Invalid passkey assertion type.' }, 400);
  }

  const origin = resolveAppOrigin(request, env);
  if (clientData.parsed?.origin !== origin) {
    return json({ error: 'Passkey origin mismatch.' }, 400);
  }

  const challenge = String(clientData.parsed?.challenge || '');
  const challengeRow = await env.DB.prepare('SELECT * FROM webauthn_challenges WHERE challenge = ?')
    .bind(challenge)
    .first();

  if (
    !challengeRow ||
    challengeRow.used_at ||
    challengeRow.purpose !== 'login' ||
    new Date(challengeRow.expires_at).getTime() <= Date.now()
  ) {
    return json({ error: 'Passkey challenge expired or invalid. Please try again.' }, 400);
  }

  const expectedRpHash = await sha256Hex(getRpId(origin));
  if (!authData || !bytesEqualHex(authData.rpIdHash, expectedRpHash) || !authData.userPresent) {
    return json({ error: 'Passkey verification failed for this domain.' }, 400);
  }

  const passkeyRow = await env.DB.prepare('SELECT * FROM passkeys WHERE id = ?').bind(credentialId).first();
  if (!passkeyRow) {
    return json({ error: 'No matching passkey found for this account.' }, 401);
  }

  // Verify signature over authenticatorData || SHA-256(clientDataJSON)
  const clientHash = new Uint8Array(await crypto.subtle.digest('SHA-256', clientData.raw));
  const signedData = new Uint8Array(authDataBytes.length + clientHash.length);
  signedData.set(authDataBytes, 0);
  signedData.set(clientHash, authDataBytes.length);

  let verified = false;
  try {
    const pubKey = await importPasskeyPublicKey(b64urlDecode(passkeyRow.public_key_spki), Number(passkeyRow.alg));
    verified = await verifyPasskeySignature(pubKey, Number(passkeyRow.alg), signatureBytes, signedData);
  } catch {
    verified = false;
  }

  if (!verified) {
    return json({ error: 'Passkey signature verification failed.' }, 401);
  }

  // Monotonic counter check detects cloned authenticators when counters are implemented.
  const prevCount = Number(passkeyRow.sign_count || 0);
  if (prevCount > 0 && authData.signCount > 0 && authData.signCount <= prevCount) {
    return json({ error: 'Passkey counter validation failed. Please sign in with email.' }, 401);
  }

  const nowIso = new Date().toISOString();
  const claim = await env.DB.prepare(
    'UPDATE webauthn_challenges SET used_at = ? WHERE id = ? AND used_at IS NULL'
  )
    .bind(nowIso, challengeRow.id)
    .run();
  if (claim?.meta && typeof claim.meta.changes === 'number' && claim.meta.changes === 0) {
    return json({ error: 'Passkey challenge was already used.' }, 400);
  }

  await env.DB.prepare('UPDATE passkeys SET sign_count = ?, last_used_at = ? WHERE id = ?')
    .bind(Math.max(prevCount, authData.signCount), nowIso, passkeyRow.id)
    .run();

  const userRow = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(passkeyRow.user_id).first();
  if (!userRow) {
    return json({ error: 'Account not found.' }, 401);
  }

  if ((userRow.status || 'active') === 'suspended') {
    return json({ error: 'This account has been suspended. Please contact support.' }, 403);
  }

  const isVerified = userRow.email_verified === undefined || userRow.email_verified === null ? true : Number(userRow.email_verified) === 1;
  let isAdmin = isVerified && isAdminEmail(env, userRow.email);
  let role = isAdmin ? 'admin' : 'member';
  if (Number(userRow.is_admin) !== (isAdmin ? 1 : 0)) {
    await env.DB.prepare('UPDATE users SET is_admin = ?, role = ? WHERE id = ?')
      .bind(isAdmin ? 1 : 0, role, userRow.id)
      .run();
  }

  const token = await createSession(env, userRow.id);
  const isHttps = new URL(request.url).protocol === 'https:';
  return json(
    { user: serializeUser({ ...userRow, is_admin: isAdmin ? 1 : 0, role }) },
    200,
    { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400, isHttps) }
  );
}
