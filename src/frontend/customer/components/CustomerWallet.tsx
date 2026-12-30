import type { CustomerWorkspaceData } from '../../../shared/types/platform';
import { formatDateTime, formatMoney } from '../../../shared/lib/api-client';
import { EmptyState } from '../../../shared/components/StateViews';

export function CustomerWallet({ data }: { data: CustomerWorkspaceData }) {
  const currency = data.wallet?.currency ?? 'UZS';
  const balance = data.wallet?.balance ?? 0;
  const locked = data.wallet?.lockedBalance ?? 0;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Asosiy hamyon balansi
        </p>
        <p className="mt-2 text-3xl sm:text-4xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
          {formatMoney(balance, currency)}
        </p>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
          E’lonlar uchun band qilingan: {formatMoney(locked, currency)}
        </p>
      </div>

      <section className="space-y-4">
        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Tranzaksiyalar tarixi
        </h3>
        {data.transactions.length === 0 ? (
          <EmptyState
            title="Hozircha tranzaksiyalar yo‘q"
            description="To‘lov tizimlari (Click, Payme, Stripe) keyingi bosqichda ulangach, barcha kirim va chiqimlar shu yerda ko‘rinadi."
          />
        ) : (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {data.transactions.map((tx) => (
              <div key={tx.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {tx.description}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tx.type} · {tx.status} · {formatDateTime(tx.createdAt)}
                  </p>
                </div>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                  {formatMoney(tx.amount, tx.currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
