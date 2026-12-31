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
        if (active) setError(err?.message || 'Unable to load ideas.');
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
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [rows]);

  const isDark = theme === 'dark';
  const sectorPalette = isDark ? SECTOR_COLORS_DARK : SECTOR_COLORS_LIGHT;
  const gridColor = isDark ? '#262C36' : '#E4E2DC';
  const textMuted = isDark ? '#9AA3B0' : '#5E6470';
  const accentColor = isDark ? '#4D94E0' : '#144A86';

  const tooltipStyle = {
    backgroundColor: isDark ? '#161B22' : '#FFFFFF',
    borderColor: gridColor,
    borderRadius: '6px',
    fontSize: '12px',
    color: isDark ? '#F0F2F5' : '#181A1F',
  };
  const tooltipTextStyle = { color: isDark ? '#F0F2F5' : '#181A1F' };

  // Buy-range status chart matching table row highlight colors.
  const rangeStatusData = useMemo(() => {
    let inRange = 0;
    let below = 0;
    let above = 0;
    let unknown = 0;
    rows.forEach((r) => {
      const st = getRangeStatus(r);
      if (st === 'in-range') inRange += 1;
      else if (st === 'below-range') below += 1;
      else if (st === 'above-range') above += 1;
      else unknown += 1;
    });
    return [
      { name: 'In buy range', value: inRange, color: isDark ? '#22C55E' : '#16A34A' },
      { name: 'Below buy range', value: below, color: isDark ? '#FB923C' : '#F97316' },
      { name: 'Above buy range', value: above, color: isDark ? '#059669' : '#86EFAC' },
      { name: 'Price pending', value: unknown, color: isDark ? '#64748B' : '#94A3B8' },
    ].filter((d) => d.value > 0);
  }, [rows, isDark]);

  // Target upside distribution histogram.
  const upsideBuckets = useMemo(() => {
    const buckets = [
      { range: '< 0%', count: 0, color: isDark ? '#F87171' : '#DC2626' },
      { range: '0%–10%', count: 0, color: isDark ? '#FBBF24' : '#D97706' },
      { range: '10%–20%', count: 0, color: isDark ? '#34D399' : '#86EFAC' },
      { range: '20%–35%', count: 0, color: isDark ? '#22C55E' : '#16A34A' },
      { range: '35%+', count: 0, color: isDark ? '#10B981' : '#166534' },
    ];
    let pricedCount = 0;
    rows.forEach((r) => {
      const up = pctFrom(r.target, r.ltp);
      if (up === null) return;
      pricedCount += 1;
      if (up < 0) buckets[0].count += 1;
      else if (up < 10) buckets[1].count += 1;
      else if (up < 20) buckets[2].count += 1;
      else if (up < 35) buckets[3].count += 1;
      else buckets[4].count += 1;
    });
    return { buckets, pricedCount };
  }, [rows, isDark]);

  // Upcoming horizon expiries grouped by month.
  const horizonBuckets = useMemo(() => {
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const map = new Map<string, { key: string; label: string; count: number }>();
    rows.forEach((r) => {
      const dateStr = (r.horizon_end || '').slice(0, 10);
      const match = /^(\d{4})-(\d{2})/.exec(dateStr);
      let key = 'undated';
      let label = 'No date';
      if (match) {
        const year = Number(match[1]);
        const monthIdx = Number(match[2]) - 1;
        key = `${year}-${match[2]}`;
        label = `${monthNames[monthIdx] ?? match[2]} '${String(year).slice(-2)}`;
      }
      const bucket = map.get(key) || { key, label, count: 0 };
      bucket.count += 1;
      map.set(key, bucket);
    });
    return Array.from(map.values()).sort((a, b) => {
      if (a.key === 'undated') return 1;
      if (b.key === 'undated') return -1;
      return a.key.localeCompare(b.key);
    });
  }, [rows]);

  return (
    <div className="max-w-7xl mx-auto px-5 md:px-8 py-10">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-line">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-medium tracking-tight text-ink">
            Active ideas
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

      {/* Analytics Grid */}
      {!loading && rows.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-6">
          {/* 1. Buy-range status */}
          <div className="rounded-lg border border-line bg-surface p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-ink">Buy-range status</h2>
            <p className="text-xs text-muted mt-0.5">Active ideas relative to their buy range</p>
            <div className="flex-1 flex flex-col sm:flex-row items-center gap-6 mt-4 min-h-[190px]">
              <div className="w-[152px] h-[152px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={rangeStatusData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={44}
                      outerRadius={70}
                      paddingAngle={2}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {rangeStatusData.map((d, i) => (
                        <Cell key={i} fill={d.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      itemStyle={tooltipTextStyle}
                      labelStyle={tooltipTextStyle}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2.5 text-sm flex-1 w-full">
                {rangeStatusData.map((d) => (
                  <div
                    key={d.name}
                    className="flex items-center justify-between rounded-md border border-line bg-surface-alt/40 px-3.5 py-2"
                  >
                    <span className="inline-flex items-center gap-2 text-ink truncate">
                      <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: d.color }} />
                      <span className="truncate">{d.name}</span>
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-ink ml-2">
                      {d.value}{' '}
                      <span className="font-normal text-muted">
                        ({Math.round((d.value / rows.length) * 100)}%)
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 2. Sector allocation */}
          <div className="rounded-lg border border-line bg-surface p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-ink">Sector allocation</h2>
            <p className="text-xs text-muted mt-0.5">Distribution of active ideas by industry</p>
            <div className="flex-1 flex flex-col sm:flex-row items-center gap-6 mt-4 min-h-[190px]">
              <div className="w-[152px] h-[152px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={sectorData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={44}
                      outerRadius={70}
                      paddingAngle={2}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {sectorData.map((_, i) => (
                        <Cell key={i} fill={sectorPalette[i % sectorPalette.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      itemStyle={tooltipTextStyle}
                      labelStyle={tooltipTextStyle}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 w-full space-y-2 max-h-[180px] overflow-y-auto pr-1">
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

          {/* 3. Target upside distribution */}
          <div className="rounded-lg border border-line bg-surface p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-ink">Target upside distribution</h2>
            <p className="text-xs text-muted mt-0.5">Active ideas bucketed by remaining upside from LTP</p>
            {upsideBuckets.pricedCount === 0 ? (
              <div className="flex-1 min-h-[190px] flex items-center justify-center text-xs text-muted">
                No target upside data available yet.
              </div>
            ) : (
              <div className="h-[190px] w-full mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={upsideBuckets.buckets} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis
                      dataKey="range"
                      tick={{ fontSize: 11, fill: textMuted }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: textMuted }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      itemStyle={tooltipTextStyle}
                      labelStyle={tooltipTextStyle}
                      formatter={(val: any) => [
                        `${val} (${Math.round((Number(val) / upsideBuckets.pricedCount) * 100)}%)`,
                        'Active ideas',
                      ]}
                    />
                    <Bar dataKey="count" radius={[3, 3, 0, 0]} maxBarSize={42} isAnimationActive={false}>
                      {upsideBuckets.buckets.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* 4. Upcoming horizon expiries */}
          <div className="rounded-lg border border-line bg-surface p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-ink">Upcoming horizon expiries</h2>
            <p className="text-xs text-muted mt-0.5">Number of active ideas maturing by month</p>
            <div className="h-[190px] w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={horizonBuckets} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: textMuted }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: textMuted }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    itemStyle={tooltipTextStyle}
                    labelStyle={tooltipTextStyle}
                    formatter={(val: any) => [val, 'Expiring ideas']}
                  />
                  <Bar
                    dataKey="count"
                    fill={accentColor}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={36}
                    isAnimationActive={false}
                  />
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
            aria-label="Sort ideas"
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

      {/* Row Highlight Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
        <span className="font-medium text-ink">Row highlight:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-green-200 border border-green-500/40 dark:bg-emerald-700/75 dark:border-emerald-400/50" />
          In buy range
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-orange-100 border border-orange-400/50 dark:bg-orange-900/65 dark:border-orange-400/50" />
          Below buy range
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-green-50 border border-green-300/70 dark:bg-emerald-950/70 dark:border-emerald-600/60" />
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
              {rows.length === 0 ? 'No active ideas yet' : 'No matching ideas'}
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
                      className={`transition-colors cursor-pointer border-l-[3px] ${
                        status === 'in-range'
                          ? 'bg-green-200/80 hover:bg-green-200 dark:bg-emerald-800/50 dark:hover:bg-emerald-800/65 border-l-green-600 dark:border-l-emerald-400'
                          : status === 'below-range'
                          ? 'bg-orange-100/85 hover:bg-orange-100 dark:bg-orange-950/45 dark:hover:bg-orange-900/55 border-l-orange-500 dark:border-l-orange-400'
                          : status === 'above-range'
                          ? 'bg-green-50/95 hover:bg-green-100/75 dark:bg-emerald-950/35 dark:hover:bg-emerald-900/40 border-l-green-300 dark:border-l-emerald-600'
                          : 'hover:bg-canvas border-l-transparent'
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
                              ? 'bg-green-700 text-white dark:bg-emerald-500/25 dark:text-emerald-200'
                              : status === 'above-range'
                              ? 'bg-green-100 text-green-800 dark:bg-emerald-900/55 dark:text-emerald-300'
                              : status === 'below-range'
                              ? 'bg-orange-200/80 text-orange-900 dark:bg-orange-900/60 dark:text-orange-200'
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
                              ? 'text-green-900 dark:text-emerald-200 font-semibold'
                              : status === 'above-range'
                              ? 'text-green-700 dark:text-emerald-300 font-medium'
                              : status === 'below-range'
                              ? 'text-orange-900 dark:text-orange-200 font-medium'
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
