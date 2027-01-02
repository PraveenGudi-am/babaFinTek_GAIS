import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { useTheme } from '../context/ThemeContext';
import {
  formatDate,
  formatNumber,
  formatPct,
  formatPrice,
  formatRange,
  getRangeLabel,
  getRangeStatus,
  getRealisedReturn,
  getRecResult,
  getRiskReward,
  pctFrom,
} from '../lib/format';
import { PriceRangeMeter } from './PriceRangeMeter';
import type { ChartResponse, Recommendation } from '../types';

type StockDetailDrawerProps = {
  rec: Recommendation | null;
  onClose: () => void;
};

const RANGES = [
  { id: '1mo', label: '1M' },
  { id: '3mo', label: '3M' },
  { id: '6mo', label: '6M' },
  { id: '1y', label: '1Y' },
];

export function StockDetailDrawer({ rec, onClose }: StockDetailDrawerProps) {
  const { theme } = useTheme();
  const [range, setRange] = useState('6mo');
  const [chart, setChart] = useState<ChartResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [chartError, setChartError] = useState('');

  useEffect(() => {
    if (!rec) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rec, onClose]);

  useEffect(() => {
    if (!rec) {
      setChart(null);
      setChartError('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setChartError('');
    api
      .chart(rec.symbol, rec.exchange, range)
      .then((data) => {
        if (!cancelled) setChart(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setChart(null);
          setChartError(err?.message || 'Price history chart is currently unavailable.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rec, range]);

  if (!rec) return null;

  const isDark = theme === 'dark';
  const strokeAccent = isDark ? '#4D94E0' : '#144A86';
  const gridColor = isDark ? '#262C36' : '#E4E2DC';
  const textMuted = isDark ? '#9AA3B0' : '#5E6470';
  const upColor = isDark ? '#4ADE80' : '#15803D';
  const downColor = isDark ? '#F87171' : '#B91C1C';

  const isHistory = rec.status === 'history';
  const upside = isHistory ? null : pctFrom(rec.target, rec.ltp);
  const downside = isHistory ? null : pctFrom(rec.stop_loss, rec.ltp);
  const rr = isHistory ? null : getRiskReward(rec);
  const rangeStatus = getRangeStatus(rec);
  const result = getRecResult(rec);
  const realised = isHistory ? getRealisedReturn(rec) : null;

  const yDomain: [number, number] | ['auto', 'auto'] = (() => {
    if (!chart?.points.length) return ['auto', 'auto'];
    const vals = chart.points.map((p) => p.close);
    if (rec.stop_loss !== null) vals.push(rec.stop_loss);
    if (rec.target !== null) vals.push(rec.target);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = (max - min) * 0.08;
    return [Math.floor(min - pad), Math.ceil(max + pad)];
  })();

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`${rec.symbol} details`}>
      <div
        className="absolute inset-0 bg-ink/35 dark:bg-black/60 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
      />

      <aside className="relative z-10 w-full max-w-2xl h-full bg-surface border-l border-line flex flex-col overflow-hidden">
        {/* Drawer header */}
        <div className="px-6 py-5 border-b border-line flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted">
              <span className="font-mono font-medium text-accent">{rec.exchange}</span>
              <span aria-hidden="true">·</span>
              <span>{rec.sector || 'Unclassified'}</span>
              {rec.risk && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{rec.risk} risk</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span
                className={
                  rec.status === 'history'
                    ? result === 'Success'
                      ? 'text-up font-medium'
                      : result === 'Failure'
                      ? 'text-down font-medium'
                      : 'text-muted'
                    : rangeStatus === 'in-range'
                    ? 'text-up font-medium'
                    : rangeStatus === 'above-range'
                    ? 'text-accent font-medium'
                    : 'text-warn font-medium'
                }
              >
                {rec.status === 'history' ? (result ? `Archived · ${result}` : 'Archived') : getRangeLabel(rangeStatus)}
              </span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-medium text-ink truncate">
              {rec.symbol}
              {rec.name && (
                <span className="ml-2.5 font-sans text-base font-normal text-muted">{rec.name}</span>
              )}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-md border border-line text-muted hover:text-ink hover:bg-surface-alt transition-colors cursor-pointer shrink-0"
            aria-label="Close detail panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Drawer scrollable content */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
          {/* Headline metrics */}
          <div className={`grid gap-5 pb-6 border-b border-line ${isHistory ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`}>
            {isHistory ? (
              <>
                <div>
                  <p className="text-xs text-muted">Exit price</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-ink">
                    {formatPrice(rec.exit_price, rec.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">Realised return</p>
                  <p
                    className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                      realised === null ? 'text-muted' : realised >= 0 ? 'text-up' : 'text-down'
                    }`}
                  >
                    {formatPct(realised)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">Result</p>
                  <p
                    className={`mt-1 font-mono text-xl font-semibold ${
                      result === 'Success' ? 'text-up' : result === 'Failure' ? 'text-down' : 'text-muted'
                    }`}
                  >
                    {result || 'Pending'}
                  </p>
                </div>
              </>
            ) : (
              <>
                <div>
                  <p className="text-xs text-muted">Last traded price</p>
                  <p
                    className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                      rangeStatus === 'in-range'
                        ? 'text-up'
                        : rangeStatus === 'above-range'
                        ? 'text-accent'
                        : rangeStatus === 'below-range'
                        ? 'text-warn'
                        : 'text-ink'
                    }`}
                  >
                    {formatPrice(rec.ltp, rec.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">Upside to target</p>
                  <p
                    className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                      upside === null ? 'text-muted' : upside >= 0 ? 'text-up' : 'text-down'
                    }`}
                  >
                    {formatPct(upside)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">Downside to stop</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-down">
                    {formatPct(downside)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">Risk / Reward</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-ink">
                    {rr !== null ? `1 : ${rr.toFixed(2)}` : '—'}
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Interactive Range Visual */}
          <div>
            <div className="flex items-baseline justify-between mb-2">
              <h3 className="text-sm font-semibold text-ink">
                {isHistory ? 'Exit price vs. buy band' : 'Price position vs. buy band'}
              </h3>
              <span className="text-xs font-mono tabular-nums text-muted">
                Buy {formatRange(rec.buy_low, rec.buy_high, rec.currency)}
              </span>
            </div>
            <PriceRangeMeter rec={rec} />
          </div>

          {/* Daily Price Chart */}
          <div className="rounded-lg border border-line bg-canvas p-4">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-ink">Price history</h3>
                <p className="text-xs text-muted">
                  {chart ? `${chart.ticker} · ${chart.source}` : 'Delayed daily closing prices'}
                </p>
              </div>
              <div className="flex items-center gap-1 p-0.5 rounded-md bg-surface border border-line">
                {RANGES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRange(item.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      range === item.id
                        ? 'bg-accent text-white'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="h-[220px] flex items-center justify-center text-xs text-muted">
                Loading price chart...
              </div>
            ) : chart && chart.points.length > 0 ? (
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chart.points} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={strokeAccent} stopOpacity={0.22} />
                        <stop offset="95%" stopColor={strokeAccent} stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11, fill: textMuted }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={34}
                    />
                    <YAxis
                      domain={yDomain}
                      tick={{ fontSize: 11, fill: textMuted }}
                      tickLine={false}
                      axisLine={false}
                      width={52}
                      tickFormatter={(v) => formatNumber(v, rec.currency)}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? '#161B22' : '#FFFFFF',
                        borderColor: gridColor,
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: isDark ? '#F0F2F5' : '#181A1F',
                      }}
                      formatter={(val: any) => [formatPrice(Number(val), rec.currency), 'Close']}
                      labelFormatter={(label) => formatDate(String(label))}
                    />
                    {rec.target !== null && (
                      <ReferenceLine y={rec.target} stroke={upColor} strokeDasharray="4 4" />
                    )}
                    {rec.stop_loss !== null && (
                      <ReferenceLine y={rec.stop_loss} stroke={downColor} strokeDasharray="4 4" />
                    )}
                    <Area
                      type="monotone"
                      dataKey="close"
                      stroke={strokeAccent}
                      strokeWidth={2}
                      fill="url(#priceFill)"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[180px] flex flex-col items-center justify-center text-center px-6 rounded border border-dashed border-line bg-surface">
                <p className="text-sm font-medium text-ink">Price chart unavailable in this session</p>
                <p className="mt-1 text-xs text-muted max-w-sm">
                  {chartError || 'Live Yahoo Finance daily candles load directly when deployed on Cloudflare.'}
                </p>
              </div>
            )}
          </div>

          {/* Thesis */}
          <div>
            <h3 className="text-sm font-semibold text-ink mb-2">Research thesis</h3>
            <p className="text-sm text-muted leading-relaxed">
              {rec.thesis || 'No written thesis has been added for this idea yet.'}
            </p>
          </div>

          {/* Complete Levels & Timeline Table */}
          <div>
            <h3 className="text-sm font-semibold text-ink mb-3">Levels &amp; timeline</h3>
            <dl className="divide-y divide-line border-t border-b border-line text-sm">
              {[
                { label: 'Buy range', value: formatRange(rec.buy_low, rec.buy_high, rec.currency), mono: true },
                { label: 'Entry price', value: formatPrice(rec.entry_price, rec.currency), mono: true },
                ...(!isHistory
                  ? [{ label: 'Peak high observed', value: formatPrice(rec.high_price, rec.currency), mono: true }]
                  : []),
                { label: 'Target price', value: formatPrice(rec.target, rec.currency), mono: true },
                { label: 'Stop loss', value: formatPrice(rec.stop_loss, rec.currency), mono: true },
                { label: 'Horizon', value: rec.horizon || '—', mono: false },
                { label: 'Idea date', value: formatDate(rec.rec_date), mono: true },
                { label: 'Horizon end', value: formatDate(rec.horizon_end), mono: true },
                { label: 'Target hit date', value: formatDate(rec.target_date), mono: true },
                { label: 'Result', value: result || 'Pending', mono: false },
                ...(rec.status === 'history'
                  ? [
                      { label: 'Exit price', value: formatPrice(rec.exit_price, rec.currency), mono: true },
                      { label: 'Closed on', value: formatDate(rec.closed_at), mono: true },
                      { label: 'Exit reason', value: rec.exit_reason || '—', mono: false },
                    ]
                  : []),
              ].map((row) => (
                <div key={row.label} className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-muted">{row.label}</dt>
                  <dd className={`text-ink font-medium text-right ${row.mono ? 'font-mono tabular-nums text-[13px]' : ''}`}>
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[11px] leading-relaxed text-muted">
              Educational research only — not SEBI, SEC, or BaFin registered investment advice. Contributors may hold,
              buy, or sell mentioned securities. Prices are delayed third-party reference quotes; verify with your broker.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
