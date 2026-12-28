import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api } from '../lib/api';
import type { RoutePath } from '../components/Layout';

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';

type AuthPageProps = {
  mode: AuthMode;
  initialError?: string;
  resetToken?: string;
  onNavigate: (path: RoutePath) => void;
};

export function AuthPage({ mode, initialError = '', resetToken = '', onNavigate }: AuthPageProps) {
  const { login, signup, previewLogin, refresh, googleEnabled, passwordResetEnabled, previewMode } = useAuth();
  const toast = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(initialError);
  const [infoMessage, setInfoMessage] = useState('');
  const [previewResetUrl, setPreviewResetUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [tokenState, setTokenState] = useState<'checking' | 'valid' | 'invalid' | 'used' | 'expired'>(
    mode === 'reset' ? 'checking' : 'valid'
  );
  const [resetDone, setResetDone] = useState(false);

  const isSignup = mode === 'signup';
  const isForgot = mode === 'forgot';
  const isReset = mode === 'reset';

  useEffect(() => {
    setError(initialError);
    setInfoMessage('');
    setPreviewResetUrl('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setResetDone(false);
  }, [mode, initialError]);

  useEffect(() => {
    if (!isReset) return;
    if (!resetToken) {
      setTokenState('invalid');
      return;
    }
    let cancelled = false;
    setTokenState('checking');
    api
      .resetStatus(resetToken)
      .then((res) => {
        if (cancelled) return;
        setTokenState(res.valid ? 'valid' : res.reason || 'invalid');
      })
      .catch(() => {
        if (!cancelled) setTokenState('invalid');
      });
    return () => {
      cancelled = true;
    };
  }, [isReset, resetToken]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setPreviewResetUrl('');

    if (isForgot) {
      setSubmitting(true);
      try {
        const res = await api.forgotPassword(email.trim());
        setInfoMessage(res.message);
        if (res.previewResetUrl) {
          setPreviewResetUrl(res.previewResetUrl);
        }
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not request reset link.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (isReset) {
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password.length > 128) {
        setError('Password must be 128 characters or fewer.');
        return;
      }
      if (password.trim().length === 0) {
        setError('Password cannot be only spaces.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await api.resetPassword(resetToken, password);
        setResetDone(true);
        setInfoMessage(res.message);
        toast.push('Password updated. Please sign in.', 'ok');
        window.history.replaceState({}, '', '/reset-password');
        await refresh();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not update password.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (isSignup) {
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password.length > 128) {
        setError('Password must be 128 characters or fewer.');
        return;
      }
      if (password.trim().length === 0) {
        setError('Password cannot be only spaces.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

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

  const openPreviewReset = () => {
    if (!previewResetUrl) return;
    window.history.pushState({}, '', previewResetUrl);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const heading = isSignup
    ? 'Create free account'
    : isForgot
      ? 'Reset your password'
      : isReset
        ? 'Choose a new password'
        : 'Sign in';

  const subtitle = isSignup
    ? 'Use any email address — Gmail, GMX, Telekom (t-online.de), Web.de, or your preferred provider.'
    : isForgot
      ? 'Enter your account email and we will send you a single-use reset link valid for 30 minutes.'
      : isReset
        ? 'Set a strong password of 8–128 characters. All existing sessions will be signed out.'
        : 'Sign in with any email and password (GMX, t-online.de, Web.de, Gmail) to view active research.';

  return (
    <div className="max-w-md mx-auto px-5 py-16">
      <div className="rounded-lg border border-line bg-surface p-7 md:p-8">
        {(isForgot || isReset) && (
          <button
            type="button"
            onClick={() => onNavigate('/login')}
            className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to sign in</span>
          </button>
        )}

        <h1 className="font-display text-3xl font-medium tracking-tight text-ink">{heading}</h1>
        <p className="mt-2 text-sm text-muted leading-relaxed">{subtitle}</p>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-md border border-down/30 bg-down-soft px-3.5 py-2.5 text-sm text-ink"
          >
            {error}
          </div>
        )}

        {infoMessage && (
          <div
            role="status"
            className="mt-5 rounded-md border border-up/30 bg-up-soft px-3.5 py-3 text-sm text-ink"
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-up shrink-0 mt-0.5" />
              <div className="space-y-2">
                <p>{infoMessage}</p>
                {previewResetUrl && (
                  <div className="pt-2 border-t border-up/20">
                    <p className="text-xs text-muted mb-2">
                      Local preview mode (no email server connected): test the reset link directly:
                    </p>
                    <button
                      type="button"
                      onClick={openPreviewReset}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Open reset password link</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {isForgot && !passwordResetEnabled && !previewMode && (
          <div className="mt-5 rounded-md border border-warn/30 bg-warn-soft px-3.5 py-2.5 text-xs text-ink leading-relaxed">
            Automated password-reset emails are not configured yet on this deployment. Site admins
            need to add a <span className="font-mono">RESEND_API_KEY</span> or{' '}
            <span className="font-mono">BREVO_API_KEY</span> secret in Cloudflare Workers settings.
          </div>
        )}

        {!isForgot && !isReset && googleEnabled && (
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
              <span>or use any email &amp; password</span>
              <div className="flex-1 border-t border-line" />
            </div>
          </>
        )}

        {isReset && tokenState === 'checking' && (
          <div className="mt-6 space-y-3" aria-busy="true">
            <div className="h-10 rounded-md bg-surface-alt animate-pulse" />
            <div className="h-10 rounded-md bg-surface-alt animate-pulse" />
          </div>
        )}

        {isReset && !resetDone && tokenState !== 'checking' && tokenState !== 'valid' && (
          <div className="mt-6 space-y-4">
            <div className="rounded-md border border-down/30 bg-down-soft px-3.5 py-3 text-sm text-ink">
              {tokenState === 'expired'
                ? 'This password reset link has expired (links stay valid for 30 minutes).'
                : tokenState === 'used'
                  ? 'This password reset link has already been used or replaced by a newer request.'
                  : 'This password reset link is invalid or incomplete.'}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/forgot-password')}
              className="w-full py-2.5 px-4 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors cursor-pointer"
            >
              Request a new reset link
            </button>
          </div>
        )}

        {isReset && resetDone && (
          <div className="mt-6">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="w-full py-2.5 px-4 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors cursor-pointer"
            >
              Go to sign in
            </button>
          </div>
        )}

        {!(isReset && (resetDone || tokenState !== 'valid')) && (
          <form
            onSubmit={handleSubmit}
            className={!isForgot && !isReset && googleEnabled ? 'space-y-4' : 'mt-6 space-y-4'}
          >
            {isSignup && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-semibold text-ink mb-1.5">
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                  className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
                />
              </div>
            )}

            {!isReset && (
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
                  placeholder="name@gmx.de, t-online.de, or gmail.com"
                  autoComplete="email"
                  className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
                />
              </div>
            )}

            {!isForgot && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-semibold text-ink">
                    {isReset ? 'New password' : 'Password'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('/forgot-password')}
                      className="text-xs font-medium text-accent hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={isSignup || isReset ? 8 : 1}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isSignup || isReset ? 'Minimum 8 characters' : 'Your password'}
                    autoComplete={isSignup || isReset ? 'new-password' : 'current-password'}
                    className="w-full px-3 py-2 pr-10 text-sm rounded-md border border-line bg-canvas text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {(isSignup || isReset) && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-semibold text-ink mb-1.5"
                >
                  Confirm password
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                  className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting
                ? 'Please wait...'
                : isSignup
                  ? 'Create free account'
                  : isForgot
                    ? 'Send reset link'
                    : isReset
                      ? 'Update password'
                      : 'Sign in'}
            </button>
          </form>
        )}

        {/* Preview-only convenience controls (never present on Cloudflare production Worker) */}
        {previewMode && (mode === 'login' || mode === 'signup') && (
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

        {(mode === 'login' || mode === 'signup') && (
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
        )}
      </div>
    </div>
  );
}
