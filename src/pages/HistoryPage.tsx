import { useEffect, useMemo, useState } from 'react';
import { Moon, Search, Sun } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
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
  getRealisedReturn,
  getRecResult,
} from '../lib/format';
import { StockDetailDrawer } from '../components/StockDetailDrawer';
import type { Recommendation } from '../types';

export function HistoryPage() {
  const { theme, toggleTheme } = useTheme();
  const [rows, setRows] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | 'Success' | 'Failure' | 'pending'>('all');
  const [reasonFilter, setReasonFilter] = useState('all');
  const [periodGranularity, setPeriodGranularity] = useState<'month' | 'quarter'>('month');
  const [selected, setSelected] = useState<Recommendation | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .history()
      .then((res) => {
        if (active) setRows(res.rows || []);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Unable to load history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => {
    const successes = rows.filter((r) => getRecResult(r) === 'Success').length;
    const failures = rows.filter((r) => getRecResult(r) === 'Failure').length;
    const pending = rows.length - successes - failures;
    const judged = successes + failures;
    const successRate = judged > 0 ? (successes / judged) * 100 : null;
    const returns = rows.map(getRealisedReturn).filter((v): v is number => v !== null);
    const avgReturn = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : null;
    return { total: rows.length, successes, failures, pending, successRate, avgReturn };
  }, [rows]);

  const reasons = useMemo(
    () => Array.from(new Set(rows.map((r) => r.exit_reason).filter((v): v is string => Boolean(v)))).sort(),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      const res = getRecResult(r);
      if (q && !`${r.symbol} ${r.name} ${r.sector}`.toLowerCase().includes(q)) return false;
      if (resultFilter === 'Success' && res !== 'Success') return false;
      if (resultFilter === 'Failure' && res !== 'Failure') return false;
      if (resultFilter === 'pending' && res !== null) return false;
      if (reasonFilter !== 'all' && r.exit_reason !== reasonFilter) return false;
      return true;
    });
  }, [rows, query, resultFilter, reasonFilter]);

  const isDark = theme === 'dark';
  const gridColor = isDark ? '#262C36' : '#E4E2DC';
  const textMuted = isDark ? '#9AA3B0' : '#5E6470';
  const upColor = isDark ? '#4ADE80' : '#15803D';
  const upSoftBar = isDark ? '#22C55E' : '#86EFAC';
  const downColor = isDark ? '#F87171' : '#B91C1C';
  const downSoftBar = isDark ? '#FB923C' : '#FCA5A5';
  const accentColor = isDark ? '#4D94E0' : '#144A86';
  const warnColor = isDark ? '#FBBF24' : '#D97706';
  const pendingColor = isDark ? '#64748B' : '#94A3B8';

  const tooltipStyle = {
    backgroundColor: isDark ? '#161B22' : '#FFFFFF',
    borderColor: gridColor,
    borderRadius: '6px',
    fontSize: '12px',
    color: isDark ? '#F0F2F5' : '#181A1F',
  };
  const tooltipTextStyle = { color: isDark ? '#F0F2F5' : '#181A1F' };

  const outcomeData = [
    { name: 'Success', value: stats.successes, color: upColor },
    { name: 'Failure', value: stats.failures, color: downColor },
    { name: 'Pending', value: stats.pending, color: pendingColor },
  ].filter((d) => d.value > 0);

  const periodData = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; success: number; failure: number; pending: number }
    >();
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    rows.forEach((r) => {
      const dateStr = (r.closed_at || r.outcome_date || r.updated_at || '').slice(0, 10);
      const match = /^(\d{4})-(\d{2})/.exec(dateStr);
      let key = 'undated';
      let label = 'Undated';
      if (match) {
        const year = Number(match[1]);
        const monthIdx = Number(match[2]) - 1;
        const shortYr = String(year).slice(-2);
        if (periodGranularity === 'quarter') {
          const q = Math.floor(monthIdx / 3) + 1;
          key = `${year}-Q${q}`;
          label = `Q${q} '${shortYr}`;
        } else {
          key = `${year}-${match[2]}`;
          label = `${monthNames[monthIdx] ?? match[2]} '${shortYr}`;
        }
      }
      const bucket = map.get(key) || { key, label, success: 0, failure: 0, pending: 0 };
      const res = getRecResult(r);
      if (res === 'Success') bucket.success += 1;
      else if (res === 'Failure') bucket.failure += 1;
      else bucket.pending += 1;
      map.set(key, bucket);
    });

    return Array.from(map.values())
      .sort((a, b) => {
        if (a.key === 'undated') return 1;
        if (b.key === 'undated') return -1;
        return a.key.localeCompare(b.key);
      })
      .map((b) => {
        const judged = b.success + b.failure;
        return {
          ...b,
          successRate: judged > 0 ? Math.round((b.success / judged) * 100) : null,
        };
      });
  }, [rows, periodGranularity]);

  const reasonData = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((r) => {
      const key = (r.exit_reason || '').trim() || 'Unspecified';
      map.set(key, (map.get(key) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, count]) => {
        const lower = name.toLowerCase();
        let color = accentColor;
        if (lower.includes('target')) color = upColor;
        else if (lower.includes('stop')) color = downColor;
        else if (lower.includes('horizon') || lower.includes('expir')) color = warnColor;
        else if (lower === 'unspecified') color = pendingColor;
        return { name, count, color };
      })
      .sort((a, b) => b.count - a.count);
  }, [rows, accentColor, upColor, downColor, warnColor, pendingColor]);

  const returnBuckets = useMemo(() => {
    const buckets = [
      { range: '< -10%', count: 0, color: downColor },
      { range: '-10% to 0%', count: 0, color: downSoftBar },
      { range: '0% to 10%', count: 0, color: upSoftBar },
      { range: '10% to 25%', count: 0, color: isDark ? '#34D399' : '#16A34A' },
      { range: '25%+', count: 0, color: isDark ? '#10B981' : '#166534' },
    ];
    let pricedCount = 0;
    rows.forEach((r) => {
      const ret = getRealisedReturn(r);
      if (ret === null) return;
      pricedCount += 1;
      if (ret < -10) buckets[0].count += 1;
      else if (ret < 0) buckets[1].count += 1;
      else if (ret < 10) buckets[2].count += 1;
      else if (ret < 25) buckets[3].count += 1;
      else buckets[4].count += 1;
    });
    return { buckets, pricedCount };
  }, [rows, downColor, downSoftBar, upSoftBar, isDark]);

  return (
    <div className="max-w-7xl mx-auto px-5 md:px-8 py-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-line">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-medium tracking-tight text-ink">
            History &amp; track record
          </h1>
          <p className="mt-2 text-sm text-muted max-w-2xl">
            Ideas closed after achieving target, hitting stop loss, or reaching their horizon date,
            with exit price, realised return, and Success/Failure classification.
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

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
        <div className="rounded-lg border border-line bg-surface p-5">
          <p className="text-xs text-muted">Archived calls</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
            {loading ? '—' : stats.total}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-5">
          <p className="text-xs text-muted">Success rate</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-up">
            {loading ? '—' : stats.successRate !== null ? `${stats.successRate.toFixed(0)}%` : '—'}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-5">
          <p className="text-xs text-muted">Avg. realised return</p>
          <p
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              stats.avgReturn === null ? 'text-muted' : stats.avgReturn >= 0 ? 'text-up' : 'text-down'
            }`}
          >
            {loading ? '—' : formatPct(stats.avgReturn)}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-5">
          <p className="text-xs text-muted">Success / Failure</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
            {loading ? '—' : `${stats.successes} / ${stats.failures}`}
          </p>
        </div>
      </div>

      {/* Analytics when archived rows exist */}
      {!loading && rows.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-6">
          {/* 1. Result breakdown */}
          <div className="rounded-lg border border-line bg-surface p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-ink">Result breakdown</h2>
            <p className="text-xs text-muted mt-0.5">Success vs. failure verdicts</p>
            <div className="flex-1 flex flex-col sm:flex-row items-center gap-6 mt-4 min-h-[190px]">
              <div className="w-[152px] h-[152px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={outcomeData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={44}
                      outerRadius={70}
                      paddingAngle={2}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {outcomeData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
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
                {outcomeData.map((d) => (
                  <div
                    key={d.name}
                    className="flex items-center justify-between rounded-md border border-line bg-surface-alt/40 px-3.5 py-2.5"
                  >
                    <span className="inline-flex items-center gap-2 text-ink">
                      <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: d.color }} />
                      {d.name}
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-ink">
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

          {/* 2. Closures & success rate over time */}
          <div className="rounded-lg border border-line bg-surface p-5 flex flex-col">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-ink">Closures &amp; success rate over time</h2>
                <p className="text-xs text-muted mt-0.5">Outcome counts with rolling success rate line</p>
              </div>
              <div className="inline-flex items-center p-0.5 rounded-md bg-surface-alt border border-line shrink-0">
                {(['month', 'quarter'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPeriodGranularity(mode)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      periodGranularity === mode
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {mode === 'month' ? 'Monthly' : 'Quarterly'}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-[190px] w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={periodData} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: textMuted }} tickLine={false} axisLine={false} />
                  <YAxis
                    yAxisId="count"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: textMuted }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    yAxisId="rate"
                    orientation="right"
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: textMuted }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    itemStyle={tooltipTextStyle}
                    labelStyle={tooltipTextStyle}
                    formatter={(val: any, name: any) =>
                      name === 'Success rate'
                        ? [val === null || val === undefined ? '—' : `${val}%`, name]
                        : [val, name]
                    }
                  />
                  <Bar yAxisId="count" dataKey="success" name="Success" stackId="a" fill={upColor} maxBarSize={32} isAnimationActive={false} />
                  <Bar yAxisId="count" dataKey="failure" name="Failure" stackId="a" fill={downColor} maxBarSize={32} isAnimationActive={false} />
                  <Bar yAxisId="count" dataKey="pending" name="Pending" stackId="a" fill={pendingColor} radius={[3, 3, 0, 0]} maxBarSize={32} isAnimationActive={false} />
                  <Line
                    yAxisId="rate"
                    type="monotone"
                    dataKey="successRate"
                    name="Success rate"
                    stroke={accentColor}
                    strokeWidth={2}
                    dot={{ r: 3, fill: accentColor }}
                    connectNulls
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 3. Exit reason breakdown */}
          <div className="rounded-lg border border-line bg-surface p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-ink">Exit reason breakdown</h2>
            <p className="text-xs text-muted mt-0.5">Why archived ideas were closed</p>
            <div className="h-[190px] w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={reasonData}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: textMuted }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={118}
                    tick={{ fontSize: 11, fill: textMuted }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    itemStyle={tooltipTextStyle}
                    labelStyle={tooltipTextStyle}
                    formatter={(val: any) => [
                      `${val} (${Math.round((Number(val) / rows.length) * 100)}%)`,
                      'Ideas',
                    ]}
                  />
                  <Bar dataKey="count" radius={[0, 3, 3, 0]} maxBarSize={24} isAnimationActive={false}>
                    {reasonData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 4. Return distribution histogram */}
          <div className="rounded-lg border border-line bg-surface p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-ink">Return distribution</h2>
            <p className="text-xs text-muted mt-0.5">Closed ideas bucketed by realised return range</p>
            {returnBuckets.pricedCount === 0 ? (
              <div className="flex-1 min-h-[190px] flex items-center justify-center text-xs text-muted">
                No realised return data yet.
              </div>
            ) : (
              <div className="h-[190px] w-full mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={returnBuckets.buckets} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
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
                        `${val} (${Math.round((Number(val) / returnBuckets.pricedCount) * 100)}%)`,
                        'Closed ideas',
                      ]}
                    />
                    <Bar dataKey="count" radius={[3, 3, 0, 0]} maxBarSize={42} isAnimationActive={false}>
                      {returnBuckets.buckets.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      {!loading && rows.length > 0 && (
        <div className="mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search archived stocks..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-line bg-surface text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30"
              />
            </div>

            {reasons.length > 0 && (
              <select
                value={reasonFilter}
                onChange={(e) => setReasonFilter(e.target.value)}
                aria-label="Filter by exit reason"
                className="px-3 py-2 text-sm rounded-md border border-line bg-surface text-ink focus:outline-none focus:ring-2 focus:ring-accent/30"
              >
                <option value="all">All exit reasons</option>
                {reasons.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="inline-flex items-center p-1 rounded-md bg-surface-alt border border-line self-start sm:self-auto">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'Success', label: 'Success' },
                { id: 'Failure', label: 'Failure' },
                { id: 'pending', label: 'Pending' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setResultFilter(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  resultFilter === tab.id ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Row Highlight Legend */}
      {!loading && rows.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted">
          <span className="font-medium text-ink">Row highlight:</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-green-200 border border-green-500/40 dark:bg-emerald-700/75 dark:border-emerald-400/50" />
            Target achieved (Success)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-red-100 border border-red-400/50 dark:bg-red-900/65 dark:border-red-400/50" />
            Not achieved (Failure)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-amber-100 border border-amber-400/50 dark:bg-amber-900/65 dark:border-amber-400/50" />
            Pending
          </span>
        </div>
      )}

      {/* Table or Empty State */}
      <div className="mt-3 rounded-lg border border-line bg-surface overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-12 rounded bg-surface-alt animate-pulse" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <h2 className="font-display text-2xl text-ink">No archived ideas yet</h2>
            <p className="mt-2 text-sm text-muted max-w-md mx-auto leading-relaxed">
              Once an active stock achieves its target, hits its stop loss, reaches its horizon date,
              or is archived by an admin, it appears here with realised return and Success/Failure analytics.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-muted">
            No archived ideas match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-line bg-surface-alt/60 text-xs font-semibold text-muted">
                  <th className="py-3 px-4 text-left whitespace-nowrap">Stock</th>
                  <th className="py-3 px-3 text-left whitespace-nowrap">Sector</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Buy range</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Entry</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Exit</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Return</th>
                  <th className="py-3 px-3 text-left whitespace-nowrap">Result</th>
                  <th className="py-3 px-3 text-left whitespace-nowrap">Closed on</th>
                  <th className="py-3 px-4 text-left whitespace-nowrap">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((rec) => {
                  const ret = getRealisedReturn(rec);
                  const res = getRecResult(rec);
                  const rowTone =
                    res === 'Success'
                      ? 'bg-green-200/80 hover:bg-green-200 dark:bg-emerald-800/50 dark:hover:bg-emerald-800/65 border-l-[3px] border-l-green-600 dark:border-l-emerald-400'
                      : res === 'Failure'
                      ? 'bg-red-100/85 hover:bg-red-100 dark:bg-red-950/45 dark:hover:bg-red-900/55 border-l-[3px] border-l-red-500 dark:border-l-red-400'
                      : 'bg-amber-100/80 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 border-l-[3px] border-l-amber-500 dark:border-l-amber-400';
                  return (
                    <tr
                      key={rec.id}
                      onClick={() => setSelected(rec)}
                      className={`transition-colors cursor-pointer ${rowTone}`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-mono font-semibold text-ink">{rec.symbol}</div>
                        <div className="text-xs text-muted truncate max-w-[180px]">{rec.name || '—'}</div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-muted whitespace-nowrap">{rec.sector || '—'}</td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {formatRange(rec.buy_low, rec.buy_high, rec.currency)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {formatNumber(rec.entry_price, rec.currency)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {formatNumber(rec.exit_price, rec.currency)}
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                          ret === null ? 'text-muted' : ret >= 0 ? 'text-up' : 'text-down'
                        }`}
                      >
                        {formatPct(ret)}
                      </td>
                      <td className="py-3.5 px-3 text-xs whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded font-semibold ${
                            res === 'Success'
                              ? 'bg-green-700 text-white dark:bg-emerald-500/25 dark:text-emerald-200'
                              : res === 'Failure'
                              ? 'bg-red-200/85 text-red-900 dark:bg-red-900/60 dark:text-red-200'
                              : 'bg-amber-200/85 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                          }`}
                        >
                          {res || 'Pending'}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs tabular-nums text-muted whitespace-nowrap">
                        {formatDate(rec.closed_at)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted whitespace-nowrap">{rec.exit_reason || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <StockDetailDrawer rec={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
