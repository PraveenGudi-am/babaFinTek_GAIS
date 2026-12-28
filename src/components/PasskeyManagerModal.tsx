import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Fingerprint, Plus, Trash2, X } from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { isWebAuthnSupported, runPasskeyRegistration } from '../lib/webauthn';
import { useToast } from '../context/ToastContext';

type PasskeyRecord = {
  id: string;
  device_name: string;
  created_at: string;
  last_used_at: string | null;
};

type PasskeyManagerModalProps = {
  open: boolean;
  onClose: () => void;
};

export function PasskeyManagerModal({ open, onClose }: PasskeyManagerModalProps) {
  const toast = useToast();
  const [passkeys, setPasskeys] = useState<PasskeyRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [deviceName, setDeviceName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.listPasskeys();
      setPasskeys(res.passkeys);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load passkeys.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void load();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, load, onClose]);

  if (!open) return null;

  const supported = isWebAuthnSupported();

  const handleAdd = async (e: FormEvent) => {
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
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add passkey.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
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
      aria-label="Manage passkeys"
    >
      <div className="w-full max-w-md rounded-lg border border-line bg-surface p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Fingerprint className="w-5 h-5 text-accent shrink-0" />
            <h2 className="font-display text-xl font-medium text-ink">Passkeys</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close passkey settings"
            className="p-1.5 rounded-md text-muted hover:text-ink hover:bg-surface-alt cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-2 text-xs text-muted leading-relaxed">
          Sign in faster with Face ID, Touch ID, or Windows Hello—no password needed. Passkeys are
          stored securely by your device and work on standalone HTTPS pages like{' '}
          <span className="font-mono text-ink">babafintek.com</span>.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-down/30 bg-down-soft px-3 py-2 text-xs text-ink"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleAdd} className="mt-5 flex gap-2">
          <input
            type="text"
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            maxLength={80}
            placeholder="Label (e.g. iPhone, Laptop)"
            className="flex-1 px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
          />
          <button
            type="submit"
            disabled={busy || !supported}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{busy ? 'Adding...' : 'Add'}</span>
          </button>
        </form>

        {!supported && (
          <p className="mt-2 text-xs text-warn">
            This browser does not support WebAuthn passkeys. Try Chrome, Safari, Edge, or Firefox.
          </p>
        )}

        <div className="mt-5 border-t border-line pt-4">
          {loading ? (
            <div className="h-12 rounded-md bg-surface-alt animate-pulse" />
          ) : passkeys.length === 0 ? (
            <p className="text-xs text-muted py-2">No passkeys registered on your account yet.</p>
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
                    onClick={() => void handleDelete(pk.id)}
                    aria-label={`Remove passkey ${pk.device_name}`}
                    className="p-1.5 rounded-md text-muted hover:text-down hover:bg-down-soft transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
