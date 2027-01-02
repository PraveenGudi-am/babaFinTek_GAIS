import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Shield, TrendingUp, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { AdminUsersPanel } from '../components/AdminUsersPanel';
import {
  addMonthsToIso,
  formatDate,
  formatNumber,
  formatPct,
  formatRange,
  getRangeStatus,
  getRecResult,
  isDue,
  parseMonthsFromHorizon,
  pctFrom,
  todayIso,
} from '../lib/format';
import type { Recommendation, RecommendationInput } from '../types';

function emptyForm(): RecommendationInput {
  return {
    symbol: '',
    name: '',
    sector: '',
    exchange: 'NSE',
    buy_low: '',
    buy_high: '',
    target: '',
    stop_loss: '',
    ltp: '',
    entry_price: '',
    high_price: '',
    horizon: '6 months',
    horizon_end: addMonthsToIso(todayIso(), 6) || '',
    risk: 'Moderate',
    thesis: '',
    rec_date: todayIso(),
    target_date: '',
    outcome: '',
    result: '',
    exit_price: '',
    exit_reason: '',
    closed_at: '',
  };
}

function recToForm(rec: Recommendation): RecommendationInput {
  return {
    id: rec.id,
    symbol: rec.symbol,
    name: rec.name || '',
    sector: rec.sector || '',
    exchange: rec.exchange || 'NSE',
    buy_low: rec.buy_low !== null ? String(rec.buy_low) : '',
    buy_high: rec.buy_high !== null ? String(rec.buy_high) : '',
    target: rec.target !== null ? String(rec.target) : '',
    stop_loss: rec.stop_loss !== null ? String(rec.stop_loss) : '',
    ltp: rec.ltp !== null ? String(rec.ltp) : '',
    entry_price: rec.entry_price !== null ? String(rec.entry_price) : '',
    high_price: rec.high_price !== null ? String(rec.high_price) : '',
    horizon: rec.horizon || '',
    horizon_end: rec.horizon_end || '',
    risk: rec.risk || '',
    thesis: rec.thesis || '',
    rec_date: rec.rec_date || todayIso(),
    target_date: rec.target_date ? String(rec.target_date).slice(0, 10) : '',
    outcome: rec.outcome || '',
    result: getRecResult(rec) || '',
    exit_price: rec.exit_price !== null && rec.exit_price !== undefined ? String(rec.exit_price) : '',
    exit_reason: rec.exit_reason || '',
    closed_at: rec.closed_at ? String(rec.closed_at).slice(0, 10) : '',
  };
}

export function AdminPage() {
  const toast = useToast();
  const [adminTab, setAdminTab] = useState<'ideas' | 'users'>('ideas');
  const [active, setActive] = useState<Recommendation[]>([]);
  const [history, setHistory] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [ltpDrafts, setLtpDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<RecommendationInput>(emptyForm);
  const [editingStatus, setEditingStatus] = useState<'active' | 'history' | null>(null);
  const [hadTargetDate, setHadTargetDate] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [lookingUpLtp, setLookingUpLtp] = useState(false);

  // Delete confirmation modal
  const [confirmDelete, setConfirmDelete] = useState<Recommendation | null>(null);

  const [loadError, setLoadError] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [a, h] = await Promise.all([api.recommendations(), api.history()]);
      setActive(a.rows || []);
      setHistory(h.rows || []);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return;
      }
      setLoadError(err instanceof ApiError ? err.message : 'Failed to load ideas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRefreshAll = async () => {
    setRefreshing(true);
    try {
      const res = await api.refreshAll();
      toast.push(res.message, res.summary.failed > 0 && res.summary.updated === 0 ? 'info' : 'ok');
      await loadAll();
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : 'Refresh failed.', 'err');
    } finally {
      setRefreshing(false);
    }
  };

  const handleInlineLtp = async (rec: Recommendation) => {
    const val = (ltpDrafts[rec.id] || '').trim();
    if (!val) return;
    setBusyId(rec.id);
    try {
      const res = await api.adminAction(rec.id, { act: 'ltp', ltp: val });
      toast.push(res.message, 'ok');
      setLtpDrafts((prev) => ({ ...prev, [rec.id]: '' }));
      await loadAll();
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : 'Could not update LTP.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickAction = async (rec: Recommendation, act: string, value?: string) => {
    setBusyId(rec.id);
    try {
      const res = await api.adminAction(rec.id, { act, value });
      toast.push(res.message, 'ok');
      await loadAll();
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : 'Action failed.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setConfirmDelete(null);
    await handleQuickAction(target, 'delete');
  };

  const openNewForm = () => {
    setForm(emptyForm());
    setEditingStatus(null);
    setHadTargetDate(false);
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (rec: Recommendation) => {
    setForm(recToForm(rec));
    setEditingStatus(rec.status);
    setHadTargetDate(Boolean(rec.target_date));
    setFormError('');
    setFormOpen(true);
  };

  const handleSymbolBlur = async () => {
    const sym = form.symbol.trim().toUpperCase();
    if (!sym || form.ltp.trim()) return;
    setLookingUpLtp(true);
    try {
      const quote = await api.ltp(sym, form.exchange || 'NSE');
      setForm((prev) => ({ ...prev, ltp: String(quote.price) }));
      toast.push(`Fetched delayed price for ${sym}: ${quote.price}`, 'info');
    } catch {
      // Quietly allow manual entry.
    } finally {
      setLookingUpLtp(false);
    }
  };

  const handleHorizonChange = (value: string) => {
    const months = parseMonthsFromHorizon(value);
    setForm((prev) => ({
      ...prev,
      horizon: value,
      horizon_end: months && prev.rec_date ? addMonthsToIso(prev.rec_date, months) || prev.horizon_end : prev.horizon_end,
    }));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload: RecommendationInput = { ...form };
      if (!form.target_date && !hadTargetDate) {
        delete (payload as Partial<RecommendationInput>).target_date;
      }
      if (editingStatus !== 'history') {
        delete payload.exit_price;
        delete payload.exit_reason;
        delete payload.closed_at;
      }
      const res = await api.saveRecommendation(payload);
      toast.push(res.message, 'ok');
      setFormOpen(false);
      await loadAll();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save idea.');
    } finally {
      setSaving(false);
    }
  };

  const previewLtp = Number(form.ltp) || Number(form.buy_high) || null;
  const previewTarget = Number(form.target) || null;
  const previewUpside = pctFrom(previewTarget, previewLtp);
  const previewExit = Number(form.exit_price) || null;
  const previewEntryBase =
    Number(form.entry_price) ||
    ((Number(form.buy_low) && Number(form.buy_high))
      ? (Number(form.buy_low) + Number(form.buy_high)) / 2
      : null);
  const previewRealised = editingStatus === 'history' ? pctFrom(previewExit, previewEntryBase) : null;

  return (
    <div className="max-w-7xl mx-auto px-5 md:px-8 py-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-line">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-medium tracking-tight text-ink">
            Admin console
          </h1>
          <p className="mt-2 text-sm text-muted">
            Prices update automatically after market close (15:45 IST for NSE/BSE, plus EU/US close). Ideas move to History when target is achieved, stop loss is hit, or horizon date is reached.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefreshAll()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md border border-line bg-surface hover:bg-surface-alt text-ink disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh all prices'}</span>
          </button>
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add idea</span>
          </button>
        </div>
      </div>

      {/* Tab switcher */}
      <div className="mt-6 flex items-center gap-2 border-b border-line pb-3">
        <button
          type="button"
          onClick={() => setAdminTab('ideas')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            adminTab === 'ideas'
              ? 'bg-accent text-white'
              : 'border border-line bg-surface text-muted hover:text-ink hover:bg-surface-alt'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          <span>Ideas &amp; prices</span>
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('users')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            adminTab === 'users'
              ? 'bg-accent text-white'
              : 'border border-line bg-surface text-muted hover:text-ink hover:bg-surface-alt'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>Users &amp; audit</span>
        </button>
      </div>

      {adminTab === 'users' ? (
        <AdminUsersPanel />
      ) : (
        <>
      {loadError && (
        <div className="mt-6 rounded-md border border-down/30 bg-down-soft px-4 py-3 text-sm text-ink">
          {loadError}
        </div>
      )}

      {/* Active Recommendations */}
      <section className="mt-8">
        <h2 className="font-display text-xl font-medium text-ink mb-3">
          Active ({loading ? '—' : active.length})
        </h2>

        <div className="rounded-lg border border-line bg-surface overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 rounded bg-surface-alt animate-pulse" />
              ))}
            </div>
          ) : active.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-muted">
              No active ideas. Click <span className="font-medium text-ink">Add idea</span> to publish one.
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
                    <th className="py-3 px-3 text-right whitespace-nowrap">High</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">LTP</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Target</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Stop</th>
                    <th className="py-3 px-3 text-left whitespace-nowrap">Idea date</th>
                    <th className="py-3 px-3 text-left whitespace-nowrap">Horizon end</th>
                    <th className="py-3 px-3 text-left whitespace-nowrap">Result</th>
                    <th className="py-3 px-4 text-left whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {active.map((rec) => {
                    const due = isDue(rec);
                    const isBusy = busyId === rec.id;
                    const rangeStatus = getRangeStatus(rec);
                    const res = getRecResult(rec);
                    return (
                      <tr key={rec.id} className="hover:bg-canvas/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold text-ink">{rec.symbol}</div>
                          <div className="text-xs text-muted truncate max-w-[155px]">{rec.name || '—'}</div>
                        </td>
                        <td className="py-3 px-3 text-xs text-muted whitespace-nowrap">{rec.sector || '—'}</td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {formatRange(rec.buy_low, rec.buy_high, rec.currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {formatNumber(rec.entry_price, rec.currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {formatNumber(rec.high_price, rec.currency)}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded font-mono text-xs font-semibold tabular-nums ${
                              rangeStatus === 'in-range'
                                ? 'bg-up-soft text-up'
                                : rangeStatus === 'above-range'
                                ? 'bg-accent-soft text-accent'
                                : rangeStatus === 'below-range'
                                ? 'bg-warn-soft text-warn'
                                : 'text-muted'
                            }`}
                          >
                            {formatNumber(rec.ltp, rec.currency)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {formatNumber(rec.target, rec.currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {formatNumber(rec.stop_loss, rec.currency)}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs tabular-nums text-muted whitespace-nowrap">
                          {formatDate(rec.rec_date)}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs tabular-nums text-muted whitespace-nowrap">
                          {formatDate(rec.horizon_end)}
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap">
                          {due ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleQuickAction(rec, 'result', 'Success')}
                                className="px-2 py-1 text-xs rounded border border-up/40 bg-up-soft text-up font-medium cursor-pointer"
                              >
                                Success
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleQuickAction(rec, 'result', 'Failure')}
                                className="px-2 py-1 text-xs rounded border border-down/40 bg-down-soft text-down font-medium cursor-pointer"
                              >
                                Failure
                              </button>
                            </div>
                          ) : (
                            <span className={res === 'Success' ? 'text-up font-medium' : res === 'Failure' ? 'text-down font-medium' : 'text-muted'}>
                              {res || '—'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditForm(rec)}
                              className="px-2.5 py-1 text-xs font-medium rounded border border-line bg-surface hover:bg-surface-alt text-ink cursor-pointer"
                            >
                              Edit
                            </button>
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="LTP"
                              value={ltpDrafts[rec.id] || ''}
                              onChange={(e) => setLtpDrafts((p) => ({ ...p, [rec.id]: e.target.value }))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleInlineLtp(rec);
                              }}
                              aria-label={`New LTP for ${rec.symbol}`}
                              className="w-[74px] px-2 py-1 text-xs font-mono tabular-nums rounded border border-line bg-canvas text-ink"
                            />
                            <button
                              type="button"
                              disabled={isBusy || !(ltpDrafts[rec.id] || '').trim()}
                              onClick={() => void handleInlineLtp(rec)}
                              className="px-2.5 py-1 text-xs font-medium rounded border border-line bg-surface hover:bg-surface-alt text-ink disabled:opacity-45 cursor-pointer"
                            >
                              Update
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleQuickAction(rec, 'close')}
                              className="px-2.5 py-1 text-xs font-medium rounded border border-line bg-surface hover:bg-surface-alt text-ink cursor-pointer"
                            >
                              Archive
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDelete(rec)}
                              className="px-2.5 py-1 text-xs font-medium rounded border border-down/30 bg-down-soft text-down hover:opacity-85 cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Archived History */}
      <section className="mt-10">
        <h2 className="font-display text-xl font-medium text-ink mb-3">
          History ({loading ? '—' : history.length})
        </h2>

        <div className="rounded-lg border border-line bg-surface overflow-hidden">
          {!loading && history.length === 0 ? (
            <div className="px-6 py-8 text-sm text-muted">Nothing here yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-line bg-surface-alt/60 text-xs font-semibold text-muted">
                    <th className="py-3 px-4 text-left whitespace-nowrap">Stock</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Exit price</th>
                    <th className="py-3 px-3 text-left whitespace-nowrap">Result</th>
                    <th className="py-3 px-3 text-left whitespace-nowrap">Target hit</th>
                    <th className="py-3 px-3 text-left whitespace-nowrap">Closed on</th>
                    <th className="py-3 px-3 text-left whitespace-nowrap">Reason</th>
                    <th className="py-3 px-4 text-left whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {history.map((rec) => {
                    const res = getRecResult(rec);
                    const isBusy = busyId === rec.id;
                    const rowTone =
                      res === 'Success'
                        ? 'bg-up-soft/55 hover:bg-up-soft/85 border-l-4 border-l-up'
                        : res === 'Failure'
                        ? 'bg-down-soft/55 hover:bg-down-soft/85 border-l-4 border-l-down'
                        : 'hover:bg-canvas/70 border-l-4 border-l-line';
                    return (
                    <tr key={rec.id} className={rowTone}>
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-ink">{rec.symbol}</div>
                        <div className="text-xs text-muted">{rec.name || '—'}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">
                        {formatNumber(rec.exit_price, rec.currency)}
                      </td>
                      <td className="py-3 px-3 text-xs whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded font-semibold ${
                              res === 'Success'
                                ? 'bg-up-soft text-up border border-up/25'
                                : res === 'Failure'
                                ? 'bg-down-soft text-down border border-down/25'
                                : 'bg-surface-alt text-muted'
                            }`}
                          >
                            {res || 'Pending'}
                          </span>
                          {!res && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleQuickAction(rec, 'result', 'Success')}
                                className="px-1.5 py-0.5 text-[11px] rounded border border-up/40 bg-up-soft text-up font-medium cursor-pointer"
                              >
                                Success
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleQuickAction(rec, 'result', 'Failure')}
                                className="px-1.5 py-0.5 text-[11px] rounded border border-down/40 bg-down-soft text-down font-medium cursor-pointer"
                              >
                                Failure
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-muted whitespace-nowrap">
                        {formatDate(rec.target_date)}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-muted whitespace-nowrap">
                        {formatDate(rec.closed_at)}
                      </td>
                      <td className="py-3 px-3 text-xs text-muted">{rec.exit_reason || '—'}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditForm(rec)}
                            className="px-2.5 py-1 text-xs font-medium rounded border border-line bg-surface hover:bg-surface-alt text-ink cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleQuickAction(rec, 'restore')}
                            className="px-2.5 py-1 text-xs font-medium rounded border border-line bg-surface hover:bg-surface-alt text-ink cursor-pointer"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(rec)}
                            className="px-2.5 py-1 text-xs font-medium rounded border border-down/30 bg-down-soft text-down cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
        </>
      )}

      {/* Add / Edit Recommendation Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-ink/40 dark:bg-black/65" onClick={() => setFormOpen(false)} />
          <div className="relative z-10 w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-lg border border-line bg-surface p-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-line">
              <div>
                <h2 className="font-display text-2xl font-medium text-ink">
                  {form.id ? `Edit ${form.symbol}` : 'Add idea'}
                </h2>
                <p className="text-xs text-muted mt-1">
                  Leave LTP blank to fetch delayed price automatically on save or symbol blur.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 rounded border border-line text-muted hover:text-ink cursor-pointer"
                aria-label="Close form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 rounded-md border border-down/30 bg-down-soft px-3.5 py-2.5 text-sm text-ink">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Symbol *</label>
                  <input
                    required
                    value={form.symbol}
                    onChange={(e) => setForm((p) => ({ ...p, symbol: e.target.value.toUpperCase() }))}
                    onBlur={() => void handleSymbolBlur()}
                    placeholder="DMART"
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Exchange</label>
                  <select
                    value={form.exchange}
                    onChange={(e) => setForm((p) => ({ ...p, exchange: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
                  >
                    <option value="NSE">NSE (India)</option>
                    <option value="BSE">BSE (India)</option>
                    <option value="NASDAQ">NASDAQ (US)</option>
                    <option value="NYSE">NYSE (US)</option>
                    <option value="XETRA">XETRA (DE)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Sector</label>
                  <input
                    value={form.sector}
                    onChange={(e) => setForm((p) => ({ ...p, sector: e.target.value }))}
                    placeholder="Retailing"
                    className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Company name</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Avenue Supermarts Ltd"
                  className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Buy low *</label>
                  <input
                    required
                    type="number"
                    step="any"
                    value={form.buy_low}
                    onChange={(e) => setForm((p) => ({ ...p, buy_low: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Buy high *</label>
                  <input
                    required
                    type="number"
                    step="any"
                    value={form.buy_high}
                    onChange={(e) => setForm((p) => ({ ...p, buy_high: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Target</label>
                  <input
                    type="number"
                    step="any"
                    value={form.target}
                    onChange={(e) => setForm((p) => ({ ...p, target: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Stop loss</label>
                  <input
                    type="number"
                    step="any"
                    value={form.stop_loss}
                    onChange={(e) => setForm((p) => ({ ...p, stop_loss: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    LTP {lookingUpLtp ? '(fetching...)' : ''}
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={form.ltp}
                    onChange={(e) => setForm((p) => ({ ...p, ltp: e.target.value }))}
                    placeholder="Auto-fetch"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Entry price</label>
                  <input
                    type="number"
                    step="any"
                    value={form.entry_price}
                    onChange={(e) => setForm((p) => ({ ...p, entry_price: e.target.value }))}
                    placeholder="Defaults to LTP"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Risk level</label>
                  <select
                    value={form.risk}
                    onChange={(e) => setForm((p) => ({ ...p, risk: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
                  >
                    <option value="Low">Low</option>
                    <option value="Moderate">Moderate</option>
                    <option value="High">High</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Horizon</label>
                  <input
                    value={form.horizon}
                    onChange={(e) => handleHorizonChange(e.target.value)}
                    placeholder="6 months"
                    className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Idea date</label>
                  <input
                    type="date"
                    value={form.rec_date}
                    onChange={(e) => setForm((p) => ({ ...p, rec_date: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Horizon end</label>
                  <input
                    type="date"
                    value={form.horizon_end}
                    onChange={(e) => setForm((p) => ({ ...p, horizon_end: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Result</label>
                  <select
                    value={form.result}
                    onChange={(e) => {
                      const nextResult = e.target.value;
                      setForm((p) => ({
                        ...p,
                        result: nextResult,
                        outcome: nextResult === 'Success' ? 'Hit' : nextResult === 'Failure' ? 'Miss' : '',
                      }));
                    }}
                    className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
                  >
                    <option value="">Pending</option>
                    <option value="Success">Success</option>
                    <option value="Failure">Failure</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Target achieved date</label>
                  <input
                    type="date"
                    value={form.target_date}
                    onChange={(e) => setForm((p) => ({ ...p, target_date: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                {editingStatus === 'history' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">Exit price</label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={form.exit_price || ''}
                        onChange={(e) => setForm((p) => ({ ...p, exit_price: e.target.value }))}
                        placeholder="Exit price"
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-line bg-canvas text-ink"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-ink mb-1">Closed on</label>
                      <input
                        type="date"
                        value={form.closed_at || ''}
                        onChange={(e) => setForm((p) => ({ ...p, closed_at: e.target.value }))}
                        className="w-full px-3 py-2 text-sm font-mono rounded-md border border-line bg-canvas text-ink"
                      />
                    </div>
                  </>
                )}
              </div>

              {editingStatus === 'history' && (
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Exit reason</label>
                  <input
                    value={form.exit_reason || ''}
                    onChange={(e) => setForm((p) => ({ ...p, exit_reason: e.target.value }))}
                    placeholder="Target achieved, Stop loss hit, Horizon reached, Archived by admin"
                    className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Research thesis</label>
                <textarea
                  rows={3}
                  value={form.thesis}
                  onChange={(e) => setForm((p) => ({ ...p, thesis: e.target.value }))}
                  placeholder="Key business drivers, valuation anchor, and risks to monitor..."
                  className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line">
                <div className="text-xs text-muted font-mono tabular-nums">
                  {editingStatus === 'history'
                    ? previewRealised !== null
                      ? `Realised return: ${formatPct(previewRealised)}`
                      : 'Enter exit price & entry to preview return'
                    : previewUpside !== null
                      ? `Estimated upside: ${formatPct(previewUpside)}`
                      : 'Enter target & price to preview upside'}
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="px-4 py-2 text-sm font-medium rounded-md border border-line text-ink hover:bg-surface-alt cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                  >
                    {saving ? 'Saving...' : form.id ? 'Save changes' : 'Publish idea'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-ink/40 dark:bg-black/65" onClick={() => setConfirmDelete(null)} />
          <div className="relative z-10 w-full max-w-sm rounded-lg border border-line bg-surface p-6">
            <h3 className="font-display text-xl font-medium text-ink">
              Delete {confirmDelete.symbol}?
            </h3>
            <p className="mt-2 text-sm text-muted">
              This removes the idea permanently from the database. You can archive it
              instead to keep the track record.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-sm font-medium rounded-md border border-line text-ink hover:bg-surface-alt cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 text-sm font-medium rounded-md bg-down text-white hover:opacity-90 cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
