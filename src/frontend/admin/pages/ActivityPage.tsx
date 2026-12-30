import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatShortDate } from '../../../shared/types/client-admin';
import { ErrorBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  EmptyCard,
  FilterStrip,
  PageHeader,
  PaginationBar,
  SkeletonCards,
  StatusText,
} from '../components/mobile/MobileUI';

const PAGE_SIZE = 15;

export function ActivityPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [filter, setFilter] = useState<'all' | 'advertisement' | 'user' | 'wallet' | 'channel' | 'pricing_plan'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/activity', ctx);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Faoliyat tarixini yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((a) => {
      if (filter !== 'all' && String(a.targetType) !== filter) return false;
      if (!q) return true;
      return (
        String(a.summary ?? '').toLowerCase().includes(q) ||
        String(a.actorName ?? '').toLowerCase().includes(q) ||
        String(a.action ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [filter, search]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Faoliyat tarixi"
        subtitle="Audit yozuvlarini o‘zgartirish yoki o‘chirish mumkin emas"
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Amal yoki administrator bo‘yicha qidirish…"
          className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
        />
      </div>

      <FilterStrip
        items={[
          { id: 'all', label: 'Barchasi', count: items.length },
          { id: 'advertisement', label: 'E’lonlar' },
          { id: 'user', label: 'Mijozlar' },
          { id: 'wallet', label: 'Moliya' },
          { id: 'channel', label: 'Kanallar' },
          { id: 'pricing_plan', label: 'Tariflar' },
        ]}
        active={filter}
        onChange={setFilter}
      />

      {loading ? (
        <SkeletonCards count={4} />
      ) : paginated.length === 0 ? (
        <EmptyCard title="Tarix bo‘sh" description="Bajarilgan barcha muhim amallar shu yerda qayd etiladi." />
      ) : (
        <div className="space-y-2">
          {paginated.map((a) => (
            <div key={String(a.id)} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1 text-xs">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium text-slate-900 dark:text-slate-100 leading-snug">
                  {String(a.summary ?? a.action)}
                </p>
                <StatusText
                  label={a.result === 'failed' ? 'Xato' : 'OK'}
                  tone={a.result === 'failed' ? 'red' : 'green'}
                />
              </div>
              <p className="text-slate-500 tabular-nums">
                {String(a.actorName ?? 'Admin')} · {formatShortDate(a.createdAt)}
              </p>
            </div>
          ))}
          <PaginationBar page={page} totalPages={totalPages} onChange={setPage} />
        </div>
      )}
    </div>
  );
}
