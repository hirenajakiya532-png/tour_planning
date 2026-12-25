import { getDemoCatalogFallback } from './demoData';

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

function getCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, message: string, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function ensureCsrfCookie(): Promise<string> {
  let token = getCookie('tourify_csrf');
  if (!token) {
    await fetch(`${BASE}/health`, { credentials: 'include' });
    token = getCookie('tourify_csrf');
  }
  return token || '';
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = await ensureCsrfCookie();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...options,
      method,
      headers,
      credentials: 'include',
    });
  } catch (err) {
    if (method === 'GET') {
      const demo = getDemoCatalogFallback(path);
      if (demo !== null) return demo as T;
    }
    throw err;
  }

  const text = await res.text();
  let data: unknown = null;
  let isJson = false;
  try {
    data = text ? JSON.parse(text) : null;
    isJson = true;
  } catch {
    data = text;
  }

  // Fallback for read-only public catalog GETs when deployed on Vercel without a live backend API yet
  if (method === 'GET' && (!res.ok || !isJson)) {
    const demo = getDemoCatalogFallback(path);
    if (demo !== null) return demo as T;
  }

  if (!res.ok) {
    const errBody = (data as { error?: { message?: string; code?: string; details?: unknown } })?.error;
    const isBackendUnreachable =
      !isJson && [404, 502, 503, 504].includes(res.status);
    throw new ApiError(
      res.status,
      errBody?.message ||
        (isBackendUnreachable
          ? 'Backend API is not connected yet. Deploy the server on Render and set the live backend URL in Vercel / vercel.json.'
          : `Request failed (${res.status})`),
      errBody?.code || (isBackendUnreachable ? 'BACKEND_NOT_CONNECTED' : 'API_ERROR'),
      errBody?.details
    );
  }

  return data as T;
}

export const api = {
  get: <T>(path: string) => apiRequest<T>(path),
  post: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: 'DELETE' }),
};
