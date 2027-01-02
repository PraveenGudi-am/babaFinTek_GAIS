import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Fingerprint, KeyRound, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api } from '../lib/api';
import { isWebAuthnSupported, runPasskeyLogin } from '../lib/webauthn';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { BrandLogo } from '../components/BrandLogo';
import type { RoutePath } from '../components/Layout';

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset' | 'magic' | 'verify';

type AuthPageProps = {
  mode: AuthMode;
  initialError?: string;
  resetToken?: string;
  magicToken?: string;
  verifyToken?: string;
  onNavigate: (path: RoutePath) => void;
};

export function AuthPage({
  mode,
  initialError = '',
  resetToken = '',
  magicToken = '',
  verifyToken = '',
  onNavigate,
}: AuthPageProps) {
  const {
    login,
    signup,
    previewLogin,
    refresh,
    setSessionUser,
    googleEnabled,
    microsoftEnabled,
    appleEnabled,
    passwordResetEnabled,
    emailOtpEnabled,
    turnstileSiteKey,
    previewMode,
  } = useAuth();
  const toast = useToast();

  const [loginMethod, setLoginMethod] = useState<'password' | 'otp'>('password');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [previewOtpCode, setPreviewOtpCode] = useState('');
  const [previewMagicUrl, setPreviewMagicUrl] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(initialError);
  const [infoMessage, setInfoMessage] = useState('');
  const [previewResetUrl, setPreviewResetUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);

  const [tokenState, setTokenState] = useState<'checking' | 'valid' | 'invalid' | 'used' | 'expired'>(
    mode === 'reset' ? 'checking' : 'valid'
  );
  const [resetDone, setResetDone] = useState(false);
  const [magicStatus, setMagicStatus] = useState<'verifying' | 'error'>('verifying');
  const [verifyStatus, setVerifyStatus] = useState<'verifying' | 'ok' | 'error'>('verifying');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [confirmedAdult, setConfirmedAdult] = useState(false);

  const isSignup = mode === 'signup';
  const isForgot = mode === 'forgot';
  const isReset = mode === 'reset';
  const isMagic = mode === 'magic';
  const isVerify = mode === 'verify';
  const isLogin = mode === 'login';
  const hasAnySocial = googleEnabled || microsoftEnabled || appleEnabled;
  const webAuthnReady = isWebAuthnSupported();

  const handleTurnstileToken = useCallback((tok: string) => {
    setTurnstileToken(tok);
  }, []);

  useEffect(() => {
    setError(initialError);
    setInfoMessage('');
    setPreviewResetUrl('');
    setPreviewOtpCode('');
    setPreviewMagicUrl('');
    setPassword('');
    setConfirmPassword('');
    setOtpCode('');
    setOtpSent(false);
    setShowPassword(false);
    setResetDone(false);
    setAcceptedTerms(false);
    setConfirmedAdult(false);
    setTurnstileToken('');
    setTurnstileReset((n) => n + 1);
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

  useEffect(() => {
    if (!isMagic) return;
    if (!magicToken) {
      setMagicStatus('error');
      setError('This sign-in link is invalid or incomplete. Please request a new one.');
      return;
    }
    let cancelled = false;
    setMagicStatus('verifying');
    api
      .emailOtpVerify({ token: magicToken })
      .then((res) => {
        if (cancelled) return;
        setSessionUser(res.user);
        window.history.replaceState({}, '', '/recommendations');
        toast.push('Signed in successfully.', 'ok');
        onNavigate('/recommendations');
      })
      .catch((err) => {
        if (cancelled) return;
        setMagicStatus('error');
        setError(err instanceof ApiError ? err.message : 'This sign-in link could not be verified.');
      });
    return () => {
      cancelled = true;
    };
  }, [isMagic, magicToken, onNavigate, setSessionUser, toast]);

  useEffect(() => {
    if (!isVerify) return;
    if (!verifyToken) {
      setVerifyStatus('error');
      setError('This verification link is invalid or incomplete.');
      return;
    }
    let cancelled = false;
    setVerifyStatus('verifying');
    api
      .verifyEmail(verifyToken)
      .then((res) => {
        if (cancelled) return;
        setVerifyStatus('ok');
        setInfoMessage(res.message || 'Your email address has been verified.');
        toast.push('Email verified successfully.', 'ok');
        void refresh();
      })
      .catch((err) => {
        if (cancelled) return;
        setVerifyStatus('error');
        setError(err instanceof ApiError ? err.message : 'This verification link could not be verified.');
      });
    return () => {
      cancelled = true;
    };
  }, [isVerify, verifyToken, refresh, toast]);

  const handlePasskeySignIn = async () => {
    setError('');
    setSubmitting(true);
    try {
      const options = await api.passkeyLoginOptions(email.trim() || undefined);
      const assertion = await runPasskeyLogin(options);
      const res = await api.passkeyLoginVerify(assertion);
      setSessionUser(res.user);
      toast.push('Signed in with passkey.', 'ok');
      onNavigate('/recommendations');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Passkey sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpRequest = async () => {
    setError('');
    setInfoMessage('');
    setPreviewOtpCode('');
    setPreviewMagicUrl('');
    setSubmitting(true);
    try {
      const res = await api.emailOtpRequest(email.trim(), turnstileToken);
      setOtpSent(true);
      setInfoMessage(res.message);
      if (res.previewOtpCode) setPreviewOtpCode(res.previewOtpCode);
      if (res.previewMagicUrl) setPreviewMagicUrl(res.previewMagicUrl);
      setTurnstileReset((n) => n + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send sign-in code.');
      setTurnstileReset((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpVerify = async () => {
    setError('');
    setSubmitting(true);
    try {
      const res = await api.emailOtpVerify({ email: email.trim(), code: otpCode.trim() });
      setSessionUser(res.user);
      toast.push('Signed in successfully.', 'ok');
      onNavigate('/recommendations');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setPreviewResetUrl('');

    if (isLogin && loginMethod === 'otp') {
      if (otpSent) {
        await handleOtpVerify();
      } else {
        await handleOtpRequest();
      }
      return;
    }

    if (isForgot) {
      setSubmitting(true);
      try {
        const res = await api.forgotPassword(email.trim(), turnstileToken);
        setInfoMessage(res.message);
        if (res.previewResetUrl) setPreviewResetUrl(res.previewResetUrl);
        setTurnstileReset((n) => n + 1);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not request reset link.');
        setTurnstileReset((n) => n + 1);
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
      if (!acceptedTerms) {
        setError('Please accept the Privacy Policy and Terms of Service to create an account.');
        return;
      }
      if (!confirmedAdult) {
        setError('Please confirm that you are at least 18 years old.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isSignup) {
        const res = await signup(name.trim(), email.trim(), password, {
          turnstileToken,
          acceptedTerms,
          confirmedAdult,
        });
        toast.push('Account created. Please check your inbox to verify your email.', 'ok');
        if (res.previewVerifyUrl) {
          openSpaUrl(res.previewVerifyUrl);
          return;
        }
      } else {
        await login(email.trim(), password);
        toast.push('Signed in successfully.', 'ok');
      }
      onNavigate('/recommendations');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setTurnstileReset((n) => n + 1);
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

  const openSpaUrl = (url: string) => {
    if (!url) return;
    window.history.pushState({}, '', url);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  if (isMagic) {
    return (
      <div className="max-w-md mx-auto px-5 py-16">
        <div className="rounded-lg border border-line bg-surface p-7 md:p-8 text-center">
          <div className="mb-5 flex justify-center">
            <BrandLogo
              variant="full"
              alt="BabaFintek Research — Insight. Precision. Growth."
              className="h-16"
            />
          </div>
          <h1 className="font-display text-2xl font-medium text-ink">
            {magicStatus === 'verifying' ? 'Signing you in...' : 'Link expired or invalid'}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {magicStatus === 'verifying'
              ? 'Verifying your one-click email sign-in link.'
              : error || 'Please request a fresh email code or magic link.'}
          </p>
          {magicStatus === 'verifying' ? (
            <div className="mt-6 h-2 w-40 mx-auto rounded-full bg-surface-alt animate-pulse" />
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="mt-6 w-full py-2.5 px-4 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors cursor-pointer"
            >
              Back to sign in
            </button>
          )}
        </div>
      </div>
    );
  }

  if (isVerify) {
    return (
      <div className="max-w-md mx-auto px-5 py-16">
        <div className="rounded-lg border border-line bg-surface p-7 md:p-8 text-center">
          <div className="mb-5 flex justify-center">
            <BrandLogo
              variant="full"
              alt="BabaFintek Research — Insight. Precision. Growth."
              className="h-16"
            />
          </div>
          <h1 className="font-display text-2xl font-medium text-ink">
            {verifyStatus === 'verifying'
              ? 'Verifying your email...'
              : verifyStatus === 'ok'
                ? 'Email verified'
                : 'Verification failed'}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {verifyStatus === 'verifying'
              ? 'Confirming your email address with BabaFintek Research.'
              : verifyStatus === 'ok'
                ? infoMessage || 'Your email address has been verified.'
                : error || 'This verification link is invalid, expired, or already used.'}
          </p>
          {verifyStatus === 'verifying' ? (
            <div className="mt-6 h-2 w-40 mx-auto rounded-full bg-surface-alt animate-pulse" />
          ) : (
            <button
              type="button"
              onClick={() => onNavigate(verifyStatus === 'ok' ? '/recommendations' : '/login')}
              className="mt-6 w-full py-2.5 px-4 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors cursor-pointer"
            >
              {verifyStatus === 'ok' ? 'Continue to ideas' : 'Back to sign in'}
            </button>
          )}
        </div>
      </div>
    );
  }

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
        : 'Sign in with password, one-click email code, passkey, or any enabled provider.';

  return (
    <div className="max-w-5xl mx-auto px-5 md:px-8 py-10 md:py-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-xl overflow-hidden border border-line bg-surface">
        {/* Desktop brand showcase panel matching babafintek-full-dark (#0C1C2B) seamlessly */}
        <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between p-10 bg-[#0C1C2B] text-white">
          <div className="pt-4">
            <BrandLogo
              variant="full-dark"
              alt="BabaFintek Research — Insight. Precision. Growth."
              className="w-full max-w-[300px] h-auto"
            />
          </div>

          <div className="space-y-6 my-10">
            <p className="font-display text-2xl font-medium leading-snug text-white">
              Disciplined equity ideas built around clear risk boundaries.
            </p>
            <div className="divide-y divide-white/10 border-t border-b border-white/10 text-sm">
              <div className="py-3.5 flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#20C997] tabular-nums">01</span>
                <span className="text-slate-200">Defined buy range for every published idea</span>
              </div>
              <div className="py-3.5 flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#20C997] tabular-nums">02</span>
                <span className="text-slate-200">Pre-committed target, stop loss, and horizon</span>
              </div>
              <div className="py-3.5 flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#20C997] tabular-nums">03</span>
                <span className="text-slate-200">Transparent archive with success and failure tracking</span>
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-slate-400">
            For education and research only. Not SEBI, SEC, or BaFin registered investment advice.
          </p>
        </aside>

        {/* Right form panel */}
        <div className="lg:col-span-7 p-7 sm:p-10 md:p-12">
          <div className="lg:hidden mb-6 flex justify-center">
            <BrandLogo
              variant="full"
              alt="BabaFintek Research — Insight. Precision. Growth."
              className="h-16"
            />
          </div>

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
              <div className="space-y-2 min-w-0">
                <p>{infoMessage}</p>
                {previewResetUrl && (
                  <div className="pt-2 border-t border-up/20">
                    <p className="text-xs text-muted mb-2">
                      Local preview mode: test the reset link directly:
                    </p>
                    <button
                      type="button"
                      onClick={() => openSpaUrl(previewResetUrl)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Open reset password link</span>
                    </button>
                  </div>
                )}
                {(previewOtpCode || previewMagicUrl) && (
                  <div className="pt-2 border-t border-up/20 space-y-2">
                    <p className="text-xs text-muted">
                      Local preview mode (no email service needed here):
                    </p>
                    {previewOtpCode && (
                      <p className="text-xs text-ink">
                        Your 6-digit code:{' '}
                        <span className="font-mono font-semibold tracking-widest text-accent">
                          {previewOtpCode}
                        </span>
                      </p>
                    )}
                    {previewMagicUrl && (
                      <button
                        type="button"
                        onClick={() => openSpaUrl(previewMagicUrl)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors cursor-pointer"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Open one-click magic link</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {((isForgot && !passwordResetEnabled) || (isLogin && loginMethod === 'otp' && !emailOtpEnabled)) &&
          !previewMode && (
            <div className="mt-5 rounded-md border border-warn/30 bg-warn-soft px-3.5 py-2.5 text-xs text-ink leading-relaxed">
              Email delivery is not set up on this deployment yet. You can sign in using your email
              and password or a passkey.
            </div>
          )}

        {/* Social OAuth & Passkey buttons */}
        {(isLogin || isSignup) && (hasAnySocial || (isLogin && webAuthnReady)) && (
          <>
            <div className="mt-6 space-y-2.5">
              {googleEnabled && (
                <a
                  href="/auth/google"
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-md border border-line bg-surface hover:bg-surface-alt text-sm font-medium text-ink transition-colors"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  <span>Continue with Google</span>
                </a>
              )}

              {microsoftEnabled && (
                <a
                  href="/auth/microsoft"
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-md border border-line bg-surface hover:bg-surface-alt text-sm font-medium text-ink transition-colors"
                >
                  <svg className="w-4 h-4" viewBox="0 0 21 21" aria-hidden="true">
                    <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                    <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                    <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                    <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
                  </svg>
                  <span>Continue with Microsoft</span>
                </a>
              )}

              {appleEnabled && (
                <a
                  href="/auth/apple"
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-md border border-line bg-surface hover:bg-surface-alt text-sm font-medium text-ink transition-colors"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                  </svg>
                  <span>Continue with Apple</span>
                </a>
              )}

              {isLogin && webAuthnReady && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handlePasskeySignIn()}
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-md border border-line bg-surface hover:bg-surface-alt text-sm font-medium text-ink transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <Fingerprint className="w-4 h-4 text-accent" />
                  <span>Sign in with Passkey</span>
                </button>
              )}
            </div>

            <div className="my-5 flex items-center gap-3 text-xs text-muted">
              <div className="flex-1 border-t border-line" />
              <span>or use email</span>
              <div className="flex-1 border-t border-line" />
            </div>
          </>
        )}

        {/* Mode switch between Password and Passwordless Magic Link / 6-digit Email OTP */}
        {isLogin && (emailOtpEnabled || previewMode) && (
          <div
            className="mb-4 grid grid-cols-2 rounded-md border border-line bg-surface-alt p-1"
            role="tablist"
            aria-label="Email sign-in method"
          >
            <button
              type="button"
              role="tab"
              aria-selected={loginMethod === 'password'}
              onClick={() => {
                setLoginMethod('password');
                setError('');
                setInfoMessage('');
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                loginMethod === 'password'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Password</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={loginMethod === 'otp'}
              onClick={() => {
                setLoginMethod('otp');
                setError('');
                setInfoMessage('');
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                loginMethod === 'otp'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Email code / link</span>
            </button>
          </div>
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
            className={!isForgot && !isReset && (hasAnySocial || isLogin) ? 'space-y-4' : 'mt-6 space-y-4'}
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
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (isLogin && loginMethod === 'otp' && otpSent) setOtpSent(false);
                  }}
                  placeholder="name@gmx.de, t-online.de, or gmail.com"
                  autoComplete="email"
                  className="w-full px-3 py-2 text-sm rounded-md border border-line bg-canvas text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
                />
              </div>
            )}

            {isLogin && loginMethod === 'otp' && otpSent && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-otp" className="block text-xs font-semibold text-ink">
                    6-digit code
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleOtpRequest()}
                    className="text-xs font-medium text-accent hover:underline cursor-pointer"
                  >
                    Resend code
                  </button>
                </div>
                <input
                  id="auth-otp"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  autoComplete="one-time-code"
                  className="w-full px-3 py-2 text-sm font-mono tracking-[0.25em] rounded-md border border-line bg-canvas text-ink placeholder:text-muted placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent"
                />
              </div>
            )}

            {!isForgot && !(isLogin && loginMethod === 'otp') && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-semibold text-ink">
                    {isReset ? 'New password' : 'Password'}
                  </label>
                  {isLogin && (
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

            {isSignup && (
              <div className="space-y-2.5 pt-1">
                <label className="flex items-start gap-2.5 text-xs text-muted leading-relaxed cursor-pointer">
                  <input
                    id="auth-accept-terms"
                    type="checkbox"
                    required
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-line accent-accent shrink-0"
                  />
                  <span>
                    I have read and agree to the{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('/privacy')}
                      className="font-semibold text-accent hover:underline cursor-pointer"
                    >
                      Privacy Policy
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('/terms')}
                      className="font-semibold text-accent hover:underline cursor-pointer"
                    >
                      Terms of Service
                    </button>
                    .
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-muted leading-relaxed cursor-pointer">
                  <input
                    id="auth-confirm-adult"
                    type="checkbox"
                    required
                    checked={confirmedAdult}
                    onChange={(e) => setConfirmedAdult(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-line accent-accent shrink-0"
                  />
                  <span>I confirm that I am at least 18 years old.</span>
                </label>

                <p className="text-[11px] text-muted pl-6">
                  No spam. We never sell or share your email.
                </p>
              </div>
            )}

            {(isSignup || isForgot || (isLogin && loginMethod === 'otp' && !otpSent)) && (
              <TurnstileWidget
                siteKey={turnstileSiteKey}
                resetSignal={turnstileReset}
                onToken={handleTurnstileToken}
              />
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
                      : loginMethod === 'otp'
                        ? otpSent
                          ? 'Verify code & sign in'
                          : 'Send code & magic link'
                        : 'Sign in'}
            </button>
          </form>
        )}

        {/* Preview-only convenience controls (never present on Cloudflare production Worker) */}
        {previewMode && (isLogin || isSignup) && (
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

        {(isLogin || isSignup) && (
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
    </div>
  );
}
