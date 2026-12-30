import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { formatMoney } from '../../../shared/types/client-admin';
import { ErrorBanner } from '../../../shared/components/StateViews';
import {
  clientAdminRequest,
  downloadAnalyticsCsv,
  type ClientAdminApiCtx,
} from '../lib/client-admin-api';
import {
  FilterStrip,
  MiniBarChart,
  PageHeader,
  SkeletonCards,
  StatCard,
} from '../components/mobile/MobileUI';

type Period = 'daily' | 'weekly' | 'monthly' | 'yearly';

interface AnalyticsData {
  period: Period;
  summary: {
    adsCount: number;
    usersCount: number;
    revenue: number;
    paymentsCount: number;
    approvedCount: number;
    rejectedCount: number;
    publishedJobs: number;
    failedJobs: number;
    currency: string;
  };
  timeline: Array<{ label: string; ads: number; users: number; revenue: number }>;
  channelPerformance: Array<{ id: string; title: string; subscribers: number; published: number; failed: number }>;
  planPerformance: Array<{ id: string; name: string; price: number; count: number; revenue: number }>;
}

export function AnalyticsPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [period, setPeriod] = useState<Period>('monthly');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<AnalyticsData>(`/analytics?period=${period}`, ctx);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hisobotni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId, period]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      await downloadAnalyticsCsv(period, ctx);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Eksport xatoligi.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Hisobotlar va analitika"
        subtitle="Real ma’lumotlar asosida"
        action={
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium inline-flex items-center gap-1"
          >
            <Download className="w-4 h-4 text-blue-600" />
            CSV
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <FilterStrip
        items={[
          { id: 'daily', label: 'Kunlik' },
          { id: 'weekly', label: 'Haftalik' },
          { id: 'monthly', label: 'Oylik' },
          { id: 'yearly', label: 'Yillik' },
        ]}
        active={period}
        onChange={setPeriod}
      />

      {loading || !data ? (
        <SkeletonCards count={4} />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <StatCard label="Daromad" value={formatMoney(data.summary.revenue, data.summary.currency)} tone="green" />
            <StatCard label="To‘lovlar" value={data.summary.paymentsCount} />
            <StatCard label="E’lonlar" value={data.summary.adsCount} tone="blue" />
            <StatCard label="Yangi mijozlar" value={data.summary.usersCount} />
            <StatCard label="Tasdiqlangan" value={data.summary.approvedCount} tone="green" />
            <StatCard label="Rad etilgan" value={data.summary.rejectedCount} tone="red" />
            <StatCard label="Nashr muvaffaqiyati" value={data.summary.publishedJobs} tone="green" />
            <StatCard label="Nashr xatolari" value={data.summary.failedJobs} tone="red" />
          </div>

          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              E’lonlar o‘sishi
            </h2>
            <MiniBarChart data={data.timeline.map((t) => ({ label: t.label, value: t.ads }))} />
          </section>

          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Daromad dinamikasi
            </h2>
            <MiniBarChart
              data={data.timeline.map((t) => ({ label: t.label, value: t.revenue }))}
              colorClass="bg-emerald-600 dark:bg-emerald-500"
              formatValue={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
            />
          </section>

          {data.channelPerformance.length > 0 && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Kanallar samaradorligi
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data.channelPerformance.map((c) => (
                  <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-medium truncate">{c.title}</span>
                    <span className="tabular-nums text-slate-500 shrink-0">
                      Nashr: {c.published} · Xato: {c.failed}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {data.planPerformance.length > 0 && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Tariflar bo‘yicha tushum
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data.planPerformance.map((p) => (
                  <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-medium truncate">{p.name} ({p.count})</span>
                    <span className="tabular-nums font-semibold shrink-0">
                      {formatMoney(p.revenue, data.summary.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
