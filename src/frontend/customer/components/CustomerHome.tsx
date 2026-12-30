import { ArrowRight, Megaphone, Plus, Wallet } from 'lucide-react';
import type { CustomerWorkspaceData } from '../../../shared/types/platform';
import { formatDateTime, formatMoney } from '../../../shared/lib/api-client';
import { EmptyState } from '../../../shared/components/StateViews';

export function CustomerHome({
  data,
  onNavigate,
}: {
  data: CustomerWorkspaceData;
  onNavigate: (tab: 'home' | 'ads' | 'create' | 'wallet' | 'profile') => void;
}) {
  const walletBalance = data.wallet?.balance ?? 0;
  const walletCurrency = data.wallet?.currency ?? 'UZS';
  const draftCount = data.advertisements.filter((a) => a.status === 'draft').length;
  const activeCount = data.advertisements.filter(
    (a) => a.status === 'published' || a.status === 'approved',
  ).length;

  return (
    <div className="space-y-8">
      {/* Greeting & focal action */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Salom, {data.identity.firstName}
            {data.identity.chatId ? ` · Chat ID: ${data.identity.chatId}` : ''}
          </p>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Telegram reklama kampaniyalaringizni bir joydan boshqaring
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {data.driveInitialized
              ? `Baza sinxronlangan · ${data.advertisements.length} ta e’lon · ${data.channels.length} ta faol kanal`
              : "Telegram Chat ID orqali aniqlandi. E’lonlar va balans ma’lumotlari markaziy baza bilan sinxronlanganda ko‘rinadi."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('create')}
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Yangi e’lon yaratish
        </button>
      </section>

      {/* Summary metrics grid */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('wallet')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Hamyon balansi</span>
            <Wallet className="w-4 h-4" />
          </div>
          <p className="mt-3 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatMoney(walletBalance, walletCurrency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Band qilingan: {formatMoney(data.wallet?.lockedBalance ?? 0, walletCurrency)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ads')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Faol e’lonlar</span>
            <Megaphone className="w-4 h-4" />
          </div>
          <p className="mt-3 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {activeCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Qoralama: {draftCount} ta
          </p>
        </button>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Mavjud kanallar</p>
          <p className="mt-3 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {data.channels.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Tarif rejalari: {data.pricingPlans.length} ta
          </p>
        </div>
      </section>

      {/* Recent ads list */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            So‘nggi e’lonlar
          </h3>
          {data.advertisements.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('ads')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Barchasi
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {data.advertisements.length === 0 ? (
          <EmptyState
            title="Hozircha e’lonlar yo‘q"
            description="Birinchi reklama e’loningizni yarating — u Google Drive ichidagi db.json bazasida xavfsiz saqlanadi."
            action={
              <button
                type="button"
                onClick={() => onNavigate('create')}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
              >
                <Plus className="w-4 h-4" />
                E’lon yaratish
              </button>
            }
          />
        ) : (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {data.advertisements.slice(0, 5).map((ad) => (
              <div
                key={ad.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {ad.title}
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                    <span>{ad.status}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateTime(ad.createdAt)}</span>
                    {ad.media && ad.media.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{ad.media.length} media fayl</span>
                      </>
                    )}
                  </p>
                </div>
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap shrink-0">
                  {formatMoney(ad.budgetAmount, ad.currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
