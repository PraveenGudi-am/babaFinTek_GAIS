import type { RangeStatus, Recommendation } from '../types';

/**
 * Formats prices using currency/locale metadata.
 * Defaults to INR (en-IN) today, ready for USD (en-US) and EUR (de-DE) expansion.
 */
export function formatPrice(value: number | null | undefined, currency = 'INR'): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  const cur = (currency || 'INR').toUpperCase();
  const locale = cur === 'USD' ? 'en-US' : cur === 'EUR' ? 'de-DE' : 'en-IN';
  const num = Number(value);
  const hasDecimals = Math.abs(num % 1) > 0.001;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: cur,
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatNumber(value: number | null | undefined, currency = 'INR'): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  const locale = currency === 'USD' ? 'en-US' : currency === 'EUR' ? 'de-DE' : 'en-IN';
  const num = Number(value);
  const hasDecimals = Math.abs(num % 1) > 0.001;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatRange(low: number | null | undefined, high: number | null | undefined, currency = 'INR'): string {
  if (low === null || low === undefined || high === null || high === undefined) return '—';
  return `${formatNumber(low, currency)} – ${formatNumber(high, currency)}`;
}

export function pctFrom(targetOrExit: number | null | undefined, base: number | null | undefined): number | null {
  if (targetOrExit === null || targetOrExit === undefined || base === null || base === undefined) return null;
  const b = Number(base);
  if (!Number.isFinite(b) || b <= 0) return null;
  return ((Number(targetOrExit) - b) / b) * 100;
}

export function formatPct(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Number(value.toFixed(decimals));
  const safe = Object.is(rounded, -0) ? 0 : rounded;
  const sign = safe > 0 ? '+' : '';
  return `${sign}${safe.toFixed(decimals)}%`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const datePart = String(iso).slice(0, 10);
  const d = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getRangeStatus(rec: Recommendation): RangeStatus {
  if (rec.ltp === null || rec.ltp === undefined) return 'unknown';
  if (rec.ltp > rec.buy_high) return 'above-range';
  if (rec.ltp < rec.buy_low) return 'below-range';
  return 'in-range';
}

export function getRangeLabel(status: RangeStatus): string {
  switch (status) {
    case 'in-range':
      return 'In buy range';
    case 'below-range':
      return 'Below buy range';
    case 'above-range':
      return 'Above buy range';
    default:
      return 'Price pending';
  }
}

export function isDue(rec: Recommendation): boolean {
  return Boolean(!rec.outcome && rec.horizon_end && rec.horizon_end <= todayIso());
}

export function getRiskReward(rec: Recommendation): number | null {
  const ref = rec.ltp ?? rec.entry_price ?? (rec.buy_low + rec.buy_high) / 2;
  if (!ref || rec.target === null || rec.stop_loss === null) return null;
  const reward = rec.target - ref;
  const risk = ref - rec.stop_loss;
  if (risk <= 0 || reward <= 0) return null;
  return reward / risk;
}

export function getRealisedReturn(rec: Recommendation): number | null {
  const base =
    rec.entry_price !== null && rec.entry_price !== undefined
      ? Number(rec.entry_price)
      : (Number(rec.buy_low) + Number(rec.buy_high)) / 2;
  return pctFrom(rec.exit_price, base);
}

export function getRecResult(rec: Pick<Recommendation, 'result' | 'outcome'>): 'Success' | 'Failure' | null {
  if (rec.result === 'Success' || rec.result === 'Failure') return rec.result;
  if (rec.outcome === 'Hit') return 'Success';
  if (rec.outcome === 'Miss') return 'Failure';
  return null;
}

export function addMonthsToIso(isoDate: string, months: number): string | null {
  const [y, m, d] = String(isoDate || '').slice(0, 10).split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return new Date(Date.UTC(y, m - 1 + months, d)).toISOString().slice(0, 10);
}

export function parseMonthsFromHorizon(horizon: string): number | null {
  const text = String(horizon || '').toLowerCase().trim();
  if (!text) return null;
  const matches = text.match(/(\d+(?:\.\d+)?)/g);
  if (!matches) return null;
  let best = Math.max(...matches.map(Number));
  if (!Number.isFinite(best) || best <= 0) return null;
  if (text.includes('year')) best *= 12;
  return best <= 120 ? Math.round(best) : null;
}
