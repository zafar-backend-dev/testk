import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { listCollectionDocs } from '../../../shared/lib/firestore-db';
import { formatFirestoreUserMessage } from '../../../shared/lib/firebase';
import { apiRequest, formatDateTime, formatMoney } from '../../../shared/lib/api-client';
import { EmptyState, ErrorBanner, LoadingRows } from '../../../shared/components/StateViews';

type CustomerTab = 'users' | 'wallets' | 'transactions' | 'payments';

const TABS: Array<{ id: CustomerTab; label: string }> = [
  { id: 'users', label: 'Mijozlar' },
  { id: 'wallets', label: 'Hamyonlar' },
  { id: 'transactions', label: 'Tranzaksiyalar' },
  { id: 'payments', label: 'To‘lovlar' },
];

export function ClientAdminCustomers({ adminChatId }: { adminChatId?: number }) {
  const [tab, setTab] = useState<CustomerTab>('users');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (adminChatId) {
        const res = await apiRequest<{ items: Array<Record<string, unknown>> }>(
          `/api/admin/panel/${tab}`,
          { headers: { 'x-admin-chat-id': String(adminChatId) } },
        );
        setRows(res.items);
      } else {
        const list = await listCollectionDocs(tab, 150);
        setRows(
          list.sort((a, b) =>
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
  }, [tab, adminChatId]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Mijozlar va moliya
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Ro‘yxatdan o‘tgan foydalanuvchilar, hamyon balanslari va to‘lov tarixi
          </p>
        </div>
        <button
          type="button"
          onClick={loadRows}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Yangilash
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} onRetry={loadRows} />}

      {loading ? (
        <LoadingRows count={4} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="Ma’lumotlar hozircha yo‘q"
          description="Mijozlar faoliyat boshlaganidan so‘ng yozuvlar shu yerda ko‘rinadi."
        />
      ) : (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {tab === 'users' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Foydalanuvchi</th>
                  <th className="px-4 py-3 font-medium">Username / Telefon</th>
                  <th className="px-4 py-3 font-medium">Telegram ID</th>
                  <th className="px-4 py-3 font-medium">Holat</th>
                  <th className="px-4 py-3 font-medium text-right">Sana</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((u) => (
                  <tr key={String(u.id)} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {String(u.fullName ?? u.firstName ?? u.displayName ?? u.id)}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {String(u.username ? `@${String(u.username).replace(/^@/, '')}` : u.phone ?? u.email ?? '—')}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500">
                      {String(u.telegramId ?? u.chatId ?? '—')}
                    </td>
                    <td className="px-4 py-3 text-emerald-600 dark:text-emerald-400 font-medium">
                      {String(u.status ?? 'active')}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(String(u.createdAt ?? u.updatedAt ?? ''))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'wallets' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Hamyon ID</th>
                  <th className="px-4 py-3 font-medium">Mijoz</th>
                  <th className="px-4 py-3 font-medium text-right">Balans</th>
                  <th className="px-4 py-3 font-medium text-right">Yangilangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((w) => (
                  <tr key={String(w.id)} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400">
                      {String(w.id)}
                    </td>
                    <td className="px-4 py-3 text-slate-900 dark:text-slate-100">
                      {String(w.userId ?? w.ownerId ?? '—')}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatMoney(Number(w.balance ?? 0), String(w.currency ?? 'UZS'))}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(String(w.updatedAt ?? w.createdAt ?? ''))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {(tab === 'transactions' || tab === 'payments') && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Turi / Usul</th>
                  <th className="px-4 py-3 font-medium text-right">Summa</th>
                  <th className="px-4 py-3 font-medium">Holat</th>
                  <th className="px-4 py-3 font-medium text-right">Sana</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((item) => (
                  <tr key={String(item.id)} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-slate-500">
                      {String(item.id).slice(0, 20)}
                    </td>
                    <td className="px-4 py-3 text-slate-800 dark:text-slate-200">
                      {String(item.type ?? item.provider ?? item.method ?? '—')}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatMoney(Number(item.amount ?? 0), String(item.currency ?? 'UZS'))}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {String(item.status ?? '—')}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(String(item.createdAt ?? item.updatedAt ?? ''))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
