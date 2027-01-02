import { useState, type ReactNode } from 'react';
import { Fingerprint, Mail, Menu, Moon, Shield, Sun, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api } from '../lib/api';
import { AccountModal } from './AccountModal';
import { BrandLogo } from './BrandLogo';

export type RoutePath =
  | '/'
  | '/recommendations'
  | '/history'
  | '/checklist'
  | '/admin'
  | '/login'
  | '/signup'
  | '/forgot-password'
  | '/reset-password'
  | '/magic-login'
  | '/verify-email'
  | '/privacy'
  | '/terms'
  | '/imprint';

type LayoutProps = {
  currentPath: string;
  onNavigate: (path: RoutePath) => void;
  children: ReactNode;
};

export function Layout({ currentPath, onNavigate, children }: LayoutProps) {
  const { user, logout, refresh } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountTab, setAccountTab] = useState<'account' | 'password' | 'passkeys'>('account');
  const [resendingVerify, setResendingVerify] = useState(false);

  const openAccount = (tab: 'account' | 'password' | 'passkeys') => {
    setAccountTab(tab);
    setAccountOpen(true);
  };

  const handleResendVerify = async () => {
    setResendingVerify(true);
    try {
      const res = await api.resendVerification();
      toast.push(res.message, 'ok');
      await refresh();
    } catch (err) {
      toast.push(err instanceof ApiError ? err.message : 'Could not resend verification email.', 'err');
    } finally {
      setResendingVerify(false);
    }
  };

  const navLinks: { label: string; path: RoutePath; show: boolean }[] = [
    { label: 'Home', path: '/', show: true },
    { label: 'Ideas', path: '/recommendations', show: Boolean(user) },
    { label: 'History', path: '/history', show: Boolean(user) },
    { label: 'Checklist', path: '/checklist', show: true },
    { label: 'Admin', path: '/admin', show: Boolean(user?.is_admin) },
  ];

  const handleLink = (path: RoutePath) => {
    setMobileOpen(false);
    onNavigate(path);
  };

  const handleSignOut = async () => {
    setMobileOpen(false);
    await logout();
    onNavigate('/');
  };

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Strict 3-zone top bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand logo */}
          <button
            type="button"
            onClick={() => handleLink('/')}
            aria-label="BabaFintek Research home"
            className="flex items-center shrink-0 rounded-md cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <BrandLogo
              variant="header"
              alt="BabaFintek Research — Insight. Precision. Growth."
              className="h-9 sm:h-10"
            />
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
            {navLinks
              .filter((l) => l.show)
              .map((link) => {
                const active = currentPath === link.path;
                return (
                  <button
                    key={link.path}
                    type="button"
                    onClick={() => handleLink(link.path)}
                    className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active ? 'text-accent' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {link.label}
                    {active && (
                      <span className="absolute left-0 right-0 -bottom-[19px] h-[2px] bg-accent" />
                    )}
                  </button>
                );
              })}
            {!user && (
              <button
                type="button"
                onClick={() => handleLink('/login')}
                className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  currentPath === '/login' ? 'text-accent' : 'text-muted hover:text-ink'
                }`}
              >
                Sign in
                {currentPath === '/login' && (
                  <span className="absolute left-0 right-0 -bottom-[19px] h-[2px] bg-accent" />
                )}
              </button>
            )}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="hidden md:flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="px-4 py-2 text-sm font-medium rounded-md border border-line text-ink hover:bg-surface-alt transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleLink('/signup')}
                className="px-4 py-2 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Create account
              </button>
            )}
          </div>

          {/* Mobile menu button */}
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            className="md:hidden p-2 rounded-md text-ink hover:bg-surface-alt cursor-pointer"
            aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile dropdown */}
        {mobileOpen && (
          <div className="md:hidden border-t border-line bg-surface px-5 py-4 flex flex-col gap-1">
            {navLinks
              .filter((l) => l.show)
              .map((link) => (
                <button
                  key={link.path}
                  type="button"
                  onClick={() => handleLink(link.path)}
                  className={`text-left py-2.5 px-2 text-sm font-medium rounded-md cursor-pointer ${
                    currentPath === link.path
                      ? 'text-accent bg-accent-soft'
                      : 'text-ink hover:bg-surface-alt'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            <div className="pt-3 mt-2 border-t border-line flex flex-col gap-2">
              {user ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="py-2.5 px-4 text-sm font-medium rounded-md border border-line text-ink hover:bg-surface-alt cursor-pointer"
                >
                  Sign out ({user.email})
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleLink('/login')}
                    className="py-2.5 px-4 text-sm font-medium rounded-md border border-line text-ink hover:bg-surface-alt cursor-pointer"
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLink('/signup')}
                    className="py-2.5 px-4 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover cursor-pointer"
                  >
                    Create free account
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {user && user.email_verified === false && currentPath !== '/verify-email' && (
        <div className="border-b border-warn/35 bg-warn-soft">
          <div className="max-w-7xl mx-auto px-5 md:px-8 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-ink">
            <span className="inline-flex items-center gap-2">
              <Mail className="w-3.5 h-3.5 text-warn shrink-0" />
              <span>Please verify your email address ({user.email}) to secure your account.</span>
            </span>
            <button
              type="button"
              disabled={resendingVerify}
              onClick={() => void handleResendVerify()}
              className="self-start sm:self-auto px-3 py-1 font-medium rounded border border-line bg-surface hover:bg-surface-alt text-ink cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {resendingVerify ? 'Sending...' : 'Resend verification email'}
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">{children}</main>

      <footer className="border-t border-line bg-surface mt-16">
        <div className="max-w-7xl mx-auto px-5 md:px-8 py-12 flex flex-col gap-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => handleLink('/')}
              aria-label="BabaFintek Research home"
              className="self-start shrink-0 rounded-xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <BrandLogo
                variant="full"
                alt="BabaFintek Research — Insight. Precision. Growth."
                className="h-16 sm:h-[72px]"
              />
            </button>

            <div className="flex flex-col md:items-end gap-4">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
                <button
                  type="button"
                  onClick={() => handleLink('/')}
                  className="hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  Home
                </button>
                <button
                  type="button"
                  onClick={() => handleLink('/checklist')}
                  className="hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  Checklist
                </button>
                <button
                  type="button"
                  onClick={() => handleLink(user ? '/recommendations' : '/login')}
                  className="hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  {user ? 'Ideas' : 'Sign in'}
                </button>
                {user && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleLink('/history')}
                      className="hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      History
                    </button>
                    <button
                      type="button"
                      onClick={() => openAccount('account')}
                      className="inline-flex items-center gap-1.5 hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>Account</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openAccount('passkeys')}
                      className="inline-flex items-center gap-1.5 hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Fingerprint className="w-3.5 h-3.5" />
                      <span>Passkeys</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => handleLink('/privacy')}
                  className="hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  Privacy
                </button>
                <button
                  type="button"
                  onClick={() => handleLink('/terms')}
                  className="hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  Terms
                </button>
                <button
                  type="button"
                  onClick={() => handleLink('/imprint')}
                  className="hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                >
                  Impressum
                </button>
              </div>

              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex items-center gap-2 self-start md:self-auto px-3.5 py-1.5 text-xs font-medium rounded-md border border-line text-ink hover:bg-surface-alt transition-colors cursor-pointer whitespace-nowrap shrink-0"
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5" />
                    <span>Light mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5" />
                    <span>Dark mode</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="pt-6 border-t border-line flex flex-col lg:flex-row lg:items-end justify-between gap-4 text-xs leading-relaxed text-muted">
            <p className="max-w-3xl">
              <span className="font-semibold text-ink">Disclaimer:</span> BabaFintek Research is not
              a SEBI-registered investment adviser or research analyst, and is not registered with the
              SEC or BaFin. Content is for education and information only and is not investment
              advice or a solicitation to buy or sell any security. Equity investing carries risk of
              loss, including loss of principal. Verify every figure independently and consult a
              licensed adviser for personal guidance.
            </p>
            <span className="shrink-0 whitespace-nowrap">© {new Date().getFullYear()} BabaFintek Research</span>
          </div>
        </div>
      </footer>

      <AccountModal
        open={accountOpen}
        initialTab={accountTab}
        onClose={() => setAccountOpen(false)}
        onDeleted={() => onNavigate('/')}
      />
    </div>
  );
}
