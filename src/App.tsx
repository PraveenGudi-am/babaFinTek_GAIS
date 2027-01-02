import { useCallback, useEffect, useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout, type RoutePath } from './components/Layout';
import { NewYearGreeting } from './components/NewYearGreeting';
import { HomePage } from './pages/HomePage';
import { AuthPage } from './pages/AuthPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { HistoryPage } from './pages/HistoryPage';
import { ChecklistPage } from './pages/ChecklistPage';
import { AdminPage } from './pages/AdminPage';
import { LegalPage } from './pages/LegalPage';

function normalizePath(raw: string): RoutePath {
  const clean = raw.replace(/\/+$/, '') || '/';
  if (
    clean === '/' ||
    clean === '/recommendations' ||
    clean === '/history' ||
    clean === '/checklist' ||
    clean === '/admin' ||
    clean === '/login' ||
    clean === '/signup' ||
    clean === '/forgot-password' ||
    clean === '/reset-password' ||
    clean === '/magic-login' ||
    clean === '/verify-email' ||
    clean === '/privacy' ||
    clean === '/terms' ||
    clean === '/imprint'
  ) {
    return clean;
  }
  return '/';
}

function AppRouter() {
  const { user, loading } = useAuth();
  const [path, setPath] = useState<RoutePath>(() => normalizePath(window.location.pathname));
  const [urlError, setUrlError] = useState(() => new URLSearchParams(window.location.search).get('err') || '');
  const [tokenParam, setTokenParam] = useState(
    () => new URLSearchParams(window.location.search).get('token') || ''
  );

  const navigate = useCallback((next: RoutePath) => {
    setUrlError('');
    setTokenParam('');
    if (window.location.pathname !== next || window.location.search) {
      window.history.pushState({}, '', next);
    }
    setPath(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => {
      setPath(normalizePath(window.location.pathname));
      const params = new URLSearchParams(window.location.search);
      setUrlError(params.get('err') || '');
      setTokenParam(params.get('token') || '');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  let content;
  if (loading && (path === '/recommendations' || path === '/history' || path === '/admin')) {
    content = (
      <div className="max-w-7xl mx-auto px-5 md:px-8 py-16">
        <div className="h-8 w-64 rounded bg-surface-alt animate-pulse" />
        <div className="mt-6 h-40 rounded-lg bg-surface-alt animate-pulse" />
      </div>
    );
  } else if (path === '/recommendations') {
    content = user ? (
      <RecommendationsPage />
    ) : (
      <AuthPage mode="login" initialError="Sign in to view active ideas." onNavigate={navigate} />
    );
  } else if (path === '/history') {
    content = user ? (
      <HistoryPage />
    ) : (
      <AuthPage mode="login" initialError="Sign in to view history." onNavigate={navigate} />
    );
  } else if (path === '/checklist') {
    content = <ChecklistPage onNavigate={navigate} />;
  } else if (path === '/admin') {
    if (!user) {
      content = <AuthPage mode="login" initialError="Sign in to access the admin console." onNavigate={navigate} />;
    } else if (!user.is_admin) {
      content = (
        <div className="max-w-xl mx-auto px-5 py-20 text-center">
          <h1 className="font-display text-3xl font-medium text-ink">Not authorised</h1>
          <p className="mt-3 text-sm text-muted">
            This area is restricted to administrators. Signed in as {user.email}.
          </p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-6 px-4 py-2 text-sm font-medium rounded-md border border-line bg-surface hover:bg-surface-alt text-ink cursor-pointer"
          >
            Back to home
          </button>
        </div>
      );
    } else {
      content = <AdminPage />;
    }
  } else if (path === '/forgot-password') {
    content = <AuthPage mode="forgot" onNavigate={navigate} />;
  } else if (path === '/reset-password') {
    content = <AuthPage mode="reset" resetToken={tokenParam} onNavigate={navigate} />;
  } else if (path === '/magic-login') {
    content = <AuthPage mode="magic" magicToken={tokenParam} onNavigate={navigate} />;
  } else if (path === '/verify-email') {
    content = <AuthPage mode="verify" verifyToken={tokenParam} onNavigate={navigate} />;
  } else if (path === '/privacy') {
    content = <LegalPage doc="privacy" onNavigate={navigate} />;
  } else if (path === '/terms') {
    content = <LegalPage doc="terms" onNavigate={navigate} />;
  } else if (path === '/imprint') {
    content = <LegalPage doc="imprint" onNavigate={navigate} />;
  } else if (path === '/login') {
    content = user ? (
      <RecommendationsPage />
    ) : (
      <AuthPage mode="login" initialError={urlError} onNavigate={navigate} />
    );
  } else if (path === '/signup') {
    content = user ? (
      <RecommendationsPage />
    ) : (
      <AuthPage mode="signup" initialError={urlError} onNavigate={navigate} />
    );
  } else {
    content = <HomePage onNavigate={navigate} />;
  }

  return (
    <Layout currentPath={path} onNavigate={navigate}>
      {content}
    </Layout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <NewYearGreeting />
          <AppRouter />
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
