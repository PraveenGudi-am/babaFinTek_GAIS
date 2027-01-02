export type User = {
  id: string;
  email: string;
  name: string;
  provider: string;
  is_admin: boolean;
  role: 'admin' | 'member' | 'advisor' | 'client';
  email_verified?: boolean;
  status?: 'active' | 'suspended';
  created_at?: string | null;
  consent_at?: string | null;
  consent_version?: string | null;
};

export type AdminUserRecord = {
  id: string;
  email: string;
  name: string;
  provider: string;
  is_admin: boolean;
  role: string;
  email_verified: boolean;
  status: 'active' | 'suspended';
  created_at: string | null;
  consent_at: string | null;
  consent_version: string | null;
  active_sessions: number;
  passkeys_count: number;
};

export type AuditLogEntry = {
  id: string;
  actor_user_id: string | null;
  actor_email: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: string | null;
  created_at: string;
};

export type Recommendation = {
  id: string;
  symbol: string;
  name: string;
  sector: string;
  exchange: string;
  market: string;
  currency: string;
  buy_low: number;
  buy_high: number;
  target: number | null;
  stop_loss: number | null;
  ltp: number | null;
  day_change_pct?: number | null;
  entry_price: number | null;
  high_price: number | null;
  horizon: string;
  horizon_end: string | null;
  risk: string;
  thesis: string;
  status: 'active' | 'history';
  rec_date: string | null;
  target_date: string | null;
  outcome: 'Hit' | 'Miss' | null;
  outcome_date: string | null;
  result: 'Success' | 'Failure' | null;
  exit_price: number | null;
  exit_reason: string | null;
  closed_at: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type ChartPoint = {
  date: string;
  close: number;
  high: number;
  low: number;
};

export type ChartResponse = {
  symbol: string;
  ticker: string;
  currency: string;
  source: string;
  points: ChartPoint[];
};

export type RangeStatus = 'in-range' | 'below-range' | 'above-range' | 'unknown';

export type ToastMessage = {
  id: number;
  type: 'ok' | 'err' | 'info';
  text: string;
};

export type RecommendationInput = {
  id?: string;
  symbol: string;
  name: string;
  sector: string;
  exchange: string;
  buy_low: string;
  buy_high: string;
  target: string;
  stop_loss: string;
  ltp: string;
  entry_price: string;
  high_price: string;
  horizon: string;
  horizon_end: string;
  risk: string;
  thesis: string;
  rec_date: string;
  target_date: string;
  outcome: string;
  result: string;
  exit_price?: string;
  exit_reason?: string;
  closed_at?: string;
};
