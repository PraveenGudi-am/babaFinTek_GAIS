export const SITE = {
  name: 'BabaFintek Research',
  short: 'BabaFintek',
  domain: 'babafintek.com',
};

export const COOKIE_NAME = 'bf_sid';
export const SESSION_DAYS = 30;
export const PBKDF2_ITERATIONS = 100000;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const RESET_TOKEN_MINUTES = 30;
export const EMAIL_OTP_MINUTES = 10;
export const EMAIL_VERIFY_HOURS = 24;
export const CONSENT_VERSION = '2027-01-01';
export const OTP_MAX_ATTEMPTS = 5;
export const PASSKEY_CHALLENGE_MINUTES = 5;

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://login.microsoftonline.com https://appleid.apple.com",
].join('; ');

export function applyHtmlSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    headers.set(k, v);
  }
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  const ct = (headers.get('Content-Type') || '').toLowerCase();
  if (ct.includes('text/html')) {
    headers.set('Content-Security-Policy', HTML_CSP);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

export function redirect(location, extraHeaders = {}) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

/**
 * Validates standard email addresses across global and European providers
 * (e.g., gmx.de, t-online.de, web.de, freenet.de, orange.fr, proton.me, subdomains, +tags).
 */
export function isValidEmail(value) {
  if (typeof value !== 'string') return false;
  const email = value.trim();
  if (email.length < 5 || email.length > 254) return false;
  // Reject any whitespace or ASCII control characters.
  if (/[\x00-\x1f\x7f\s]/.test(email)) return false;

  const at = email.indexOf('@');
  if (at < 1 || at !== email.lastIndexOf('@')) return false;

  const local = email.slice(0, at);
  const domain = email.slice(at + 1);

  if (local.length < 1 || local.length > 64) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;

  if (domain.length < 3 || domain.length > 253) return false;
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return false;

  const labels = domain.split('.');
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (label.length < 1 || label.length > 63) return false;
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label)) return false;
  }

  const tld = labels[labels.length - 1];
  if (!/^(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{2,59})$/.test(tld)) return false;

  return true;
}

/**
 * Validates password bounds without trimming significant leading/trailing spaces.
 */
export function validatePassword(password) {
  if (typeof password !== 'string') {
    return { ok: false, error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.` };
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.` };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, error: `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.` };
  }
  if (password.trim().length === 0) {
    return { ok: false, error: 'Password cannot be only spaces.' };
  }
  return { ok: true };
}

export async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(String(input));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqualStr(a, b) {
  const sa = String(a);
  const sb = String(b);
  const maxLen = Math.max(sa.length, sb.length);
  let diff = sa.length ^ sb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/**
 * Defends cookie-authenticated state-changing requests against cross-site POSTs.
 * Requests without an Origin header (non-browser API calls) are allowed.
 */
export function isSameOrigin(request) {
  const fetchSite = (request.headers.get('Sec-Fetch-Site') || '').toLowerCase();
  if (fetchSite === 'cross-site') return false;

  const originHeader = request.headers.get('Origin');
  if (!originHeader) return true;
  try {
    const reqOrigin = new URL(request.url).origin;
    const headerOrigin = new URL(originHeader).origin;
    return reqOrigin === headerOrigin;
  } catch {
    return false;
  }
}

export function resolveAppOrigin(request, env) {
  const configured = String(env?.APP_URL || '').trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed APP_URL and fall back to request origin.
    }
  }
  return new URL(request.url).origin;
}

const rateBuckets = new Map();

export function checkRateLimit(key, max = 10, windowMs = 60_000) {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= max) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function resetRateLimits() {
  rateBuckets.clear();
}

export function num(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function newId() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function newToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return b64url(bytes);
}

export function b64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function b64url(bytes) {
  return b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(input) {
  const clean = String(input || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = clean.length % 4 === 0 ? '' : '='.repeat(4 - (clean.length % 4));
  const binary = atob(clean + pad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/**
 * Generates an unbiased 6-digit numeric OTP using Web Crypto rejection sampling.
 */
export function generateOtpCode() {
  const limit = Math.floor(0xffffffff / 1_000_000) * 1_000_000;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return String(buf[0] % 1_000_000).padStart(6, '0');
    }
  }
}

export function clientIpKey(request) {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

/**
 * Verifies a Cloudflare Turnstile response token on the server.
 * When TURNSTILE_SECRET_KEY is not configured, verification is skipped cleanly.
 */
export async function verifyTurnstile(env, token, remoteIp) {
  const secret = String(env?.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) return { ok: true, skipped: true };

  const responseToken = String(token || '').trim();
  if (!responseToken) {
    return { ok: false, error: 'Please complete the human verification check.' };
  }

  try {
    const form = new URLSearchParams({
      secret,
      response: responseToken,
    });
    if (remoteIp && remoteIp !== 'unknown') form.set('remoteip', remoteIp);

    const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
    });
    if (!resp.ok) {
      return { ok: false, error: 'Verification service unavailable. Please try again.' };
    }
    const data = await resp.json();
    if (!data?.success) {
      return { ok: false, error: 'Human verification failed. Please retry the check.' };
    }
    return { ok: true, skipped: false };
  } catch {
    return { ok: false, error: 'Could not verify the security check. Please try again.' };
  }
}

export function parseCookies(request) {
  const header = request.headers.get('Cookie') || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function sessionCookie(token, maxAge, isHttps = true) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export async function readBody(request) {
  const ct = (request.headers.get('Content-Type') || '').toLowerCase();
  if (ct.includes('application/json')) {
    try {
      const parsed = await request.json();
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  if (ct.includes('form')) {
    try {
      const fd = await request.formData();
      const obj = {};
      for (const [k, v] of fd.entries()) obj[k] = String(v);
      return obj;
    } catch {
      return {};
    }
  }
  try {
    const parsed = await request.json();
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}
