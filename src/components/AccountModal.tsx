import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, Fingerprint, KeyRound, LogOut, Plus, Shield, Trash2, X } from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { isWebAuthnSupported, runPasskeyRegistration } from '../lib/webauthn';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

type AccountModalProps = {
  open: boolean;
  initialTab?: 'account' | 'password' | 'passkeys';
  onClose: () => void;
  onDeleted?: () => void;
};

type PasskeyRecord = {
  id: string;
  device_name: string;
  created_at: string;
  last_used_at: string | null;
};

export function AccountModal({ open, initialTab = 'account', onClose, onDeleted }: AccountModalProps) {
  const { user, setSessionUser, refresh } = useAuth();
  const toast = useToast();

  const [tab, setTab] = useState<'account' | 'password' | 'passkeys'>(initialTab);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Delete account state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deletePassword, setDeletePassword] = useState('');

  // Passkeys state
  const [passkeys, setPasskeys] = useState<PasskeyRecord[]>([]);
  const [passkeysLoading, setPasskeysLoading] = useState(false);
  const [deviceName, setDeviceName] = useState('');

  const loadPasskeys = useCallback(async () => {
    setPasskeysLoading(true);
    try {
      const res = await api.listPasskeys();
      setPasskeys(res.passkeys || []);
    } catch {
      // ignore if closed
    } finally {
      setPasskeysLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setError('');
    setDeleteOpen(false);
    setDeleteConfirmation('');
    setDeletePassword('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    void loadPasskeys();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, initialTab, loadPasskeys, onClose]);

  if (!open || !user) return null;

  const isPasswordUser = user.provider === 'email';
  const webAuthnReady = isWebAuthnSupported();

  const handleExport = async () => {
    setError('');
    setBusy(true);
    try {
      const data = await api.exportAccountData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `babafintek-account-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.push('Your personal data export has been downloaded.', 'ok');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not export your data.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeAll = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await api.revokeAllSessions();
      toast.push(res.message || 'Signed out of all other devices.', 'ok');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not revoke sessions.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerify = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await api.resendVerification();
      toast.push(res.message, 'ok');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not resend verification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8 || newPassword.length > 128) {
      setError('New password must be between 8 and 128 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('New passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      toast.push(res.message || 'Password updated. Other devices were signed out.', 'ok');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update password.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (deleteConfirmation.trim() !== 'DELETE') {
      setError('Type DELETE in capital letters to confirm permanent deletion.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.deleteAccount('DELETE', isPasswordUser ? deletePassword : '');
      toast.push(res.message || 'Your account has been permanently deleted.', 'info');
      setSessionUser(null);
      onClose();
      onDeleted?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete account.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddPasskey = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const options = await api.passkeyRegisterOptions();
      const label = deviceName.trim() || 'This device';
      const payload = await runPasskeyRegistration(options, label);
      await api.passkeyRegisterVerify(payload);
      setDeviceName('');
      toast.push('Passkey added. You can now sign in with Face ID, Touch ID, or Windows Hello.', 'ok');
      await loadPasskeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add passkey.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePasskey = async (id: string) => {
    setError('');
    try {
      await api.deletePasskey(id);
      setPasskeys((prev) => prev.filter((p) => p.id !== id));
      toast.push('Passkey removed.', 'info');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove passkey.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Account and privacy settings"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-lg border border-line bg-surface p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-line">
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-medium text-ink">Account &amp; privacy</h2>
            <p className="text-xs text-muted truncate mt-0.5">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account settings"
            className="p-1.5 rounded-md text-muted hover:text-ink hover:bg-surface-alt cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 rounded-md border border-line bg-surface-alt p-1" role="tablist">
          {[
            { id: 'account' as const, label: 'Data & privacy', icon: Shield },
            { id: 'password' as const, label: 'Password', icon: KeyRound },
            { id: 'passkeys' as const, label: 'Passkeys', icon: Fingerprint },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(item.id);
                  setError('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  active ? 'bg-surface text-ink shadow-xs' : 'text-muted hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-down/30 bg-down-soft px-3 py-2 text-xs text-ink"
          >
            {error}
          </div>
        )}

        {tab === 'account' && (
          <div className="mt-5 space-y-4">
            <dl className="divide-y divide-line border-t border-b border-line text-xs">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-muted">Name</dt>
                <dd className="text-ink font-medium">{user.name || '—'}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-muted">Email status</dt>
                <dd className={user.email_verified ? 'text-up font-medium' : 'text-warn font-medium'}>
                  {user.email_verified ? 'Verified' : 'Not yet verified'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-muted">Sign-in method</dt>
                <dd className="text-ink font-medium capitalize">{user.provider}</dd>
              </div>
              {user.consent_version && (
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-muted">Consent version</dt>
                  <dd className="text-ink font-mono">{user.consent_version}</dd>
                </div>
              )}
            </dl>

            {!user.email_verified && (
              <div className="rounded-md border border-warn/35 bg-warn-soft px-3.5 py-3 flex items-center justify-between gap-3">
                <p className="text-xs text-ink">Please verify your email address to protect your account.</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleResendVerify()}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-line bg-surface hover:bg-surface-alt text-ink cursor-pointer whitespace-nowrap shrink-0"
                >
                  Resend email
                </button>
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleExport()}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-md border border-line bg-canvas hover:bg-surface-alt text-xs font-medium text-ink transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Download className="w-4 h-4 text-accent" />
                  <span>Download my data (JSON)</span>
                </span>
                <span className="text-muted">GDPR Art. 20</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRevokeAll()}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-md border border-line bg-canvas hover:bg-surface-alt text-xs font-medium text-ink transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <LogOut className="w-4 h-4 text-muted" />
                  <span>Sign out all other devices</span>
                </span>
                <span className="text-muted">Keeps this session</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  try {
                    window.localStorage.removeItem('bf_theme');
                    window.sessionStorage.removeItem('bf_ny2027_seen');
                    toast.push('Local device preferences cleared.', 'info');
                  } catch {
                    setError('Could not clear browser storage.');
                  }
                }}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-md border border-line bg-canvas hover:bg-surface-alt text-xs font-medium text-ink transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-muted" />
                  <span>Clear device preferences</span>
                </span>
                <span className="text-muted">Theme &amp; banner</span>
              </button>
            </div>

            <div className="pt-4 border-t border-line">
              {!deleteOpen ? (
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-md border border-down/35 bg-down-soft text-xs font-medium text-down hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Permanently delete account</span>
                </button>
              ) : (
                <form onSubmit={handleDeleteAccount} className="rounded-md border border-down/40 bg-down-soft p-4 space-y-3">
                  <p className="text-xs text-ink font-medium leading-relaxed">
                    This permanently deletes your account, sessions, passkeys, and verification tokens. This action cannot be undone.
                  </p>
                  {isPasswordUser && (
                    <div>
                      <label htmlFor="delete-pw" className="block text-xs font-semibold text-ink mb-1">
                        Current password
                      </label>
                      <input
                        id="delete-pw"
                        type="password"
                        required
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        autoComplete="current-password"
                        className="w-full px-3 py-2 text-xs rounded-md border border-line bg-surface text-ink"
                      />
                    </div>
                  )}
                  <div>
                    <label htmlFor="delete-confirm" className="block text-xs font-semibold text-ink mb-1">
                      Type <span className="font-mono">DELETE</span> to confirm
                    </label>
                    <input
                      id="delete-confirm"
                      type="text"
                      required
                      value={deleteConfirmation}
                      onChange={(e) => setDeleteConfirmation(e.target.value)}
                      placeholder="DELETE"
                      className="w-full px-3 py-2 text-xs font-mono rounded-md border border-line bg-surface text-ink"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteOpen(false);
                        setDeleteConfirmation('');
                        setDeletePassword('');
                      }}
                      className="px-3 py-1.5 text-xs font-medium rounded-md border border-line bg-surface text-ink cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-3 py-1.5 text-xs font-medium rounded-md bg-down text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
                    >
                      {busy ? 'Deleting...' : 'Delete permanently'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {tab === 'password' && (
          <div className="mt-5">
            {!isPasswordUser ? (
              <p className="text-xs text-muted leading-relaxed rounded-md border border-line bg-canvas p-4">
                Your account signs in via <strong className="text-ink capitalize">{user.provider}</strong>. You can
                manage your password with that provider, or add a passkey in the Passkeys tab for faster sign-in.
              </p>
            ) : (
              <form onSubmit={handleChangePassword} className="space-y-3.5">
                <div>
                  <label htmlFor="acct-curr-pw" className="block text-xs font-semibold text-ink mb-1">
                    Current password
                  </label>
                  <input
                    id="acct-curr-pw"
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="acct-new-pw" className="block text-xs font-semibold text-ink mb-1">
                    New password
                  </label>
                  <input
                    id="acct-new-pw"
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="acct-confirm-pw" className="block text-xs font-semibold text-ink mb-1">
                    Confirm new password
                  </label>
                  <input
                    id="acct-confirm-pw"
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    autoComplete="new-password"
                    className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                >
                  {busy ? 'Updating...' : 'Update password'}
                </button>
                <p className="text-[11px] text-muted">
                  Changing your password automatically signs out all other devices.
                </p>
              </form>
            )}
          </div>
        )}

        {tab === 'passkeys' && (
          <div className="mt-5">
            <p className="text-xs text-muted leading-relaxed">
              Sign in with Face ID, Touch ID, or Windows Hello—no password needed. Only public keys are stored; biometric
              data never leaves your device.
            </p>
            <form onSubmit={handleAddPasskey} className="mt-4 flex gap-2">
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                maxLength={80}
                placeholder="Label (e.g. iPhone, Laptop)"
                className="flex-1 px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink"
              />
              <button
                type="submit"
                disabled={busy || !webAuthnReady}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{busy ? 'Adding...' : 'Add'}</span>
              </button>
            </form>
            {!webAuthnReady && (
              <p className="mt-2 text-xs text-warn">
                This browser does not support WebAuthn passkeys.
              </p>
            )}
            <div className="mt-4 border-t border-line pt-3">
              {passkeysLoading ? (
                <div className="h-12 rounded-md bg-surface-alt animate-pulse" />
              ) : passkeys.length === 0 ? (
                <p className="text-xs text-muted py-2">No passkeys registered yet.</p>
              ) : (
                <ul className="space-y-2">
                  {passkeys.map((pk) => (
                    <li
                      key={pk.id}
                      className="flex items-center justify-between gap-3 rounded-md border border-line bg-canvas px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink truncate">{pk.device_name}</p>
                        <p className="text-[11px] text-muted tabular-nums">
                          Added {pk.created_at.slice(0, 10)}
                          {pk.last_used_at ? ` · Last used ${pk.last_used_at.slice(0, 10)}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeletePasskey(pk.id)}
                        aria-label={`Remove passkey ${pk.device_name}`}
                        className="p-1.5 rounded-md text-muted hover:text-down hover:bg-down-soft cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
