import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { formatMoney, formatShortDate } from '../../../shared/types/client-admin';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  BottomSheet,
  EmptyCard,
  FilterStrip,
  PageHeader,
  SkeletonCards,
  StatCard,
  StatusText,
  TextField,
} from '../components/mobile/MobileUI';

type FinanceTab =
  | 'overview'
  | 'income'
  | 'expenses'
  | 'balances'
  | 'transactions'
  | 'payments'
  | 'refunds'
  | 'failed';

interface FinanceData {
  currency: string;
  provider: string;
  hamyonConfigured: boolean;
  totals: {
    totalRevenue: number;
    todayRevenue: number;
    monthlyRevenue: number;
    totalTransactions: number;
    pendingPayments: number;
    succeededPayments: number;
    cancelledPayments: number;
    failedPayments: number;
    refundedAmount: number;
    totalWalletsBalance: number;
  };
  wallets: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  transactions: Array<Record<string, unknown>>;
}

export function FinancePage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [tab, setTab] = useState<FinanceTab>('overview');
  const [data, setData] = useState<FinanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [userId, setUserId] = useState('');
  const [direction, setDirection] = useState<'credit' | 'debit' | 'refund'>('credit');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<'UZS' | 'USD'>('UZS');
  const [reason, setReason] = useState('');
  const [walletTxId, setWalletTxId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<FinanceData>('/finance', ctx);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moliya ma’lumotlarini yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitAdjust = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await clientAdminRequest('/finance/wallet-adjust', ctx, {
        method: 'POST',
        body: JSON.stringify({
          userId: userId.trim(),
          direction,
          amount: Number(amount),
          currency,
          reason: reason.trim(),
          walletTxId: walletTxId.trim() || undefined,
        }),
      });
      setAdjustOpen(false);
      setUserId('');
      setAmount('');
      setReason('');
      setWalletTxId('');
      setSuccess('Balans operatsiyasi bajarildi va audit jurnaliga yozildi.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operatsiyani bajarib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Moliya"
        subtitle="Faqat Hamyon API · Boshqa to‘lov tizimlari qo‘llanmaydi"
        action={
          <button
            type="button"
            onClick={() => setAdjustOpen(true)}
            className="min-h-[44px] px-3 rounded-xl bg-blue-600 text-white text-xs font-medium inline-flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Amal
          </button>
        }
      />

      {data && !data.hamyonConfigured && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-3.5 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
          Tashqi <strong>Hamyon API</strong> kaliti hali Super Admin tomonidan kiritilmagan. Pending yoki noaniq to‘lovlar avtomatik tasdiqlanmaydi.
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <FilterStrip
        items={[
          { id: 'overview', label: 'Umumiy' },
          { id: 'income', label: 'Kirimlar' },
          { id: 'expenses', label: 'Chiqimlar' },
          { id: 'balances', label: 'Balanslar' },
          { id: 'transactions', label: 'Tranzaksiyalar' },
          { id: 'payments', label: 'To‘lovlar' },
          { id: 'refunds', label: 'Qaytarilgan' },
          { id: 'failed', label: 'Xatoliklar' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {loading || !data ? (
        <SkeletonCards count={4} />
      ) : tab === 'overview' ? (
        <div className="grid grid-cols-2 gap-2.5">
          <StatCard label="Jami tushum" value={formatMoney(data.totals.totalRevenue, data.currency)} tone="green" />
          <StatCard label="Bugungi tushum" value={formatMoney(data.totals.todayRevenue, data.currency)} tone="green" />
          <StatCard label="Oylik tushum" value={formatMoney(data.totals.monthlyRevenue, data.currency)} tone="blue" />
          <StatCard label="Mijozlar balansi" value={formatMoney(data.totals.totalWalletsBalance, data.currency)} />
          <StatCard label="Muvaffaqiyatli" value={data.totals.succeededPayments} tone="green" />
          <StatCard label="Kutilayotgan" value={data.totals.pendingPayments} tone="amber" />
          <StatCard label="Bekor qilingan" value={data.totals.cancelledPayments} />
          <StatCard label="Qaytarilgan" value={formatMoney(data.totals.refundedAmount, data.currency)} tone="red" />
        </div>
      ) : tab === 'balances' ? (
        data.wallets.length === 0 ? (
          <EmptyCard title="Balanslar yo‘q" description="Mijozlar hamyonlari shakllanganda shu yerda ko‘rinadi." />
        ) : (
          <div className="space-y-2">
            {data.wallets.map((w) => (
              <div key={String(w.id)} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {String(w.customerName ?? w.userId)}
                  </p>
                  <p className="text-xs font-mono text-slate-500">{String(w.chatId ?? w.userId)}</p>
                </div>
                <span className="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatMoney(Number(w.balance ?? 0), String(w.currency ?? data.currency))}
                </span>
              </div>
            ))}
          </div>
        )
      ) : tab === 'income' || tab === 'expenses' || tab === 'transactions' ? (
        (() => {
          const list = data.transactions.filter((t) => {
            if (tab === 'income') return Number(t.amount ?? 0) > 0;
            if (tab === 'expenses') return Number(t.amount ?? 0) < 0;
            return true;
          });
          return list.length === 0 ? (
            <EmptyCard title="Tranzaksiyalar yo‘q" description="Tanlangan bo‘lim bo‘yicha yozuv topilmadi." />
          ) : (
            <div className="space-y-2">
              {list.map((t) => (
                <div key={String(t.id)} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {String(t.customerName ?? t.userId)}
                      </p>
                      <p className="text-slate-500">{String(t.reason ?? t.type)}</p>
                    </div>
                    <span className={`font-semibold tabular-nums shrink-0 ${Number(t.amount ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {Number(t.amount ?? 0) >= 0 ? '+' : ''}
                      {formatMoney(Number(t.amount ?? 0), String(t.currency ?? data.currency))}
                    </span>
                  </div>
                  <p className="text-slate-400 font-mono tabular-nums">
                    {String(t.id)} · Hamyon API · {formatShortDate(t.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          );
        })()
      ) : (
        (() => {
          const list = data.payments.filter((p) => {
            const st = String(p.status ?? 'pending');
            if (tab === 'refunds') return st === 'refunded';
            if (tab === 'failed') return st === 'failed' || st === 'cancelled';
            return true;
          });
          return list.length === 0 ? (
            <EmptyCard title="To‘lovlar yo‘q" description="Ushbu bo‘limda Hamyon API to‘lovlari mavjud emas." />
          ) : (
            <div className="space-y-2">
              {list.map((p) => {
                const st = String(p.status ?? 'pending');
                return (
                  <div key={String(p.id)} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {String(p.customerName ?? p.userId)}
                        </p>
                        <StatusText
                          label={st}
                          tone={st === 'succeeded' || st === 'completed' ? 'green' : st === 'pending' ? 'amber' : 'red'}
                        />
                      </div>
                      <span className="font-semibold tabular-nums">
                        {formatMoney(Number(p.amount ?? 0), String(p.currency ?? data.currency))}
                      </span>
                    </div>
                    <p className="text-slate-400 font-mono tabular-nums">
                      {String(p.id)} {p.walletTxId ? `· TX: ${String(p.walletTxId)}` : ''} · {formatShortDate(p.createdAt)}
                    </p>
                  </div>
                );
              })}
            </div>
          );
        })()
      )}

      <BottomSheet
        open={adjustOpen}
        title="Hamyon balans amali"
        onClose={() => setAdjustOpen(false)}
        footer={
          <button
            type="button"
            disabled={busy || !userId.trim() || !Number(amount) || reason.trim().length < 3}
            onClick={submitAdjust}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50"
          >
            {busy ? 'Bajarilmoqda…' : 'Tasdiqlash'}
          </button>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-1.5">
            {([
              { id: 'credit', label: 'Kirim' },
              { id: 'debit', label: 'Chiqim' },
              { id: 'refund', label: 'Qaytarish' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDirection(opt.id)}
                className={`min-h-[42px] rounded-xl text-xs font-medium ${
                  direction === opt.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <TextField label="Mijoz ID (masalan tg_7882316826)" value={userId} onChange={setUserId} required />
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <TextField label="Summa" value={amount} onChange={setAmount} type="number" inputMode="decimal" required />
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Valyuta</span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value === 'USD' ? 'USD' : 'UZS')}
                className="w-full min-h-[44px] px-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              >
                <option value="UZS">UZS</option>
                <option value="USD">USD</option>
              </select>
            </label>
          </div>
          <TextField label="Hamyon tranzaksiya ID (ixtiyoriy)" value={walletTxId} onChange={setWalletTxId} />
          <TextField label="Sabab (audit uchun majburiy)" value={reason} onChange={setReason} required />
        </div>
      </BottomSheet>
    </div>
  );
}
