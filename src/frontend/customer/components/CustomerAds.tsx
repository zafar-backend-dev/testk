import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { CustomerWorkspaceData } from '../../../shared/types/platform';
import { formatDateTime, formatMoney } from '../../../shared/lib/api-client';
import { EmptyState } from '../../../shared/components/StateViews';

const FILTERS = ['all', 'draft', 'pending', 'approved', 'published'] as const;

const FILTER_LABELS: Record<(typeof FILTERS)[number], string> = {
  all: 'Barchasi',
  draft: 'Qoralama',
  pending: 'Tekshiruvda',
  approved: 'Tasdiqlangan',
  published: 'Joylangan',
};

export function CustomerAds({
  data,
  onCreateClick,
}: {
  data: CustomerWorkspaceData;
  onCreateClick: () => void;
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    return data.advertisements.filter((ad) => {
      if (filter !== 'all' && ad.status !== filter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        return (
          ad.title.toLowerCase().includes(q) ||
          ad.bodyText.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.advertisements, filter, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Mening e’lonlarim
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            Jami {data.advertisements.length} ta yozuv
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateClick}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Yangi e’lon
        </button>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Sarlavha yoki matn bo‘yicha qidirish..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 overflow-x-auto">
          {FILTERS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                filter === key
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {FILTER_LABELS[key]}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Mos e’lon topilmadi"
          description={
            data.advertisements.length === 0
              ? "Sizda hali hech qanday e’lon yo‘q. Yangi qoralama yaratib boshlang."
              : "Qidiruv yoki holat filtrini o‘zgartirib ko‘ring."
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((ad) => (
            <article
              key={ad.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {FILTER_LABELS[ad.status as (typeof FILTERS)[number]] ?? ad.status}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDateTime(ad.createdAt)}</span>
                </p>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {ad.title}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-3 leading-relaxed">
                  {ad.bodyText}
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono truncate max-w-[160px]">{ad.id}</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(ad.budgetAmount, ad.currency)}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
