let schemaReady = false;

/**
 * Ensures backward-compatible D1 tables and columns exist.
 * Never seeds or overwrites existing rows on Cloudflare D1.
 */
export async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch([
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS users (' +
        'id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT, ' +
        'password_hash TEXT, provider TEXT, is_admin INTEGER DEFAULT 0, created_at TEXT)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS sessions (' +
        'token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS password_resets (' +
        'id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, ' +
        'expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS email_otps (' +
        'id TEXT PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL, ' +
        'token_hash TEXT UNIQUE NOT NULL, attempts INTEGER DEFAULT 0, ' +
        'expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS passkeys (' +
        'id TEXT PRIMARY KEY, user_id TEXT NOT NULL, public_key_spki TEXT NOT NULL, ' +
        'alg INTEGER NOT NULL, sign_count INTEGER DEFAULT 0, device_name TEXT, ' +
        'created_at TEXT, last_used_at TEXT)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS webauthn_challenges (' +
        'id TEXT PRIMARY KEY, challenge TEXT UNIQUE NOT NULL, user_id TEXT, ' +
        'purpose TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS recommendations (' +
        'id TEXT PRIMARY KEY, symbol TEXT NOT NULL, name TEXT, sector TEXT, exchange TEXT, ' +
        'buy_low REAL, buy_high REAL, target REAL, stop_loss REAL, ltp REAL, ' +
        'entry_price REAL, high_price REAL, horizon TEXT, horizon_end TEXT, risk TEXT, thesis TEXT, ' +
        'status TEXT NOT NULL DEFAULT \'active\', ' +
        'rec_date TEXT, target_date TEXT, outcome TEXT, outcome_date TEXT, result TEXT, ' +
        'exit_price REAL, exit_reason TEXT, closed_at TEXT, created_at TEXT, updated_at TEXT)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS email_verifications (' +
        'id TEXT PRIMARY KEY, user_id TEXT NOT NULL, email TEXT NOT NULL, ' +
        'token_hash TEXT UNIQUE NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT)'
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS audit_logs (' +
        'id TEXT PRIMARY KEY, actor_user_id TEXT, actor_email TEXT, action TEXT NOT NULL, ' +
        'target_type TEXT, target_id TEXT, details TEXT, created_at TEXT NOT NULL)'
    ),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_rec_status ON recommendations (status)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_resets_user ON password_resets (user_id)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_resets_expires ON password_resets (expires_at)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_otps_email ON email_otps (email)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_otps_expires ON email_otps (expires_at)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_verify_user ON email_verifications (user_id)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_verify_expires ON email_verifications (expires_at)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_passkeys_user ON passkeys (user_id)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_webauthn_exp ON webauthn_challenges (expires_at)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs (actor_user_id)'),
  ]);

  const migrations = [
    'ALTER TABLE recommendations ADD COLUMN rec_date TEXT',
    'ALTER TABLE recommendations ADD COLUMN target_date TEXT',
    'ALTER TABLE recommendations ADD COLUMN entry_price REAL',
    'ALTER TABLE recommendations ADD COLUMN high_price REAL',
    'ALTER TABLE recommendations ADD COLUMN horizon_end TEXT',
    'ALTER TABLE recommendations ADD COLUMN outcome TEXT',
    'ALTER TABLE recommendations ADD COLUMN outcome_date TEXT',
    // Future-ready optional multi-market & role columns (safe no-op if already present).
    'ALTER TABLE recommendations ADD COLUMN currency TEXT',
    'ALTER TABLE recommendations ADD COLUMN market TEXT',
    'ALTER TABLE users ADD COLUMN role TEXT',
    'ALTER TABLE users ADD COLUMN password_updated_at TEXT',
    'ALTER TABLE users ADD COLUMN email_verified INTEGER DEFAULT 1',
    "ALTER TABLE users ADD COLUMN status TEXT DEFAULT 'active'",
    'ALTER TABLE users ADD COLUMN consent_at TEXT',
    'ALTER TABLE users ADD COLUMN consent_version TEXT',
    'ALTER TABLE users ADD COLUMN adult_confirmed_at TEXT',
    'ALTER TABLE recommendations ADD COLUMN result TEXT',
    'CREATE INDEX IF NOT EXISTS idx_rec_result ON recommendations (result)',
  ];

  for (const sql of migrations) {
    try {
      await env.DB.prepare(sql).run();
    } catch {
      // Column or index already exists on this D1 database.
    }
  }

  // Non-destructive backfill for legacy rows that already have outcome Hit/Miss.
  try {
    await env.DB.prepare(
      "UPDATE recommendations SET result = CASE WHEN outcome = 'Hit' THEN 'Success' WHEN outcome = 'Miss' THEN 'Failure' END WHERE result IS NULL AND outcome IN ('Hit', 'Miss')"
    ).run();
  } catch {
    // Safe no-op.
  }

  schemaReady = true;
}

export function serializeUser(row) {
  if (!row) return null;
  const isAdmin = Number(row.is_admin) === 1;
  return {
    id: row.id,
    email: row.email,
    name: row.name || '',
    provider: row.provider || 'email',
    is_admin: isAdmin,
    role: row.role || (isAdmin ? 'admin' : 'member'),
    email_verified: row.email_verified === undefined || row.email_verified === null ? true : Number(row.email_verified) === 1,
    status: row.status || 'active',
    created_at: row.created_at || null,
    consent_at: row.consent_at || null,
    consent_version: row.consent_version || null,
  };
}

export function serializeRecommendation(row) {
  if (!row) return null;
  const exchange = (row.exchange || 'NSE').toUpperCase();
  const market = row.market || (exchange === 'NASDAQ' || exchange === 'NYSE' ? 'US' : exchange === 'XETRA' ? 'DE' : 'IN');
  const currency = row.currency || (market === 'US' ? 'USD' : market === 'DE' ? 'EUR' : 'INR');
  return {
    id: row.id,
    symbol: row.symbol,
    name: row.name || '',
    sector: row.sector || '',
    exchange,
    market,
    currency,
    buy_low: row.buy_low ?? null,
    buy_high: row.buy_high ?? null,
    target: row.target ?? null,
    stop_loss: row.stop_loss ?? null,
    ltp: row.ltp ?? null,
    entry_price: row.entry_price ?? null,
    high_price: row.high_price ?? null,
    horizon: row.horizon || '',
    horizon_end: row.horizon_end || null,
    risk: row.risk || '',
    thesis: row.thesis || '',
    status: row.status || 'active',
    rec_date: row.rec_date || null,
    target_date: row.target_date || null,
    outcome: row.outcome || null,
    outcome_date: row.outcome_date || null,
    result: row.result || (row.outcome === 'Hit' ? 'Success' : row.outcome === 'Miss' ? 'Failure' : null),
    exit_price: row.exit_price ?? null,
    exit_reason: row.exit_reason || null,
    closed_at: row.closed_at || null,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}
