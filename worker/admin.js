import { json, newId, readBody } from './config.js';
import { serializeUser } from './db.js';

/**
 * Records a lightweight security/compliance audit event without throwing
 * if audit storage is unavailable during a request.
 */
export async function recordAuditLog(env, { actorUserId = null, actorEmail = '', action, targetType = '', targetId = '', details = '' }) {
  try {
    await env.DB.prepare(
      'INSERT INTO audit_logs (id, actor_user_id, actor_email, action, target_type, target_id, details, created_at) VALUES (?,?,?,?,?,?,?,?)'
    )
      .bind(
        newId(),
        actorUserId || null,
        String(actorEmail || '').slice(0, 254),
        String(action || '').slice(0, 80),
        String(targetType || '').slice(0, 60),
        String(targetId || '').slice(0, 120),
        String(details || '').slice(0, 500),
        new Date().toISOString()
      )
      .run();
  } catch {
    // Non-fatal: do not break primary action if audit write fails.
  }
}

export async function handleAdminListUsers(user, env) {
  if (!user || !user.is_admin) return json({ error: 'Not authorised' }, 403);
  const res = await env.DB.prepare(
    'SELECT id, email, name, provider, is_admin, role, email_verified, status, consent_at, consent_version, created_at ' +
      'FROM users ORDER BY created_at DESC'
  ).all();
  let sessionCounts = new Map();
  let passkeyCounts = new Map();
  try {
    const nowIso = new Date().toISOString();
    const sRes = await env.DB.prepare(
      'SELECT user_id, COUNT(*) AS cnt FROM sessions WHERE expires_at > ? GROUP BY user_id'
    )
      .bind(nowIso)
      .all();
    for (const r of sRes.results || []) sessionCounts.set(r.user_id, Number(r.cnt || 0));
  } catch {
    // Non-fatal on older schemas.
  }
  try {
    const pRes = await env.DB.prepare(
      'SELECT user_id, COUNT(*) AS cnt FROM passkeys GROUP BY user_id'
    ).all();
    for (const r of pRes.results || []) passkeyCounts.set(r.user_id, Number(r.cnt || 0));
  } catch {
    // Non-fatal on older schemas.
  }
  return json({
    users: (res.results || []).map((row) => ({
      ...serializeUser(row),
      active_sessions: sessionCounts.get(row.id) || 0,
      passkeys_count: passkeyCounts.get(row.id) || 0,
    })),
  });
}

export async function handleAdminSetUserStatus(targetId, request, user, env) {
  if (!user || !user.is_admin) return json({ error: 'Not authorised' }, 403);
  const cleanId = String(targetId || '').trim();
  if (!cleanId) return json({ error: 'User ID is required.' }, 400);
  if (cleanId === user.id) {
    return json({ error: 'You cannot suspend your own administrator account.' }, 400);
  }

  const body = await readBody(request);
  const status = String(body?.status || '').trim().toLowerCase();
  if (status !== 'active' && status !== 'suspended') {
    return json({ error: 'Status must be active or suspended.' }, 400);
  }

  const target = await env.DB.prepare('SELECT id, email, is_admin, status FROM users WHERE id = ?')
    .bind(cleanId)
    .first();
  if (!target) return json({ error: 'User not found.' }, 404);

  if (status === 'suspended' && Number(target.is_admin) === 1) {
    const cntRow = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM users WHERE is_admin = 1 AND (status IS NULL OR status = 'active')"
    ).first();
    if (Number(cntRow?.cnt || 0) <= 1) {
      return json({ error: 'Cannot suspend the last active administrator.' }, 400);
    }
  }

  await env.DB.prepare('UPDATE users SET status = ? WHERE id = ?').bind(status, cleanId).run();
  if (status === 'suspended') {
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(cleanId).run();
  }

  await recordAuditLog(env, {
    actorUserId: user.id,
    actorEmail: user.email,
    action: status === 'suspended' ? 'admin.user_suspended' : 'admin.user_activated',
    targetType: 'user',
    targetId: cleanId,
    details: `status=${status}`,
  });

  return json({ ok: true, id: cleanId, status });
}

export async function handleAdminRevokeUserSessions(targetId, user, env) {
  if (!user || !user.is_admin) return json({ error: 'Not authorised' }, 403);
  const cleanId = String(targetId || '').trim();
  if (!cleanId) return json({ error: 'User ID is required.' }, 400);

  const target = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(cleanId).first();
  if (!target) return json({ error: 'User not found.' }, 404);

  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(cleanId).run();
  await recordAuditLog(env, {
    actorUserId: user.id,
    actorEmail: user.email,
    action: 'admin.sessions_revoked',
    targetType: 'user',
    targetId: cleanId,
    details: 'Revoked all active sessions',
  });

  return json({ ok: true });
}

export async function handleAdminDeleteUser(targetId, user, env) {
  if (!user || !user.is_admin) return json({ error: 'Not authorised' }, 403);
  const cleanId = String(targetId || '').trim();
  if (!cleanId) return json({ error: 'User ID is required.' }, 400);
  if (cleanId === user.id) {
    return json({ error: 'Use Account settings to delete your own account.' }, 400);
  }

  const target = await env.DB.prepare('SELECT id, email, is_admin FROM users WHERE id = ?')
    .bind(cleanId)
    .first();
  if (!target) return json({ error: 'User not found.' }, 404);

  if (Number(target.is_admin) === 1) {
    const cntRow = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM users WHERE is_admin = 1 AND (status IS NULL OR status = 'active')"
    ).first();
    if (Number(cntRow?.cnt || 0) <= 1) {
      return json({ error: 'Cannot delete the last active administrator.' }, 400);
    }
  }

  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(cleanId).run();
  await env.DB.prepare('DELETE FROM password_resets WHERE user_id = ?').bind(cleanId).run();
  await env.DB.prepare('DELETE FROM email_verifications WHERE user_id = ?').bind(cleanId).run();
  await env.DB.prepare('DELETE FROM email_otps WHERE email = ?').bind(target.email).run();
  await env.DB.prepare('DELETE FROM webauthn_challenges WHERE user_id = ?').bind(cleanId).run();
  await env.DB.prepare('DELETE FROM passkeys WHERE user_id = ?').bind(cleanId).run();
  await env.DB.prepare(
    "UPDATE audit_logs SET actor_user_id = NULL, actor_email = 'deleted-user' WHERE actor_user_id = ? OR actor_email = ?"
  )
    .bind(cleanId, target.email)
    .run();
  await env.DB.prepare(
    "UPDATE audit_logs SET target_id = 'erased' WHERE target_type = 'user' AND target_id = ?"
  )
    .bind(cleanId)
    .run();
  await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(cleanId).run();

  await recordAuditLog(env, {
    actorUserId: user.id,
    actorEmail: user.email,
    action: 'admin.user_deleted',
    targetType: 'user',
    targetId: 'erased',
    details: 'GDPR/DPDP/CCPA erasure completed',
  });

  return json({ ok: true });
}

export async function handleAdminAuditLogs(user, env) {
  if (!user || !user.is_admin) return json({ error: 'Not authorised' }, 403);
  const res = await env.DB.prepare(
    'SELECT id, actor_user_id, actor_email, action, target_type, target_id, details, created_at ' +
      'FROM audit_logs ORDER BY created_at DESC LIMIT ?'
  )
    .bind(100)
    .all();
  return json({ logs: res.results || [] });
}

/**
 * Deletes expired transient authentication artifacts during scheduled cron runs.
 * Never removes active sessions or user records.
 */
export async function cleanupExpiredAuthRecords(env) {
  const nowIso = new Date().toISOString();
  const auditCutoffIso = new Date(Date.now() - 365 * 86400_000).toISOString();
  const queries = [
    ['DELETE FROM sessions WHERE expires_at <= ?', nowIso],
    ['DELETE FROM password_resets WHERE expires_at <= ?', nowIso],
    ['DELETE FROM email_otps WHERE expires_at <= ?', nowIso],
    ['DELETE FROM email_verifications WHERE expires_at <= ?', nowIso],
    ['DELETE FROM webauthn_challenges WHERE expires_at <= ?', nowIso],
    ['DELETE FROM audit_logs WHERE created_at <= ?', auditCutoffIso],
  ];
  for (const [sql, param] of queries) {
    try {
      await env.DB.prepare(sql).bind(param).run();
    } catch {
      // Safe no-op if a table does not exist in an older environment.
    }
  }
}
