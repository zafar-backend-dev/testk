import { getCurrentIdToken } from './firebase-auth';
import { getTelegramChatId, getTelegramInitData } from './telegram-webapp';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    code = 'API_ERROR',
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RequestOptions extends RequestInit {
  token?: string | null;
  idempotencyKey?: string;
  expectedRevision?: number;
  onUnauthorized?: () => void;
}

// Strictly in-memory Super Admin one-time session token (never localStorage or sessionStorage)
let superAdminSessionToken: string | null = null;

export function setSuperAdminSessionToken(token: string | null): void {
  superAdminSessionToken = token && token.trim().length > 0 ? token.trim() : null;
}

export function getSuperAdminSessionToken(): string | null {
  return superAdminSessionToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'ADPlatform');

  const token = options.token !== undefined ? options.token : await getCurrentIdToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (superAdminSessionToken) {
    headers.set('X-Super-Admin-Key', superAdminSessionToken);
  }

  const initData = getTelegramInitData();
  if (initData) {
    headers.set('X-Telegram-Init-Data', initData);
  }

  const chatId = getTelegramChatId();
  if (chatId !== null) {
    headers.set('X-Telegram-Chat-Id', String(chatId));
  }

  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  if (typeof options.expectedRevision === 'number') {
    headers.set('If-Match-Revision', String(options.expectedRevision));
  }

  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && options.onUnauthorized) {
    options.onUnauthorized();
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errPayload = data as {
      error?: { code?: string; message?: string; details?: Record<string, unknown> };
    } | null;
    throw new ApiError(
      errPayload?.error?.message || `So‘rov xatolik bilan tugadi (${res.status})`,
      res.status,
      errPayload?.error?.code || 'HTTP_ERROR',
      errPayload?.error?.details,
    );
  }

  return data as T;
}

export function formatBytes(bytes: number | string | undefined): string {
  const num = typeof bytes === 'string' ? Number(bytes) : bytes ?? 0;
  if (!Number.isFinite(num) || num <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(num) / Math.log(1024)), units.length - 1);
  return `${(num / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('uz-UZ', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatMoney(amount: number, currency = 'UZS'): string {
  return `${new Intl.NumberFormat('uz-UZ').format(amount)} ${currency}`;
}
