import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Image,
  Megaphone,
  Radio,
  RefreshCw,
  Users,
  Wallet,
} from 'lucide-react';
import { getCollectionCounts, listCollectionDocs } from '../../../shared/lib/firestore-db';
import { formatFirestoreUserMessage } from '../../../shared/lib/firebase';
import { apiRequest, formatDateTime, formatMoney } from '../../../shared/lib/api-client';
import { EmptyState, ErrorBanner, LoadingRows } from '../../../shared/components/StateViews';

const STATUS_LABELS: Record<string, string> = {
  draft: 'Qoralama',
  pending: 'Kutilmoqda',
  submitted: 'Yuborilgan',
  approved: 'Tasdiqlangan',
  rejected: 'Rad etilgan',
  published: 'Joylangan',
  paused: 'To‘xtatilgan',
  completed: 'Yakunlangan',
  archived: 'Arxiv',
};

const STATUS_COLORS: Record<string, string> = {
  pending: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40',
  submitted: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40',
  approved: 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40',
  published: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40',
  completed: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40',
  rejected: 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40',
  paused: 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800',
  archived: 'text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800',
};

export function ClientAdminOverview({
  adminChatId,
  onNavigate,
}: {
  adminChatId?: number;
  onNavigate: (section: 'ads' | 'channels' | 'media' | 'customers') => void;
}) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [recentAds, setRecentAds] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (adminChatId) {
        const res = await apiRequest<{
          counts: Record<string, number>;
          recentAds: Array<Record<string, unknown>>;
        }>('/api/admin/panel/overview', {
          headers: { 'x-admin-chat-id': String(adminChatId) },
        });
        setCounts(res.counts);
        setRecentAds(res.recentAds);
      } else {
        const [colCounts, ads] = await Promise.all([
          getCollectionCounts(),
          listCollectionDocs('advertisements', 8),
        ]);
        setCounts(colCounts);
        setRecentAds(
          ads.sort((a, b) =>
            String(b.updatedAt ?? b.createdAt ?? '').localeCompare(
              String(a.updatedAt ?? a.createdAt ?? ''),
            ),
          ),
        );
      }
    } catch (err) {
      setError(adminChatId ? (err instanceof Error ? err.message : 'Ma’lumotlarni yuklab bo‘lmadi.') : formatFirestoreUserMessage(err));
    } finally {
      setLoading(false);
    }
  }, [adminChatId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const kpis = [
    {
      label: 'E’lonlar',
      value: counts.advertisements ?? 0,
      icon: Megaphone,
      target: 'ads' as const,
      hint: 'Moderatsiya va holat boshqaruvi',
    },
    {
      label: 'Kanallar',
      value: counts.channels ?? 0,
      icon: Radio,
      target: 'channels' as const,
      hint: 'Reklama joylash kanallari',
    },
    {
      label: 'Mijozlar',
      value: counts.users ?? 0,
      icon: Users,
      target: 'customers' as const,
      hint: 'Ro‘yxatdan o‘tgan foydalanuvchilar',
    },
    {
      label: 'Media fayllar',
      value: counts.media_assets ?? 0,
      icon: Image,
      target: 'media' as const,
      hint: 'Yuklangan rasm va videolar',
    },
    {
      label: 'To‘lov va o‘tkazmalar',
      value: (counts.payments ?? 0) + (counts.transactions ?? 0),
      icon: Wallet,
      target: 'customers' as const,
      hint: 'Moliya va balans tarixi',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Umumiy ko‘rinish
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Reklama, kanallar, mijozlar va media ko‘rsatkichlari
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Yangilash
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.target)}
              className="group text-left rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 hover:border-blue-400 dark:hover:border-blue-600 transition-colors flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-medium">{item.label}</span>
                <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {loading ? '—' : item.value}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                  {item.hint}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Oxirgi e’lonlar
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Yangi kelgan va oxirgi tahrirlangan reklamalar
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ads')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
          >
            Barchasi
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-5">
          {loading ? (
            <LoadingRows count={4} />
          ) : recentAds.length === 0 ? (
            <EmptyState
              title="Hozircha e’lonlar yo‘q"
              description="Mijozlar WebApp orqali e’lon yuborganida bu yerda ko‘rinadi."
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('channels')}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                >
                  Kanallar qo‘shish
                </button>
              }
            />
          ) : (
            <div className="overflow-x-auto -mx-5 px-5">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">Sarlavha</th>
                    <th className="py-2.5 pr-4 font-medium">Holat</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Summa</th>
                    <th className="py-2.5 font-medium text-right">Yangilangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentAds.map((ad) => {
                    const status = String(ad.status ?? 'draft');
                    const amount = Number(ad.budgetAmount ?? ad.priceAmount ?? ad.totalAmount ?? 0);
                    const currency = String(ad.currency ?? 'UZS');
                    return (
                      <tr key={String(ad.id)} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100 max-w-[260px] truncate">
                          {String(ad.title ?? ad.id ?? 'Nomsiz e’lon')}
                        </td>
                        <td className="py-3 pr-4 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md font-medium ${
                              STATUS_COLORS[status] ?? 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800'
                            }`}
                          >
                            {STATUS_LABELS[status] ?? status}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {amount > 0 ? formatMoney(amount, currency) : '—'}
                        </td>
                        <td className="py-3 text-right tabular-nums text-slate-500 whitespace-nowrap">
                          {formatDateTime(String(ad.updatedAt ?? ad.createdAt ?? ''))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
