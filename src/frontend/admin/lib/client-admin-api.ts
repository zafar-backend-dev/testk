import { apiRequest } from '../../../shared/lib/api-client';
import { getTelegramInitData } from '../../../shared/lib/telegram-webapp';

export interface ClientAdminApiCtx {
  adminChatId?: number;
  onUnauthorized?: () => void;
}

export function clientAdminHeaders(adminChatId?: number): Record<string, string> {
  const headers: Record<string, string> = {};
  if (adminChatId) {
    headers['x-admin-chat-id'] = String(adminChatId);
  }
  const initData = getTelegramInitData();
  if (initData) {
    headers['x-telegram-init-data'] = initData;
  }
  return headers;
}

export async function clientAdminRequest<T>(
  path: string,
  ctx: ClientAdminApiCtx,
  init: RequestInit = {},
): Promise<T> {
  const extraHeaders = clientAdminHeaders(ctx.adminChatId);
  const mergedHeaders: Record<string, string> = {
    ...extraHeaders,
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };
  return apiRequest<T>(`/api/admin/panel${path}`, {
    ...init,
    headers: mergedHeaders,
    onUnauthorized: ctx.onUnauthorized,
  });
}

export async function downloadAnalyticsCsv(
  period: 'daily' | 'weekly' | 'monthly' | 'yearly',
  ctx: ClientAdminApiCtx,
): Promise<void> {
  const res = await fetch(`/api/admin/panel/analytics/export?period=${encodeURIComponent(period)}`, {
    method: 'GET',
    headers: clientAdminHeaders(ctx.adminChatId),
  });
  if (!res.ok) {
    throw new Error('Hisobotni yuklab olishda xatolik yuz berdi.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ad-platform-hisobot-${period}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
