import { useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../lib/api';
import type { RoutePath } from '../components/Layout';

type AuthPageProps = {
  mode: 'login' | 'signup';
  initialError?: string;
  onNavigate: (path: RoutePath) => void;
};

export function AuthPage({ mode, initialError = '', onNavigate }: AuthPageProps) {
  const { login, signup, previewLogin, googleEnabled, previewMode } = useAuth();
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(initialError);
  const [submitting, setSubmitting] = useState(false);

  const isSignup = mode === 'signup';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (isSignup) {
        await signup(name.trim(), email.trim(), password);
        toast.push('Account created. Welcome to BabaFintek Research.', 'ok');
      } else {
        await login(email.trim(), password);
        toast.push('Signed in successfully.', 'ok');
      }
      onNavigate('/recommendations');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreview = async (role: 'admin' | 'member') => {
    setError('');
    setSubmitting(true);
    try {
      await previewLogin(role);
      toast.push(
        role === 'admin' ? 'Signed in as Preview Admin.' : 'Signed in as Preview Member.',
        'info'
      );
      onNavigate(role === 'admin' ? '/admin' : '/recommendations');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start preview session.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-5 py-16">
      <div className="rounded-lg border border-line bg-surface p-7 md:p-8">
        <h1 className="font-display text-3xl font-medium tracking-tight text-ink">
          {isSignup ? 'Create free account' : 'Sign in'}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {isSignup
            ? 'Free access to active stock recommendations, price-range visuals, and archived history.'
            : 'Access active buy-range ideas, stock detail charts, and history.'}
        </p>

        {error && (
          <div className="mt-5 rounded-md border border-down/30 bg-down-soft px-3.5 py-2.5 text-sm text-ink">
            {error}
          </div>
        )}

        {googleEnabled && (
          <>
            <a
              href="/auth/google"
              className="mt-6 w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-md border border-line bg-surface hover:bg-surface-alt text-sm font-medium text-ink transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>Continue with Google</span>
            </a>

            <div className="my-5 flex items-center gap-3 text-xs text-muted">
              <div className="flex-1 border-t border-line" />
              <span>or use email</span>
              <div className="flex-1 border-t border-line" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className={googleEnabled ? 'space-y-4' : 'mt-6 space-y-4'}>
          {isSignup && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-semibold text-ink mb-1.5">
                Full name
              </label>
              <input
                id="auth-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
                className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold text-ink mb-1.5">
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold text-ink mb-1.5">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={isSignup ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isSignup ? 'Minimum 8 characters' : 'Your password'}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting ? 'Please wait...' : isSignup ? 'Create free account' : 'Sign in'}
          </button>
        </form>

        {/* Preview-only convenience controls (never present on Cloudflare production Worker) */}
        {previewMode && (
          <div className="mt-6 pt-5 border-t border-line">
            <p className="text-xs text-muted mb-3">
              Local preview mode — loaded with your 3 stocks (DMART, OLECTRA, CAPLIPOINT):
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handlePreview('member')}
                className="py-2 px-3 text-xs font-medium rounded-md border border-line bg-surface-alt hover:bg-line/50 text-ink transition-colors cursor-pointer whitespace-nowrap"
              >
                Preview as Member
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handlePreview('admin')}
                className="py-2 px-3 text-xs font-medium rounded-md border border-accent/40 bg-accent-soft hover:bg-accent/15 text-accent transition-colors cursor-pointer whitespace-nowrap"
              >
                Preview as Admin
              </button>
            </div>
          </div>
        )}

        <p className="mt-6 text-center text-xs text-muted">
          {isSignup ? 'Already have an account? ' : 'New to BabaFintek Research? '}
          <button
            type="button"
            onClick={() => onNavigate(isSignup ? '/login' : '/signup')}
            className="font-semibold text-accent hover:underline cursor-pointer"
          >
            {isSignup ? 'Sign in' : 'Create free account'}
          </button>
        </p>
      </div>
    </div>
  );
}
