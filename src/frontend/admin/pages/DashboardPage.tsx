import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  AD_STATUS_LABELS,
  AD_STATUS_TONES,
  formatMoney,
  formatShortDate,
  type ClientAdminSection,
} from '../../../shared/types/client-admin';
import { ErrorBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  EmptyCard,
  MiniBarChart,
  PageHeader,
  SkeletonCards,
  StatCard,
  StatusText,
} from '../components/mobile/MobileUI';

interface DashboardResponse {
  counts: {
    advertisements: number;
    todayAds: number;
    publishedAds: number;
    moderationAds: number;
    approvedAds: number;
    rejectedAds: number;
    expiredAds: number;
    channels: number;
    users: number;
    activeUsers: number;
    todayUsers: number;
    openTickets: number;
  };
  finance: {
    totalRevenue: number;
    todayRevenue: number;
    totalBalances: number;
    positiveBalanceUsers: number;
    currency: string;
  };
  dynamics: Array<{ date: string; label: string; ads: number; revenue: number }>;
  topCustomers: Array<{ id: string; chatId: number; name: string; username: string; adsCount: number }>;
  topCategories: Array<{ name: string; count: number }>;
  recentAds: Array<Record<string, unknown>>;
  recentPayments: Array<Record<string, unknown>>;
  recentActivities: Array<Record<string, unknown>>;
}

export function DashboardPage({
  ctx,
  onNavigate,
}: {
  ctx: ClientAdminApiCtx;
  onNavigate: (section: ClientAdminSection) => void;
}) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<DashboardResponse>('/dashboard', ctx);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ma’lumotlarni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-4">
        <PageHeader title="Boshqaruv paneli" subtitle="Yuklanmoqda…" />
        <SkeletonCards count={4} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Boshqaruv paneli" />
        <ErrorBanner message={error ?? 'Ma’lumot topilmadi.'} onRetry={load} />
      </div>
    );
  }

  const { counts, finance } = data;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Boshqaruv paneli"
        subtitle={`Bugun: +${counts.todayAds} e’lon · +${counts.todayUsers} mijoz`}
        action={
          <button
            type="button"
            onClick={load}
            aria-label="Yangilash"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        }
      />

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onNavigate('ads')}
          className="min-h-[46px] px-3 rounded-xl bg-blue-600 text-white text-sm font-medium active:scale-[0.98]"
        >
          E’lon qo‘shish
        </button>
        <button
          type="button"
          onClick={() => onNavigate('moderation')}
          className="min-h-[46px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 text-sm font-medium active:scale-[0.98]"
        >
          Moderatsiya ({counts.moderationAds})
        </button>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        <StatCard
          label="Bugungi tushum"
          value={formatMoney(finance.todayRevenue, finance.currency)}
          hint={`Jami: ${formatMoney(finance.totalRevenue, finance.currency)}`}
          tone="green"
          onClick={() => onNavigate('finance')}
        />
        <StatCard
          label="Mijozlar balansi"
          value={formatMoney(finance.totalBalances, finance.currency)}
          hint={`${finance.positiveBalanceUsers} ta mijozda mablag‘ bor`}
          tone="blue"
          onClick={() => onNavigate('finance')}
        />
        <StatCard
          label="Jami e’lonlar"
          value={counts.advertisements}
          hint={`Nashr: ${counts.publishedAds}`}
          onClick={() => onNavigate('ads')}
        />
        <StatCard
          label="Moderatsiyada"
          value={counts.moderationAds}
          hint={`Rad etilgan: ${counts.rejectedAds}`}
          tone={counts.moderationAds > 0 ? 'amber' : 'default'}
          onClick={() => onNavigate('moderation')}
        />
        <StatCard
          label="Muddati tugagan"
          value={counts.expiredAds}
          hint={`Tasdiqlangan: ${counts.approvedAds}`}
          tone={counts.expiredAds > 0 ? 'red' : 'default'}
          onClick={() => onNavigate('ads')}
        />
        <StatCard
          label="Jami mijozlar"
          value={counts.users}
          hint={`Faol: ${counts.activeUsers}`}
          onClick={() => onNavigate('customers')}
        />
      </div>

      {/* 7-Day Dynamics Chart */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            E’lonlar dinamikasi (7 kun)
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('analytics')}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 min-h-[36px]"
          >
            Batafsil
          </button>
        </div>
        <MiniBarChart
          data={data.dynamics.map((d) => ({ label: d.label.slice(3), value: d.ads }))}
          colorClass="bg-blue-600 dark:bg-blue-500"
        />
      </section>

      {/* Top Categories */}
      {data.topCategories.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Mashhur kategoriyalar
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.topCategories.map((c) => (
              <div key={c.name} className="py-2 flex items-center justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300 truncate">{c.name}</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {c.count} ta
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Top Customers */}
      {data.topCustomers.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Eng faol mijozlar
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400"
            >
              Hammasi
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.topCustomers.map((u) => (
              <div key={u.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{u.name}</p>
                  <p className="text-slate-500 dark:text-slate-400 font-mono truncate">
                    {u.chatId}{u.username ? ` · @${u.username}` : ''}
                  </p>
                </div>
                <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                  {u.adsCount} e’lon
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Payments */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            So‘nggi to‘lovlar (Hamyon API)
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('finance')}
            className="text-xs font-medium text-blue-600 dark:text-blue-400"
          >
            Moliya
          </button>
        </div>
        {data.recentPayments.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            Hozircha to‘lovlar qayd etilmagan.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.recentPayments.map((p) => (
              <div key={String(p.id)} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {String(p.customerName ?? p.userId ?? 'Mijoz')}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatShortDate(p.createdAt)} · {String(p.status ?? 'pending')}
                  </p>
                </div>
                <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                  {formatMoney(Number(p.amount ?? 0), String(p.currency ?? finance.currency))}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent Ads */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            So‘nggi e’lonlar
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('ads')}
            className="text-xs font-medium text-blue-600 dark:text-blue-400"
          >
            Barchasi
          </button>
        </div>
        {data.recentAds.length === 0 ? (
          <EmptyCard
            title="Hozircha e’lonlar yo‘q"
            description="Mijozlar botdan e’lon yuborganda yoki bu yerdan qo‘shilganda ro‘yxat shu yerda chiqadi."
          />
        ) : (
          <div className="space-y-2">
            {data.recentAds.map((ad) => {
              const st = String(ad.status ?? 'new');
              return (
                <button
                  key={String(ad.id)}
                  type="button"
                  onClick={() => onNavigate('ads')}
                  className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {String(ad.title ?? 'Nomsiz e’lon')}
                    </p>
                    <StatusText
                      label={AD_STATUS_LABELS[st] ?? st}
                      tone={AD_STATUS_TONES[st] ?? 'muted'}
                    />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {String(ad.customerName ?? 'Mijoz')} · {formatShortDate(ad.createdAt)}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Activities */}
      {data.recentActivities.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              So‘nggi harakatlar
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400"
            >
              Tarix
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.recentActivities.map((act) => (
              <div key={String(act.id)} className="py-2 space-y-0.5 text-xs">
                <p className="text-slate-800 dark:text-slate-200">{String(act.summary ?? act.action)}</p>
                <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                  {String(act.actorName ?? 'Admin')} · {formatShortDate(act.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
