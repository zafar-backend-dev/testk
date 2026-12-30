import { useCallback, useEffect, useState } from 'react';
import { CheckCheck, Trash2 } from 'lucide-react';
import { formatShortDate } from '../../../shared/types/client-admin';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  EmptyCard,
  FilterStrip,
  PageHeader,
  SkeletonCards,
} from '../components/mobile/MobileUI';

export function NotificationsPage({
  ctx,
  onUnreadChange,
}: {
  ctx: ClientAdminApiCtx;
  onUnreadChange?: (count: number) => void;
}) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [filter, setFilter] = useState<'all' | 'new_ad' | 'new_customer' | 'new_payment' | 'publish_error' | 'support'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<{ items: Array<Record<string, unknown>> }>(
        '/notifications',
        ctx,
      );
      setItems(res.items);
      onUnreadChange?.(res.items.filter((i) => !i.isRead).length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bildirishnomalarni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const markAllRead = async () => {
    try {
      await clientAdminRequest('/notifications/read-all', ctx, { method: 'POST' });
      const next = items.map((i) => ({ ...i, isRead: true }));
      setItems(next);
      onUnreadChange?.(0);
      setSuccess('Barcha bildirishnomalar o‘qilgan deb belgilandi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Amalni bajarib bo‘lmadi.');
    }
  };

  const markRead = async (id: string) => {
    try {
      await clientAdminRequest(`/notifications/${encodeURIComponent(id)}/read`, ctx, { method: 'PATCH' });
      const next = items.map((i) => (String(i.id) === id ? { ...i, isRead: true } : i));
      setItems(next);
      onUnreadChange?.(next.filter((i) => !i.isRead).length);
    } catch {
      // Ignore
    }
  };

  const remove = async (id: string) => {
    try {
      await clientAdminRequest(`/notifications/${encodeURIComponent(id)}`, ctx, { method: 'DELETE' });
      const next = items.filter((i) => String(i.id) !== id);
      setItems(next);
      onUnreadChange?.(next.filter((i) => !i.isRead).length);
    } catch {
      // Ignore
    }
  };

  const filtered = items.filter((i) => (filter === 'all' ? true : String(i.type) === filter));
  const unreadCount = items.filter((i) => !i.isRead).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Bildirishnomalar"
        subtitle={`O‘qilmagan: ${unreadCount} ta`}
        action={
          unreadCount > 0 ? (
            <button
              type="button"
              onClick={markAllRead}
              className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium inline-flex items-center gap-1"
            >
              <CheckCheck className="w-4 h-4 text-blue-600" />
              Barchasi
            </button>
          ) : undefined
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <FilterStrip
        items={[
          { id: 'all', label: 'Barchasi', count: items.length },
          { id: 'new_ad', label: 'E’lonlar' },
          { id: 'new_customer', label: 'Mijozlar' },
          { id: 'new_payment', label: 'To‘lovlar' },
          { id: 'publish_error', label: 'Nashr xatosi' },
          { id: 'support', label: 'Murojaatlar' },
        ]}
        active={filter}
        onChange={setFilter}
      />

      {loading ? (
        <SkeletonCards count={3} />
      ) : filtered.length === 0 ? (
        <EmptyCard title="Bildirishnomalar yo‘q" description="Yangi hodisalar shu yerda paydo bo‘ladi." />
      ) : (
        <div className="space-y-2">
          {filtered.map((n) => {
            const read = Boolean(n.isRead);
            return (
              <div
                key={String(n.id)}
                className={`rounded-2xl border p-3.5 space-y-1.5 text-xs ${
                  read
                    ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    : 'bg-blue-50/50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => !read && markRead(String(n.id))}
                    className="text-left min-w-0 flex-1"
                  >
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {String(n.title)}
                    </p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">{String(n.message)}</p>
                    <p className="text-slate-400 tabular-nums mt-1">{formatShortDate(n.createdAt)}</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(String(n.id))}
                    aria-label="O‘chirish"
                    className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
