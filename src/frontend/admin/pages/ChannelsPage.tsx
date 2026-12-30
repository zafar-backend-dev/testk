import { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { formatMoney, formatShortDate } from '../../../shared/types/client-admin';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  BottomSheet,
  ConfirmSheet,
  EmptyCard,
  PageHeader,
  SkeletonCards,
  StatusText,
  TextField,
} from '../components/mobile/MobileUI';

export function ChannelsPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [channels, setChannels] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Record<string, unknown> | null>(null);

  const [title, setTitle] = useState('');
  const [telegramChannelId, setTelegramChannelId] = useState('');
  const [username, setUsername] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [subscribers, setSubscribers] = useState('0');
  const [priceAmount, setPriceAmount] = useState('0');
  const [currency, setCurrency] = useState<'UZS' | 'USD'>('UZS');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/channels', ctx);
      setChannels(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kanallarni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setTelegramChannelId('');
    setUsername('');
    setInviteLink('');
    setSubscribers('0');
    setPriceAmount('0');
    setCurrency('UZS');
    setSheetOpen(true);
  };

  const openEdit = (ch: Record<string, unknown>) => {
    setEditing(ch);
    setTitle(String(ch.title ?? ''));
    setTelegramChannelId(String(ch.telegramChannelId ?? ''));
    setUsername(String(ch.username ?? ''));
    setInviteLink(String(ch.inviteLink ?? ''));
    setSubscribers(String(ch.subscribers ?? 0));
    setPriceAmount(String(ch.priceAmount ?? 0));
    setCurrency(String(ch.currency ?? 'UZS') === 'USD' ? 'USD' : 'UZS');
    setSheetOpen(true);
  };

  const saveChannel = async () => {
    setBusy(true);
    setError(null);
    try {
      const payload = {
        title: title.trim(),
        telegramChannelId: telegramChannelId.trim() || undefined,
        username: username.trim() || undefined,
        inviteLink: inviteLink.trim() || undefined,
        subscribers: Number(subscribers) || 0,
        priceAmount: Number(priceAmount) || 0,
        currency,
      };
      if (editing) {
        const res = await clientAdminRequest<{ item: Record<string, unknown> }>(
          `/channels/${encodeURIComponent(String(editing.id))}`,
          ctx,
          { method: 'PATCH', body: JSON.stringify(payload) },
        );
        setChannels((prev) => prev.map((c) => (String(c.id) === String(res.item.id) ? res.item : c)));
        setSuccess('Kanal yangilandi.');
      } else {
        const res = await clientAdminRequest<{ item: Record<string, unknown> }>('/channels', ctx, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setChannels((prev) => [res.item, ...prev]);
        setSuccess('Yangi kanal qo‘shildi.');
      }
      setSheetOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kanalni saqlab bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  const checkRights = async (ch: Record<string, unknown>) => {
    setCheckingId(String(ch.id));
    setError(null);
    setSuccess(null);
    try {
      const res = await clientAdminRequest<{
        item: Record<string, unknown>;
        check: { isAdmin: boolean; canPost: boolean; subscribers: number };
      }>(`/channels/${encodeURIComponent(String(ch.id))}/check`, ctx, { method: 'POST' });
      setChannels((prev) => prev.map((c) => (String(c.id) === String(res.item.id) ? res.item : c)));
      setSuccess(
        res.check.canPost
          ? `Kanal tekshirildi: bot admin, obunachilar ${res.check.subscribers}.`
          : 'Kanal topildi, lekin botda xabar joylash huquqi yo‘q!',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kanalni tekshirib bo‘lmadi.');
    } finally {
      setCheckingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await clientAdminRequest(`/channels/${encodeURIComponent(String(deleteTarget.id))}`, ctx, {
        method: 'DELETE',
      });
      setChannels((prev) => prev.filter((c) => String(c.id) !== String(deleteTarget.id)));
      setDeleteTarget(null);
      setSuccess('Kanal o‘chirildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'O‘chirib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Telegram kanallar"
        subtitle={`${channels.length} ta kanal`}
        action={
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[44px] px-3.5 rounded-xl bg-blue-600 text-white text-xs font-medium inline-flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Kanal
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {loading ? (
        <SkeletonCards count={3} />
      ) : channels.length === 0 ? (
        <EmptyCard
          title="Kanallar hali qo‘shilmagan"
          description="Reklama joylash uchun kanal qo‘shing va botni kanalga administrator qiling."
        />
      ) : (
        <div className="space-y-2.5">
          {channels.map((ch) => {
            const canPost = Boolean(ch.canPostMessages);
            return (
              <div
                key={String(ch.id)}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {String(ch.title)}
                    </h3>
                    <p className="text-xs font-mono text-slate-500 truncate">
                      {String(ch.username || ch.telegramChannelId || 'ID kiritilmagan')}
                    </p>
                  </div>
                  <StatusText
                    label={canPost ? 'Bot admin' : 'Tekshirilmagan'}
                    tone={canPost ? 'green' : 'amber'}
                  />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                  Obunachilar: {Number(ch.subscribers ?? 0).toLocaleString()} · Narx:{' '}
                  {formatMoney(Number(ch.priceAmount ?? 0), String(ch.currency ?? 'UZS'))}
                </p>
                {Boolean(ch.lastCheckedAt) && (
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Tekshirilgan: {formatShortDate(ch.lastCheckedAt)}
                  </p>
                )}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={checkingId === String(ch.id)}
                    onClick={() => checkRights(ch)}
                    className="min-h-[42px] rounded-xl bg-blue-50 dark:bg-blue-950/40 text-xs font-medium text-blue-700 dark:text-blue-300 inline-flex items-center justify-center gap-1"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Tekshir
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(ch)}
                    className="min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    Tahrir
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(ch)}
                    className="min-h-[42px] rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs font-medium text-rose-600 dark:text-rose-400"
                  >
                    O‘chir
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BottomSheet
        open={sheetOpen}
        title={editing ? 'Kanalni tahrirlash' : 'Yangi kanal qo‘shish'}
        onClose={() => setSheetOpen(false)}
        footer={
          <button
            type="button"
            disabled={busy || title.trim().length < 2}
            onClick={saveChannel}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50"
          >
            {busy ? 'Saqlanmoqda…' : 'Saqlash'}
          </button>
        }
      >
        <div className="space-y-3">
          <TextField label="Kanal nomi" value={title} onChange={setTitle} required />
          <TextField label="Telegram Channel ID (masalan -100...)" value={telegramChannelId} onChange={setTelegramChannelId} />
          <TextField label="Username (masalan @kanal)" value={username} onChange={setUsername} />
          <TextField label="Havola (ixtiyoriy)" value={inviteLink} onChange={setInviteLink} inputMode="url" />
          <div className="grid grid-cols-2 gap-2">
            <TextField label="Obunachilar" value={subscribers} onChange={setSubscribers} type="number" inputMode="numeric" />
            <TextField label="Standart narx" value={priceAmount} onChange={setPriceAmount} type="number" inputMode="numeric" />
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Valyuta</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value === 'USD' ? 'USD' : 'UZS')}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="UZS">UZS</option>
              <option value="USD">USD</option>
            </select>
          </label>
        </div>
      </BottomSheet>

      <ConfirmSheet
        open={Boolean(deleteTarget)}
        title="Kanalni o‘chirish"
        message={`"${String(deleteTarget?.title ?? '')}" kanalini ro‘yxatdan o‘chirmoqchimisiz?`}
        confirmLabel="O‘chirish"
        danger
        busy={busy}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
