import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, Trash2, UserCheck, UserX } from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { AdminUserRecord, AuditLogEntry } from '../types';

export function AdminUsersPanel() {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<AdminUserRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [uRes, lRes] = await Promise.all([api.adminListUsers(), api.adminAuditLogs()]);
      setUsers(uRes.users || []);
      setLogs(lRes.logs || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load users and audit logs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleStatus = async (target: AdminUserRecord) => {
    const nextStatus = target.status === 'suspended' ? 'active' : 'suspended';
    setBusyId(target.id);
    try {
      const res = await api.adminSetUserStatus(target.id, nextStatus);
      toast.push(res.message, 'ok');
      await loadData();
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : 'Could not update user status.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeSessions = async (target: AdminUserRecord) => {
    setBusyId(target.id);
    try {
      const res = await api.adminRevokeUserSessions(target.id);
      toast.push(res.message, 'ok');
      await loadData();
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : 'Could not revoke sessions.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteUser) return;
    const target = confirmDeleteUser;
    setConfirmDeleteUser(null);
    setBusyId(target.id);
    try {
      const res = await api.adminDeleteUser(target.id);
      toast.push(res.message, 'info');
      await loadData();
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : 'Could not delete user.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-10 mt-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-medium text-ink">
            Users ({loading ? '—' : users.length})
          </h2>
          <p className="text-xs text-muted mt-1">
            Review verification status, active sessions, consent version, suspend accounts, or remove user data.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-line bg-surface hover:bg-surface-alt text-ink cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-down/30 bg-down-soft px-4 py-3 text-sm text-ink">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-line bg-surface overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 rounded bg-surface-alt animate-pulse" />
            ))}
          </div>
        ) : users.length === 0 ? (
          <div className="px-6 py-10 text-sm text-muted text-center">No user records found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-line bg-surface-alt/60 text-left font-semibold text-muted">
                  <th className="py-3 px-4 whitespace-nowrap">User</th>
                  <th className="py-3 px-3 whitespace-nowrap">Role</th>
                  <th className="py-3 px-3 whitespace-nowrap">Verified</th>
                  <th className="py-3 px-3 whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 whitespace-nowrap">Provider</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Sessions</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Passkeys</th>
                  <th className="py-3 px-3 whitespace-nowrap">Consent</th>
                  <th className="py-3 px-4 whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {users.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  const isBusy = busyId === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-canvas/70">
                      <td className="py-3 px-4">
                        <div className="font-medium text-ink">{u.email}</div>
                        <div className="text-[11px] text-muted">
                          {u.name || '—'} {u.created_at ? `· Joined ${u.created_at.slice(0, 10)}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap capitalize text-ink">{u.role}</td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={u.email_verified ? 'text-up font-medium' : 'text-warn font-medium'}>
                          {u.email_verified ? 'Yes' : 'Pending'}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={u.status === 'suspended' ? 'text-down font-medium' : 'text-up font-medium'}>
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap capitalize text-muted">{u.provider}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-ink">{u.active_sessions}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-ink">{u.passkeys_count}</td>
                      <td className="py-3 px-3 font-mono text-muted whitespace-nowrap">
                        {u.consent_version || 'Legacy'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {isSelf ? (
                          <span className="text-[11px] text-muted">You</span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleStatus(u)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line bg-surface hover:bg-surface-alt text-ink cursor-pointer"
                            >
                              {u.status === 'suspended' ? (
                                <>
                                  <UserCheck className="w-3 h-3 text-up" />
                                  <span>Activate</span>
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3 h-3 text-warn" />
                                  <span>Suspend</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || u.active_sessions === 0}
                              onClick={() => void handleRevokeSessions(u)}
                              className="px-2 py-1 rounded border border-line bg-surface hover:bg-surface-alt text-ink disabled:opacity-45 cursor-pointer"
                            >
                              Revoke
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteUser(u)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-down/30 bg-down-soft text-down cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Audit Logs */}
      <section>
        <div className="mb-3">
          <h2 className="font-display text-xl font-medium text-ink">
            Audit log ({loading ? '—' : logs.length})
          </h2>
          <p className="text-xs text-muted mt-1">
            Latest 100 security and administrative events. Deleted user emails are anonymized.
          </p>
        </div>

        <div className="rounded-lg border border-line bg-surface overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-8 rounded bg-surface-alt animate-pulse" />
              ))}
            </div>
          ) : logs.length === 0 ? (
            <div className="px-6 py-8 text-sm text-muted">No audit events recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-line bg-surface-alt/60 text-left font-semibold text-muted">
                    <th className="py-2.5 px-4 whitespace-nowrap">Timestamp</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Action</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Actor</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Target</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {logs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-canvas/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-muted whitespace-nowrap">
                        {entry.created_at.replace('T', ' ').slice(0, 19)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-ink whitespace-nowrap">{entry.action}</td>
                      <td className="py-2.5 px-3 text-muted whitespace-nowrap">{entry.actor_email || 'system'}</td>
                      <td className="py-2.5 px-3 font-mono text-muted whitespace-nowrap">
                        {entry.target_type ? `${entry.target_type}${entry.target_id ? `:${entry.target_id.slice(0, 8)}` : ''}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-muted">{entry.details || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-ink/40 dark:bg-black/65" onClick={() => setConfirmDeleteUser(null)} />
          <div className="relative z-10 w-full max-w-md rounded-lg border border-line bg-surface p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-down shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-lg font-medium text-ink">Delete user account?</h3>
                <p className="mt-1.5 text-xs text-muted leading-relaxed">
                  Permanently remove <strong className="text-ink">{confirmDeleteUser.email}</strong> along with all
                  sessions, passkeys, and verification tokens? This cannot be undone.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-line bg-surface text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-3.5 py-2 text-xs font-medium rounded-md bg-down text-white hover:opacity-90 cursor-pointer"
              >
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
