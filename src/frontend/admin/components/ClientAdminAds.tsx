import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Pause, Play, RefreshCw, Search, Send, Archive, X } from 'lucide-react';
import {
  listCollectionDocs,
  updateAdvertisementStatus,
} from '../../../shared/lib/firestore-db';
import { formatFirestoreUserMessage } from '../../../shared/lib/firebase';
import { apiRequest, formatDateTime, formatMoney } from '../../../shared/lib/api-client';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  SuccessBanner,
} from '../../../shared/components/StateViews';

type AdActionStatus =
  | 'approved'
  | 'rejected'
  | 'published'
  | 'paused'
  | 'completed'
  | 'archived';

const STATUS_OPTIONS = [
  { id: 'all', label: 'Barchasi' },
  { id: 'pending', label: 'Kutilmoqda' },
  { id: 'submitted', label: 'Yuborilgan' },
  { id: 'approved', label: 'Tasdiqlangan' },
  { id: 'published', label: 'Joylangan' },
  { id: 'paused', label: 'To‘xtatilgan' },
  { id: 'rejected', label: 'Rad etilgan' },
  { id: 'completed', label: 'Yakunlangan' },
  { id: 'archived', label: 'Arxiv' },
];

const STATUS_LABEL_MAP: Record<string, string> = Object.fromEntries(
  STATUS_OPTIONS.map((o) => [o.id, o.label]),
);

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300',
  submitted: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300',
  approved: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300',
  published: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
  completed: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
  rejected: 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300',
  paused: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  archived: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
};

export function ClientAdminAds({ adminChatId }: { adminChatId?: number }) {
  const [ads, setAds] = useState<Array<Record<string, unknown>>>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadAds = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (adminChatId) {
        const res = await apiRequest<{ items: Array<Record<string, unknown>> }>(
          '/api/admin/panel/advertisements',
          { headers: { 'x-admin-chat-id': String(adminChatId) } },
        );
        setAds(res.items);
      } else {
        const list = await listCollectionDocs('advertisements', 150);
        setAds(
          list.sort((a, b) =>
            String(b.updatedAt ?? b.createdAt ?? '').localeCompare(
              String(a.updatedAt ?? a.createdAt ?? ''),
            ),
          ),
        );
      }
    } catch (err) {
      setError(adminChatId ? (err instanceof Error ? err.message : 'E’lonlarni yuklab bo‘lmadi.') : formatFirestoreUserMessage(err));
    } finally {
      setLoading(false);
    }
  }, [adminChatId]);

  useEffect(() => {
    void loadAds();
  }, [loadAds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ads.filter((ad) => {
      const st = String(ad.status ?? 'draft');
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (!q) return true;
      const haystack = [ad.title, ad.bodyText, ad.text, ad.description, ad.id, ad.ownerId, ad.userId]
        .map((v) => String(v ?? '').toLowerCase())
        .join(' ');
      return haystack.includes(q);
    });
  }, [ads, statusFilter, search]);

  const handleStatusChange = async (adId: string, nextStatus: AdActionStatus) => {
    setBusyId(adId);
    setError(null);
    setSuccess(null);
    try {
      if (adminChatId) {
        await apiRequest(`/api/admin/panel/advertisements/${encodeURIComponent(adId)}/status`, {
          method: 'PATCH',
          headers: { 'x-admin-chat-id': String(adminChatId) },
          body: JSON.stringify({ status: nextStatus }),
        });
      } else {
        await updateAdvertisementStatus(adId, nextStatus);
      }
      setAds((prev) =>
        prev.map((a) =>
          String(a.id) === adId
            ? { ...a, status: nextStatus, updatedAt: new Date().toISOString() }
            : a,
        ),
      );
      setSuccess(`E’lon holati «${STATUS_LABEL_MAP[nextStatus] ?? nextStatus}» ga o‘zgartirildi.`);
    } catch (err) {
      setError(adminChatId ? (err instanceof Error ? err.message : 'Holatni o‘zgartirib bo‘lmadi.') : formatFirestoreUserMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            E’lonlar boshqaruvi
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Mijozlar yuborgan reklamalarni ko‘rish, tasdiqlash, rad etish va joylash
          </p>
        </div>
        <button
          type="button"
          onClick={loadAds}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Yangilash
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadAds} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Sarlavha, matn yoki ID bo‘yicha qidirish…"
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Holat bo‘yicha filtrlash"
          className="h-10 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingRows count={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="E’lonlar topilmadi"
          description="Qidiruv yoki filtr shartlarini o‘zgartirib ko‘ring."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((ad) => {
            const id = String(ad.id ?? '');
            const status = String(ad.status ?? 'draft');
            const title = String(ad.title ?? 'Nomsiz e’lon');
            const body = String(ad.bodyText ?? ad.text ?? ad.description ?? ad.content ?? '');
            const amount = Number(ad.budgetAmount ?? ad.priceAmount ?? ad.totalAmount ?? 0);
            const currency = String(ad.currency ?? 'UZS');
            const isBusy = busyId === id;

            return (
              <article
                key={id}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {title}
                      </h3>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                          STATUS_BADGE[status] ?? 'bg-slate-100 dark:bg-slate-800 text-slate-600'
                        }`}
                      >
                        {STATUS_LABEL_MAP[status] ?? status}
                      </span>
                    </div>
                    {body && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {body}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {amount > 0 ? `${formatMoney(amount, currency)} · ` : ''}
                      Yangilangan: {formatDateTime(String(ad.updatedAt ?? ad.createdAt ?? ''))}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {status !== 'approved' && status !== 'published' && status !== 'completed' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(id, 'approved')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Tasdiqlash
                      </button>
                    )}
                    {status !== 'published' && status !== 'completed' && status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(id, 'published')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Joylash
                      </button>
                    )}
                    {status === 'published' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(id, 'paused')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        To‘xtatish
                      </button>
                    )}
                    {status === 'paused' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(id, 'published')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Davom ettirish
                      </button>
                    )}
                    {status !== 'rejected' && status !== 'completed' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(id, 'rejected')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        Rad etish
                      </button>
                    )}
                    {status !== 'archived' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(id, 'archived')}
                        title="Arxivlash"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
