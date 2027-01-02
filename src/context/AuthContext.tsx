import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler } from '../lib/api';
import type { User } from '../types';

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  googleEnabled: boolean;
  microsoftEnabled: boolean;
  appleEnabled: boolean;
  passwordResetEnabled: boolean;
  emailOtpEnabled: boolean;
  emailProvider: 'resend' | null;
  turnstileSiteKey: string | null;
  previewMode: boolean;
  refresh: () => Promise<void>;
  setSessionUser: (user: User | null) => void;
  login: (email: string, password: string) => Promise<User>;
  signup: (
    name: string,
    email: string,
    password: string,
    options?: { turnstileToken?: string; acceptedTerms?: boolean; confirmedAdult?: boolean }
  ) => Promise<{ user: User; previewVerifyUrl?: string }>;
  previewLogin: (role: 'admin' | 'member') => Promise<User>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [microsoftEnabled, setMicrosoftEnabled] = useState(false);
  const [appleEnabled, setAppleEnabled] = useState(false);
  const [passwordResetEnabled, setPasswordResetEnabled] = useState(false);
  const [emailOtpEnabled, setEmailOtpEnabled] = useState(false);
  const [emailProvider, setEmailProvider] = useState<'resend' | null>(null);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await api.me();
      setUser(data.user);
      setGoogleEnabled(Boolean(data.googleEnabled));
      setMicrosoftEnabled(Boolean(data.microsoftEnabled));
      setAppleEnabled(Boolean(data.appleEnabled));
      setPasswordResetEnabled(Boolean(data.passwordResetEnabled));
      setEmailOtpEnabled(Boolean(data.emailOtpEnabled));
      setEmailProvider(data.emailProvider || null);
      setTurnstileSiteKey(data.turnstileSiteKey || null);
      setPreviewMode(Boolean(data.previewMode));
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
    });
    void refresh();
    return () => setUnauthorizedHandler(null);
  }, [refresh]);

  const login = async (email: string, password: string) => {
    const res = await api.login(email, password);
    setUser(res.user);
    return res.user;
  };

  const signup = async (
    name: string,
    email: string,
    password: string,
    options?: { turnstileToken?: string; acceptedTerms?: boolean; confirmedAdult?: boolean }
  ) => {
    const res = await api.signup(name, email, password, options);
    setUser(res.user);
    return res;
  };

  const previewLogin = async (role: 'admin' | 'member') => {
    const res = await api.previewLogin(role);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    await api.logout();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        googleEnabled,
        microsoftEnabled,
        appleEnabled,
        passwordResetEnabled,
        emailOtpEnabled,
        emailProvider,
        turnstileSiteKey,
        previewMode,
        refresh,
        setSessionUser: setUser,
        login,
        signup,
        previewLogin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
