import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  AD_STATUS_LABELS,
  formatMoney,
  formatShortDate,
} from '../../../shared/types/client-admin';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  BottomSheet,
  EmptyCard,
  FilterStrip,
  PageHeader,
  SkeletonCards,
  StatusText,
  TextAreaField,
} from '../components/mobile/MobileUI';

type CustomerFilter = 'all' | 'active' | 'new' | 'blocked' | 'balance';

interface CustomerDetail {
  user: Record<string, unknown>;
  balance: number;
  currency: string;
  stats: {
    totalAds: number;
    publishedAds: number;
    rejectedAds: number;
    totalPaid: number;
    totalSpent: number;
  };
  ads: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  transactions: Array<Record<string, unknown>>;
  notes: Array<Record<string, unknown>>;
}

export function CustomersPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [filter, setFilter] = useState<CustomerFilter>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [detailTab, setDetailTab] = useState<'info' | 'ads' | 'finance' | 'notes'>('info');
  const [msgText, setMsgText] = useState('');
  const [noteText, setNoteText] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/customers', ctx);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mijozlarni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const weekAgo = Date.now() - 7 * 86400_000;
    const q = search.trim().toLowerCase();
    return items.filter((u) => {
      const st = String(u.status ?? 'active');
      if (filter === 'active' && st === 'blocked') return false;
      if (filter === 'blocked' && st !== 'blocked') return false;
      if (filter === 'balance' && Number(u.balance ?? 0) <= 0) return false;
      if (filter === 'new' && Date.parse(String(u.createdAt ?? '')) < weekAgo) return false;
      if (!q) return true;
      return (
        String(u.displayName ?? '').toLowerCase().includes(q) ||
        String(u.username ?? '').toLowerCase().includes(q) ||
        String(u.telegramId ?? u.chatId ?? '').includes(q)
      );
    });
  }, [items, filter, search]);

  const openDetail = async (userId: string) => {
    setError(null);
    setDetailTab('info');
    setMsgText('');
    setNoteText('');
    try {
      const res = await clientAdminRequest<CustomerDetail>(
        `/customers/${encodeURIComponent(userId)}`,
        ctx,
      );
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profilni yuklab bo‘lmadi.');
    }
  };

  const toggleBlock = async () => {
    if (!detail) return;
    const isBlocked = String(detail.user.status) === 'blocked';
    setBusy(true);
    setError(null);
    try {
      await clientAdminRequest(`/customers/${encodeURIComponent(String(detail.user.id))}/block`, ctx, {
        method: 'PATCH',
        body: JSON.stringify({ blocked: !isBlocked, reason: '' }),
      });
      await openDetail(String(detail.user.id));
      await load();
      setSuccess(isBlocked ? 'Mijoz blokdan chiqarildi.' : 'Mijoz bloklandi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Amalni bajarib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async () => {
    if (!detail || !msgText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await clientAdminRequest(`/customers/${encodeURIComponent(String(detail.user.id))}/message`, ctx, {
        method: 'POST',
        body: JSON.stringify({ text: msgText.trim() }),
      });
      setMsgText('');
      setSuccess('Xabar Telegram orqali yuborildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xabar yuborib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  const addNote = async () => {
    if (!detail || !noteText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await clientAdminRequest(`/customers/${encodeURIComponent(String(detail.user.id))}/notes`, ctx, {
        method: 'POST',
        body: JSON.stringify({ text: noteText.trim() }),
      });
      setNoteText('');
      await openDetail(String(detail.user.id));
      setSuccess('Ichki izoh saqlandi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Izoh saqlanmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Mijozlar" subtitle={`Jami: ${filtered.length} ta`} />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Ism, username yoki Chat ID…"
          className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
        />
      </div>

      <FilterStrip
        items={[
          { id: 'all', label: 'Barchasi', count: items.length },
          { id: 'active', label: 'Faol' },
          { id: 'new', label: 'Yangi' },
          { id: 'blocked', label: 'Bloklangan' },
          { id: 'balance', label: 'Balansi bor' },
        ]}
        active={filter}
        onChange={setFilter}
      />

      {loading ? (
        <SkeletonCards count={4} />
      ) : filtered.length === 0 ? (
        <EmptyCard
          title="Mijozlar topilmadi"
          description="Mijozlar Telegram botga /start bosganda shu yerda paydo bo‘ladi."
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((u) => {
            const blocked = String(u.status) === 'blocked';
            return (
              <button
                key={String(u.id)}
                type="button"
                onClick={() => openDetail(String(u.id))}
                className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1.5 active:scale-[0.99]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {String(u.displayName ?? `Mijoz ${u.telegramId ?? u.chatId ?? ''}`)}
                    </p>
                    <p className="text-xs font-mono text-slate-500 truncate">
                      {String(u.telegramId ?? u.chatId ?? '')}
                      {u.username ? ` · @${String(u.username).replace(/^@/, '')}` : ''}
                    </p>
                  </div>
                  <StatusText
                    label={blocked ? 'Bloklangan' : 'Faol'}
                    tone={blocked ? 'red' : 'green'}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 pt-1 tabular-nums">
                  <span>{Number(u.adsCount ?? 0)} ta e’lon</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatMoney(Number(u.balance ?? 0), String(u.currency ?? 'UZS'))}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <BottomSheet
        open={Boolean(detail)}
        title={String(detail?.user.displayName ?? 'Mijoz profili')}
        onClose={() => setDetail(null)}
        footer={
          detail && (
            <button
              type="button"
              disabled={busy}
              onClick={toggleBlock}
              className={`w-full min-h-[46px] rounded-xl text-sm font-medium text-white ${
                String(detail.user.status) === 'blocked' ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
            >
              {String(detail.user.status) === 'blocked' ? 'Blokdan chiqarish' : 'Mijozni bloklash'}
            </button>
          )
        }
      >
        {detail && (
          <div className="space-y-4 text-xs">
            <FilterStrip
              items={[
                { id: 'info', label: 'Profil' },
                { id: 'ads', label: 'E’lonlar', count: detail.ads.length },
                { id: 'finance', label: 'Moliya', count: detail.payments.length },
                { id: 'notes', label: 'Izohlar', count: detail.notes.length },
              ]}
              active={detailTab}
              onChange={setDetailTab}
            />

            {detailTab === 'info' && (
              <div className="space-y-4">
                <dl className="divide-y divide-slate-100 dark:divide-slate-800">
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">Chat ID</dt>
                    <dd className="font-mono">{String(detail.user.telegramId ?? detail.user.chatId ?? '—')}</dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">Username</dt>
                    <dd>{detail.user.username ? `@${String(detail.user.username).replace(/^@/, '')}` : '—'}</dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">Joriy balans</dt>
                    <dd className="font-semibold tabular-nums">{formatMoney(detail.balance, detail.currency)}</dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">Jami to‘lovlar</dt>
                    <dd className="tabular-nums">{formatMoney(detail.stats.totalPaid, detail.currency)}</dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">Sarflangan</dt>
                    <dd className="tabular-nums">{formatMoney(detail.stats.totalSpent, detail.currency)}</dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">E’lonlar</dt>
                    <dd className="tabular-nums">
                      {detail.stats.totalAds} (nashr: {detail.stats.publishedAds}, rad: {detail.stats.rejectedAds})
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">Ro‘yxatdan o‘tgan</dt>
                    <dd className="tabular-nums">{formatShortDate(detail.user.createdAt)}</dd>
                  </div>
                </dl>

                <div className="space-y-2 pt-1">
                  <TextAreaField
                    label="Telegram orqali xabar yuborish"
                    value={msgText}
                    onChange={setMsgText}
                    rows={2}
                    placeholder="Mijozga yuboriladigan xabar…"
                  />
                  <button
                    type="button"
                    disabled={busy || !msgText.trim()}
                    onClick={sendMessage}
                    className="w-full min-h-[44px] rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50"
                  >
                    Yuborish
                  </button>
                </div>
              </div>
            )}

            {detailTab === 'ads' && (
              <div className="space-y-2">
                {detail.ads.length === 0 ? (
                  <p className="text-slate-500">E’lonlar tarixi bo‘sh.</p>
                ) : (
                  detail.ads.map((a) => (
                    <div key={String(a.id)} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                      <div className="flex justify-between gap-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate">{String(a.title)}</span>
                        <span className="text-slate-500">{AD_STATUS_LABELS[String(a.status)] ?? String(a.status)}</span>
                      </div>
                      <p className="text-slate-500 tabular-nums">{formatShortDate(a.createdAt)}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'finance' && (
              <div className="space-y-2">
                {detail.transactions.length === 0 && detail.payments.length === 0 ? (
                  <p className="text-slate-500">To‘lovlar va balans tarixi bo‘sh.</p>
                ) : (
                  detail.transactions.map((t) => (
                    <div key={String(t.id)} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex justify-between gap-2">
                      <div>
                        <p className="font-medium">{String(t.reason ?? t.type)}</p>
                        <p className="text-slate-500 tabular-nums">{formatShortDate(t.createdAt)}</p>
                      </div>
                      <span className="font-semibold tabular-nums">
                        {formatMoney(Number(t.amount ?? 0), String(t.currency ?? detail.currency))}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'notes' && (
              <div className="space-y-3">
                <TextAreaField
                  label="Ichki izoh qo‘shish"
                  value={noteText}
                  onChange={setNoteText}
                  rows={2}
                  placeholder="Faqat adminlar ko‘radi…"
                />
                <button
                  type="button"
                  disabled={busy || !noteText.trim()}
                  onClick={addNote}
                  className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium disabled:opacity-50"
                >
                  Izoh saqlash
                </button>
                <div className="space-y-2">
                  {detail.notes.map((n) => (
                    <div key={String(n.id)} className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 space-y-1">
                      <p className="text-slate-800 dark:text-slate-200">{String(n.text)}</p>
                      <p className="text-slate-500 tabular-nums">
                        {String(n.authorName ?? 'Admin')} · {formatShortDate(n.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
