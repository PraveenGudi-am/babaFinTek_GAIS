import { useEffect, useMemo, useState } from 'react';
import { Moon, Search, Sun } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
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
  formatRange,
  getRangeLabel,
  getRangeStatus,
  pctFrom,
} from '../lib/format';
import { PriceRangeMeter } from '../components/PriceRangeMeter';
import { StockDetailDrawer } from '../components/StockDetailDrawer';
import type { RangeStatus, Recommendation } from '../types';

const SECTOR_COLORS_LIGHT = ['#144A86', '#2B7A78', '#B45309', '#4A6FA5', '#6B7280', '#7C3AED'];
const SECTOR_COLORS_DARK = ['#4D94E0', '#38B2AC', '#FBBF24', '#7DA2D1', '#9AA3B0', '#A78BFA'];

type SortKey = 'updated' | 'upside' | 'day_change' | 'horizon' | 'symbol';

export function RecommendationsPage() {
  const { theme, toggleTheme } = useTheme();
  const [rows, setRows] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [query, setQuery] = useState('');
  const [sectorFilter, setSectorFilter] = useState('all');
  const [riskFilter, setRiskFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | RangeStatus>('all');
  const [sortBy, setSortBy] = useState<SortKey>('updated');
  const [selected, setSelected] = useState<Recommendation | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .recommendations()
      .then((res) => {
        if (active) setRows(res.rows || []);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Unable to load recommendations.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const sectors = useMemo(
    () => Array.from(new Set(rows.map((r) => r.sector).filter(Boolean))).sort(),
    [rows]
  );

  const risks = useMemo(
    () => Array.from(new Set(rows.map((r) => r.risk).filter(Boolean))).sort(),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (q) {
          const hay = `${r.symbol} ${r.name} ${r.sector} ${r.thesis}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (sectorFilter !== 'all' && r.sector !== sectorFilter) return false;
        if (riskFilter !== 'all' && r.risk !== riskFilter) return false;
        if (statusFilter !== 'all' && getRangeStatus(r) !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'symbol') return a.symbol.localeCompare(b.symbol);
        if (sortBy === 'upside') return (pctFrom(b.target, b.ltp) ?? -999) - (pctFrom(a.target, a.ltp) ?? -999);
        if (sortBy === 'day_change') return (b.day_change_pct ?? -999) - (a.day_change_pct ?? -999);
        if (sortBy === 'horizon') return (a.horizon_end || '9999').localeCompare(b.horizon_end || '9999');
        return (b.updated_at || '').localeCompare(a.updated_at || '');
      });
  }, [rows, query, sectorFilter, riskFilter, statusFilter, sortBy]);

  // Dynamic KPIs computed solely from active rows.
  const kpis = useMemo(() => {
    const inRange = rows.filter((r) => getRangeStatus(r) === 'in-range').length;
    const upsides = rows.map((r) => pctFrom(r.target, r.ltp)).filter((v): v is number => v !== null);
    const avgUpside = upsides.length ? upsides.reduce((a, b) => a + b, 0) / upsides.length : null;
    const horizons = rows.map((r) => r.horizon_end).filter((d): d is string => Boolean(d)).sort();
    return {
      total: rows.length,
      inRange,
      avgUpside,
      nextHorizon: horizons[0] || null,
    };
  }, [rows]);

  // Sector breakdown chart data.
  const sectorData = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((r) => {
      const key = r.sector || 'Other';
      map.set(key, (map.get(key) || 0) + 1);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [rows]);

  // Upside vs downside comparison chart data.
  const riskRewardData = useMemo(
    () =>
      rows.map((r) => ({
        symbol: r.symbol,
        upside: Number((pctFrom(r.target, r.ltp) ?? 0).toFixed(1)),
        downside: Number(Math.abs(pctFrom(r.stop_loss, r.ltp) ?? 0).toFixed(1)),
      })),
    [rows]
  );

  const isDark = theme === 'dark';
  const sectorPalette = isDark ? SECTOR_COLORS_DARK : SECTOR_COLORS_LIGHT;
  const gridColor = isDark ? '#262C36' : '#E4E2DC';
  const textMuted = isDark ? '#9AA3B0' : '#5E6470';
  const upColor = isDark ? '#4ADE80' : '#15803D';
  const downColor = isDark ? '#F87171' : '#B91C1C';

  return (
    <div className="max-w-7xl mx-auto px-5 md:px-8 py-10">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-line">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-medium tracking-tight text-ink">
            Active recommendations
          </h1>
          <p className="mt-2 text-sm text-muted max-w-2xl">
            Click any stock row to open the full thesis, price-range breakdown, and daily chart.
            Ideas stay active until the target is achieved, stop loss is hit, or horizon date is reached.
          </p>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex items-center gap-2 self-start sm:self-auto px-3 py-1.5 text-xs font-medium rounded-md border border-line bg-surface hover:bg-surface-alt text-ink transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{isDark ? 'Light' : 'Dark'}</span>
        </button>
      </div>

      {error && (
        <div className="mt-6 rounded-md border border-down/30 bg-down-soft px-4 py-3 text-sm text-ink">
          {error}
        </div>
      )}

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
        <div className="rounded-lg border border-line bg-surface p-5">
          <p className="text-xs text-muted">Active ideas</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
            {loading ? '—' : kpis.total}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-5">
          <p className="text-xs text-muted">In buy range</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-up">
            {loading ? '—' : kpis.inRange}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-5">
          <p className="text-xs text-muted">Avg. target upside</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-accent">
            {loading ? '—' : formatPct(kpis.avgUpside)}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-5">
          <p className="text-xs text-muted">Next horizon expiry</p>
          <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-ink leading-8">
            {loading ? '—' : formatDate(kpis.nextHorizon)}
          </p>
        </div>
      </div>

      {/* Analytics Row */}
      {!loading && rows.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mt-6">
          <div className="lg:col-span-5 rounded-lg border border-line bg-surface p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-ink">Sector allocation</h2>
            <p className="text-xs text-muted mt-0.5">Distribution of active ideas by industry</p>

            <div className="flex-1 flex flex-col sm:flex-row items-center gap-4 mt-4 min-h-[190px]">
              <div className="w-[160px] h-[160px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={sectorData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={46}
                      outerRadius={72}
                      paddingAngle={2}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {sectorData.map((_, i) => (
                        <Cell key={i} fill={sectorPalette[i % sectorPalette.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? '#161B22' : '#FFFFFF',
                        borderColor: gridColor,
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: isDark ? '#F0F2F5' : '#181A1F',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 w-full space-y-2">
                {sectorData.map((s, i) => (
                  <div key={s.name} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 text-ink truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: sectorPalette[i % sectorPalette.length] }}
                      />
                      <span className="truncate">{s.name}</span>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-muted ml-2">
                      {s.value} ({Math.round((s.value / rows.length) * 100)}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-lg border border-line bg-surface p-5 flex flex-col">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink">Upside vs. stop-loss risk</h2>
                <p className="text-xs text-muted mt-0.5">
                  Percentage distance from current LTP to target and stop loss
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-up" />
                  Upside %
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-down" />
                  Downside %
                </span>
              </div>
            </div>

            <div className="h-[190px] w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={riskRewardData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="symbol"
                    tick={{ fontSize: 11, fill: textMuted }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: textMuted }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#161B22' : '#FFFFFF',
                      borderColor: gridColor,
                      borderRadius: '6px',
                      fontSize: '12px',
                      color: isDark ? '#F0F2F5' : '#181A1F',
                    }}
                    formatter={(val: any, name: any) => [
                      `${val}%`,
                      name === 'upside' ? 'Target upside' : 'Stop-loss risk',
                    ]}
                  />
                  <Bar dataKey="upside" fill={upColor} radius={[3, 3, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                  <Bar dataKey="downside" fill={downColor} radius={[3, 3, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="mt-8 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[210px] max-w-xs">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search symbol or company..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-line bg-surface text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
            />
          </div>

          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            aria-label="Filter by sector"
            className="px-3 py-2 text-sm rounded-md border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-accent/30"
          >
            <option value="all">All sectors</option>
            {sectors.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {risks.length > 0 && (
            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
              aria-label="Filter by risk"
              className="px-3 py-2 text-sm rounded-md border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-accent/30"
            >
              <option value="all">All risk levels</option>
              {risks.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Sort recommendations"
            className="px-3 py-2 text-sm rounded-md border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-accent/30"
          >
            <option value="updated">Sort: Recently updated</option>
            <option value="upside">Sort: Highest upside</option>
            <option value="day_change">Sort: Highest 1D change</option>
            <option value="horizon">Sort: Nearest horizon</option>
            <option value="symbol">Sort: Symbol A–Z</option>
          </select>
        </div>

        {/* Segmented interactive status filter */}
        <div className="inline-flex items-center p-1 rounded-md bg-surface-alt border border-line self-start lg:self-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'in-range', label: 'In range' },
              { id: 'below-range', label: 'Below' },
              { id: 'above-range', label: 'Above' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* LTP Color Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
        <span className="font-medium text-ink">LTP indicator:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-up" />
          In buy range
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-warn" />
          Below buy range
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-accent" />
          Above buy range
        </span>
      </div>

      {/* Recommendations Table */}
      <div className="mt-3 rounded-lg border border-line bg-surface overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded bg-surface-alt animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-xl text-ink">
              {rows.length === 0 ? 'No active recommendations yet' : 'No matching recommendations'}
            </p>
            <p className="mt-1.5 text-sm text-muted">
              {rows.length === 0
                ? 'Check back shortly as new buy-range ideas are published.'
                : 'Try adjusting your search text or clearing filters.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-line bg-surface-alt/60 text-xs font-semibold text-muted">
                  <th className="py-3 px-4 text-left whitespace-nowrap">Stock</th>
                  <th className="py-3 px-3 text-left whitespace-nowrap">Sector</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Buy range</th>
                  <th className="py-3 px-3 text-left whitespace-nowrap">Range meter</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">LTP</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">1D %</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Target</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Upside</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Stop loss</th>
                  <th className="py-3 px-3 text-left whitespace-nowrap">Horizon end</th>
                  <th className="py-3 px-4 text-left whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((rec) => {
                  const upside = pctFrom(rec.target, rec.ltp);
                  const status = getRangeStatus(rec);
                  return (
                    <tr
                      key={rec.id}
                      onClick={() => setSelected(rec)}
                      className={`hover:bg-canvas transition-colors cursor-pointer border-l-2 ${
                        status === 'in-range'
                          ? 'border-l-up'
                          : status === 'above-range'
                          ? 'border-l-accent'
                          : status === 'below-range'
                          ? 'border-l-warn'
                          : 'border-l-transparent'
                      }`}
                    >
                      <td className="py-3.5 px-4 align-middle min-w-[175px]">
                        <div className="font-mono text-sm font-semibold text-ink">{rec.symbol}</div>
                        <div className="text-xs text-muted truncate max-w-[190px]">{rec.name || '—'}</div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-muted whitespace-nowrap">
                        {rec.sector || '—'}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-ink whitespace-nowrap">
                        {formatRange(rec.buy_low, rec.buy_high, rec.currency)}
                      </td>
                      <td className="py-3.5 px-3 min-w-[160px]">
                        <PriceRangeMeter rec={rec} compact />
                      </td>
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded font-mono text-xs font-semibold tabular-nums ${
                            status === 'in-range'
                              ? 'bg-up-soft text-up'
                              : status === 'above-range'
                              ? 'bg-accent-soft text-accent'
                              : status === 'below-range'
                              ? 'bg-warn-soft text-warn'
                              : 'text-muted'
                          }`}
                        >
                          {formatNumber(rec.ltp, rec.currency)}
                        </span>
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                          rec.day_change_pct === null || rec.day_change_pct === undefined || rec.day_change_pct === 0
                            ? 'text-muted'
                            : rec.day_change_pct > 0
                            ? 'text-up'
                            : 'text-down'
                        }`}
                      >
                        {formatPct(rec.day_change_pct, 2)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-ink whitespace-nowrap">
                        {formatNumber(rec.target, rec.currency)}
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                          upside === null ? 'text-muted' : upside >= 0 ? 'text-up' : 'text-down'
                        }`}
                      >
                        {formatPct(upside)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-muted whitespace-nowrap">
                        {formatNumber(rec.stop_loss, rec.currency)}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs tabular-nums text-muted whitespace-nowrap">
                        {formatDate(rec.horizon_end)}
                      </td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        <span
                          className={
                            status === 'in-range'
                              ? 'text-up font-medium'
                              : status === 'above-range'
                              ? 'text-accent font-medium'
                              : status === 'below-range'
                              ? 'text-warn font-medium'
                              : 'text-muted'
                          }
                        >
                          {getRangeLabel(status)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reminder note */}
      <div className="mt-6 rounded-lg border border-warn/30 bg-warn-soft/65 dark:bg-warn-soft px-5 py-3.5 text-xs text-ink leading-relaxed">
        <span className="font-semibold">Reminder:</span> These are educational research ideas, not
        personal investment advice. BabaFintek Research is not SEBI-registered. Position sizing and
        your own risk tolerance matter more than any single call.
      </div>

      <StockDetailDrawer rec={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
