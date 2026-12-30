import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { formatShortDate } from '../../../shared/types/client-admin';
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
  TextField,
  ToggleRow,
} from '../components/mobile/MobileUI';

type TicketFilter = 'all' | 'new' | 'pending' | 'answered' | 'closed';

export function SupportPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [tab, setTab] = useState<TicketFilter>('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [replyText, setReplyText] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [sendTelegram, setSendTelegram] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/support', ctx);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Murojaatlarni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = items.filter((t) => (tab === 'all' ? true : String(t.status) === tab));

  const createTicket = async () => {
    setBusy(true);
    setError(null);
    try {
      await clientAdminRequest('/support', ctx, {
        method: 'POST',
        body: JSON.stringify({ subject: subject.trim(), message: message.trim() }),
      });
      setCreateOpen(false);
      setSubject('');
      setMessage('');
      setSuccess('Murojaat yaratildi.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yaratib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async () => {
    if (!selected || !replyText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await clientAdminRequest<{ item: Record<string, unknown>; sentToTelegram: boolean }>(
        `/support/${encodeURIComponent(String(selected.id))}/reply`,
        ctx,
        {
          method: 'POST',
          body: JSON.stringify({
            message: replyText.trim(),
            isInternal,
            sendToTelegram: !isInternal && sendTelegram,
          }),
        },
      );
      setSelected(res.item);
      setReplyText('');
      await load();
      setSuccess(
        isInternal
          ? 'Ichki izoh saqlandi.'
          : res.sentToTelegram
            ? 'Javob saqlandi va Telegramga yuborildi.'
            : 'Javob saqlandi.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Javob yuborib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  const closeTicket = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await clientAdminRequest(`/support/${encodeURIComponent(String(selected.id))}`, ctx, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'closed' }),
      });
      setSelected(null);
      await load();
      setSuccess('Murojaat yopildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yopib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Mijozlar bilan aloqa"
        subtitle={`${items.length} ta murojaat`}
        action={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="min-h-[44px] px-3.5 rounded-xl bg-blue-600 text-white text-xs font-medium inline-flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Yangi
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <FilterStrip
        items={[
          { id: 'all', label: 'Barchasi', count: items.length },
          { id: 'new', label: 'Yangi' },
          { id: 'pending', label: 'Kutilmoqda' },
          { id: 'answered', label: 'Javob berilgan' },
          { id: 'closed', label: 'Yopilgan' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {loading ? (
        <SkeletonCards count={3} />
      ) : filtered.length === 0 ? (
        <EmptyCard title="Murojaatlar yo‘q" description="Mijozlardan kelgan savollar shu yerda ko‘rinadi." />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((t) => {
            const st = String(t.status ?? 'new');
            return (
              <button
                key={String(t.id)}
                type="button"
                onClick={() => {
                  setSelected(t);
                  setReplyText('');
                  setIsInternal(false);
                }}
                className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {String(t.subject)}
                  </p>
                  <StatusText
                    label={st}
                    tone={st === 'answered' ? 'green' : st === 'closed' ? 'muted' : 'amber'}
                  />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                  {String(t.message)}
                </p>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {String(t.customerName ?? 'Mijoz')} · {formatShortDate(t.createdAt)}
                </p>
              </button>
            );
          })}
        </div>
      )}

      <BottomSheet
        open={Boolean(selected)}
        title={String(selected?.subject ?? 'Murojaat')}
        onClose={() => setSelected(null)}
        footer={
          selected && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={closeTicket}
                className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Yopish
              </button>
              <button
                type="button"
                disabled={busy || !replyText.trim()}
                onClick={sendReply}
                className="min-h-[44px] rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50"
              >
                {isInternal ? 'Izoh saqlash' : 'Javob berish'}
              </button>
            </div>
          )
        }
      >
        {selected && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 space-y-1">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {String(selected.customerName ?? 'Mijoz')}
              </p>
              <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{String(selected.message)}</p>
            </div>

            {Array.isArray(selected.replies) &&
              selected.replies.map((r: Record<string, unknown>) => (
                <div key={String(r.id)} className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 p-3 space-y-1">
                  <p className="text-slate-900 dark:text-slate-100">{String(r.message)}</p>
                  <p className="text-slate-500 tabular-nums">
                    {String(r.authorName)} · {formatShortDate(r.createdAt)}
                    {r.sentToTelegram ? ' · Telegramga yuborildi' : ''}
                  </p>
                </div>
              ))}

            <TextAreaField label="Javob yoki izoh" value={replyText} onChange={setReplyText} rows={3} />
            <ToggleRow label="Ichki izoh (mijoz ko‘rmaydi)" checked={isInternal} onChange={setIsInternal} />
            {!isInternal && (
              <ToggleRow label="Telegram orqali ham yuborish" checked={sendTelegram} onChange={setSendTelegram} />
            )}
          </div>
        )}
      </BottomSheet>

      <BottomSheet
        open={createOpen}
        title="Yangi murojaat yaratish"
        onClose={() => setCreateOpen(false)}
        footer={
          <button
            type="button"
            disabled={busy || subject.trim().length < 2 || message.trim().length < 3}
            onClick={createTicket}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50"
          >
            Yaratish
          </button>
        }
      >
        <div className="space-y-3">
          <TextField label="Mavzu" value={subject} onChange={setSubject} required />
          <TextAreaField label="Xabar matni" value={message} onChange={setMessage} rows={4} required />
        </div>
      </BottomSheet>
    </div>
  );
}
