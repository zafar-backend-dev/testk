import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  createQuickChannel,
  deleteCollectionDoc,
  listCollectionDocs,
} from '../../../shared/lib/firestore-db';
import { formatFirestoreUserMessage } from '../../../shared/lib/firebase';
import { apiRequest, formatMoney } from '../../../shared/lib/api-client';
import { ConfirmModal } from '../../../shared/components/ConfirmModal';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  SuccessBanner,
} from '../../../shared/components/StateViews';

export function ClientAdminChannels({ adminChatId }: { adminChatId?: number }) {
  const [channels, setChannels] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [subscribers, setSubscribers] = useState('');
  const [priceAmount, setPriceAmount] = useState('');
  const [currency, setCurrency] = useState<'UZS' | 'USD'>('UZS');

  const loadChannels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (adminChatId) {
        const res = await apiRequest<{ items: Array<Record<string, unknown>> }>(
          '/api/admin/panel/channels',
          { headers: { 'x-admin-chat-id': String(adminChatId) } },
        );
        setChannels(res.items);
      } else {
        const list = await listCollectionDocs('channels', 100);
        setChannels(
          list.sort((a, b) =>
            String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')),
          ),
        );
      }
    } catch (err) {
      setError(adminChatId ? (err instanceof Error ? err.message : 'Kanallarni yuklab bo‘lmadi.') : formatFirestoreUserMessage(err));
    } finally {
      setLoading(false);
    }
  }, [adminChatId]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Kanal nomini kiriting.');
      return;
    }
    setCreating(true);
    setError(null);
    setSuccess(null);
    try {
      if (adminChatId) {
        const res = await apiRequest<{ item: Record<string, unknown> }>(
          '/api/admin/panel/channels',
          {
            method: 'POST',
            headers: { 'x-admin-chat-id': String(adminChatId) },
            body: JSON.stringify({
              title: title.trim(),
              username: username.trim() || undefined,
              subscribers: Number(subscribers) || 0,
              priceAmount: Number(priceAmount) || 0,
              currency,
            }),
          },
        );
        setChannels((prev) => [res.item, ...prev]);
      } else {
        const id = await createQuickChannel({
          title: title.trim(),
          username: username.trim() || undefined,
          subscribers: Number(subscribers) || 0,
          priceAmount: Number(priceAmount) || 0,
          currency,
        });
        setChannels((prev) => [
          {
            id,
            title: title.trim(),
            username: username.trim() || undefined,
            subscribers: Number(subscribers) || 0,
            priceAmount: Number(priceAmount) || 0,
            currency,
            status: 'active',
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      }
      setTitle('');
      setUsername('');
      setSubscribers('');
      setPriceAmount('');
      setSuccess('Yangi kanal muvaffaqiyatli qo‘shildi.');
    } catch (err) {
      setError(adminChatId ? (err instanceof Error ? err.message : 'Kanal qo‘shib bo‘lmadi.') : formatFirestoreUserMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setError(null);
    try {
      if (adminChatId) {
        await apiRequest(`/api/admin/panel/channels/${encodeURIComponent(pendingDelete.id)}`, {
          method: 'DELETE',
          headers: { 'x-admin-chat-id': String(adminChatId) },
        });
      } else {
        await deleteCollectionDoc('channels', pendingDelete.id);
      }
      setChannels((prev) => prev.filter((c) => String(c.id) !== pendingDelete.id));
      setSuccess(`«${pendingDelete.title}» kanali o‘chirildi.`);
      setPendingDelete(null);
    } catch (err) {
      setError(adminChatId ? (err instanceof Error ? err.message : 'Kanalni o‘chirib bo‘lmadi.') : formatFirestoreUserMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Kanallar
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Reklama joylanadigan Telegram kanallari va narxlarini boshqaring
          </p>
        </div>
        <button
          type="button"
          onClick={loadChannels}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Yangilash
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadChannels} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <form
        onSubmit={handleCreate}
        className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Yangi kanal qo‘shish
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Kanal nomi *"
            required
            className="h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="@kanal_username"
            className="h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <input
            type="number"
            min="0"
            value={subscribers}
            onChange={(e) => setSubscribers(e.target.value)}
            placeholder="Obunachilar soni"
            className="h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <div className="flex gap-2">
            <input
              type="number"
              min="0"
              value={priceAmount}
              onChange={(e) => setPriceAmount(e.target.value)}
              placeholder="Narxi"
              className="flex-1 min-w-0 h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value === 'USD' ? 'USD' : 'UZS')}
              aria-label="Valyuta"
              className="h-10 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-medium"
            >
              <option value="UZS">UZS</option>
              <option value="USD">USD</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={creating}
            className="h-10 px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {creating ? 'Qo‘shilmoqda…' : 'Qo‘shish'}
          </button>
        </div>
      </form>

      {loading ? (
        <LoadingRows count={4} />
      ) : channels.length === 0 ? (
        <EmptyState
          title="Hozircha kanallar yo‘q"
          description="Yuqoridagi forma orqali birinchi Telegram kanalni qo‘shing."
        />
      ) : (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Kanal nomi</th>
                <th className="px-4 py-3 font-medium">Username</th>
                <th className="px-4 py-3 font-medium text-right">Obunachilar</th>
                <th className="px-4 py-3 font-medium text-right">Reklama narxi</th>
                <th className="px-4 py-3 font-medium">Holat</th>
                <th className="px-4 py-3 font-medium text-right">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {channels.map((ch) => {
                const id = String(ch.id ?? '');
                const name = String(ch.title ?? id);
                const subs = Number(ch.subscribers ?? 0);
                const price = Number(ch.priceAmount ?? 0);
                const cur = String(ch.currency ?? 'UZS');
                return (
                  <tr key={id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {name}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500">
                      {ch.username ? String(ch.username) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {new Intl.NumberFormat('uz-UZ').format(subs)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {price > 0 ? formatMoney(price, cur) : 'Kelishilgan'}
                    </td>
                    <td className="px-4 py-3 text-emerald-600 dark:text-emerald-400 font-medium">
                      {String(ch.status ?? 'active') === 'active' ? 'Faol' : String(ch.status)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setPendingDelete({ id, title: name })}
                        title="O‘chirish"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmModal
        open={pendingDelete !== null}
        title="Kanalni o‘chirish"
        description={
          pendingDelete
            ? `«${pendingDelete.title}» kanalini ro‘yxatdan o‘chirmoqchimisiz?`
            : ''
        }
        confirmLabel="O‘chirish"
        destructive
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
