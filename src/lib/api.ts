import type { ChartResponse, Recommendation, RecommendationInput, User } from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON body
  }
  if (!res.ok) {
    if (res.status === 401 && unauthorizedHandler && !url.startsWith('/api/auth/')) {
      unauthorizedHandler();
    }
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export type AuthCapabilities = {
  user: User | null;
  googleEnabled: boolean;
  microsoftEnabled: boolean;
  appleEnabled: boolean;
  passwordResetEnabled: boolean;
  emailOtpEnabled: boolean;
  emailProvider: 'resend' | null;
  turnstileSiteKey: string | null;
  previewMode: boolean;
};

export const api = {
  me: () => request<AuthCapabilities>('/api/auth/me'),

  login: (email: string, password: string) =>
    request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  signup: (name: string, email: string, password: string, turnstileToken?: string) =>
    request<{ user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, turnstileToken }),
    }),

  forgotPassword: (email: string, turnstileToken?: string) =>
    request<{ ok: boolean; message: string; previewResetUrl?: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email, turnstileToken }),
    }),

  resetStatus: (token: string) =>
    request<{ valid: boolean; reason?: 'invalid' | 'used' | 'expired' }>(
      `/api/auth/reset-status?token=${encodeURIComponent(token)}`
    ),

  resetPassword: (token: string, password: string) =>
    request<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }),

  emailOtpRequest: (email: string, turnstileToken?: string) =>
    request<{
      ok: boolean;
      message: string;
      previewOtpCode?: string;
      previewMagicUrl?: string;
    }>('/api/auth/email-otp/request', {
      method: 'POST',
      body: JSON.stringify({ email, turnstileToken }),
    }),

  emailOtpVerify: (payload: { email?: string; code?: string; token?: string }) =>
    request<{ user: User }>('/api/auth/email-otp/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listPasskeys: () =>
    request<{ passkeys: { id: string; device_name: string; created_at: string; last_used_at: string | null }[] }>(
      '/api/auth/passkeys'
    ),

  deletePasskey: (id: string) =>
    request<{ ok: boolean }>(`/api/auth/passkeys/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  passkeyRegisterOptions: () =>
    request<any>('/api/auth/passkey/register/options', { method: 'POST', body: JSON.stringify({}) }),

  passkeyRegisterVerify: (payload: any) =>
    request<{ ok: boolean; passkey: { id: string; device_name: string; created_at: string } }>(
      '/api/auth/passkey/register/verify',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  passkeyLoginOptions: (email?: string) =>
    request<any>('/api/auth/passkey/login/options', {
      method: 'POST',
      body: JSON.stringify({ email: email || '' }),
    }),

  passkeyLoginVerify: (payload: any) =>
    request<{ user: User }>('/api/auth/passkey/login/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  previewLogin: (role: 'admin' | 'member') =>
    request<{ user: User }>('/api/auth/preview-login', {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  recommendations: () => request<{ rows: Recommendation[] }>('/api/recommendations'),

  history: () => request<{ rows: Recommendation[] }>('/api/history'),

  chart: (symbol: string, exchange: string, range = '6mo') =>
    request<ChartResponse>(
      `/api/chart?symbol=${encodeURIComponent(symbol)}&exchange=${encodeURIComponent(exchange)}&range=${encodeURIComponent(range)}`
    ),

  ltp: (symbol: string, exchange: string) =>
    request<{ symbol: string; exchange: string; price: number; currency: string; source: string }>(
      `/api/ltp?symbol=${encodeURIComponent(symbol)}&exchange=${encodeURIComponent(exchange)}`
    ),

  saveRecommendation: (payload: RecommendationInput) =>
    request<{ recommendation: Recommendation; message: string }>('/api/admin/recommendations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminAction: (id: string, body: { act: string; ltp?: string | number; value?: string }) =>
    request<{ recommendation?: Recommendation; ok?: boolean; message: string }>(
      `/api/admin/recommendations/${encodeURIComponent(id)}/action`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  refreshAll: () =>
    request<{
      summary: { updated: number; archived: number; classified: number; failed: number };
      message: string;
    }>('/api/admin/refresh', { method: 'POST' }),
};
