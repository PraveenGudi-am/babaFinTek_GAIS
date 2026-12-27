import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { ToastMessage } from '../types';

type ToastContextValue = {
  push: (text: string, type?: ToastMessage['type']) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastMessage[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (text: string, type: ToastMessage['type'] = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setItems((prev) => [...prev.slice(-3), { id, type, text }]);
      setTimeout(() => dismiss(id), 4500);
    },
    [dismiss]
  );

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
        aria-live="polite"
      >
        {items.map((item) => (
          <div
            key={item.id}
            className={`pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 text-sm rounded-lg border transition-all ${
              item.type === 'ok'
                ? 'bg-up-soft border-up/30 text-ink'
                : item.type === 'err'
                ? 'bg-down-soft border-down/30 text-ink'
                : 'bg-surface border-line text-ink'
            }`}
          >
            <div className="leading-snug">
              <span
                className={`font-semibold mr-1.5 ${
                  item.type === 'ok' ? 'text-up' : item.type === 'err' ? 'text-down' : 'text-accent'
                }`}
              >
                {item.type === 'ok' ? 'Done.' : item.type === 'err' ? 'Error.' : 'Note.'}
              </span>
              {item.text}
            </div>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="text-muted hover:text-ink shrink-0 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
