import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  BottomSheet,
  ConfirmSheet,
  EmptyCard,
  PageHeader,
  SkeletonCards,
  TextAreaField,
  TextField,
  ToggleRow,
} from '../components/mobile/MobileUI';

export function TemplatesPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Record<string, unknown> | null>(null);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<'ad_post' | 'channel_post'>('ad_post');
  const [content, setContent] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [includeBotButton, setIncludeBotButton] = useState(true);
  const [botButtonLabel, setBotButtonLabel] = useState('E’lon berish');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/templates', ctx);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shablonlarni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setKind('ad_post');
    setContent('');
    setHashtags('');
    setContactInfo('');
    setIncludeBotButton(true);
    setBotButtonLabel('E’lon berish');
    setSheetOpen(true);
  };

  const openEdit = (t: Record<string, unknown>) => {
    setEditing(t);
    setName(String(t.name ?? ''));
    setKind(t.kind === 'channel_post' ? 'channel_post' : 'ad_post');
    setContent(String(t.content ?? ''));
    setHashtags(Array.isArray(t.hashtags) ? t.hashtags.join(' ') : '');
    setContactInfo(String(t.contactInfo ?? ''));
    setIncludeBotButton(t.includeBotButton !== false);
    setBotButtonLabel(String(t.botButtonLabel ?? 'E’lon berish'));
    setSheetOpen(true);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        kind,
        content: content.trim(),
        hashtags: hashtags
          .split(/[\s,]+/)
          .map((h) => h.trim())
          .filter(Boolean)
          .map((h) => (h.startsWith('#') ? h : `#${h}`)),
        contactInfo: contactInfo.trim(),
        includeBotButton,
        botButtonLabel: botButtonLabel.trim() || 'E’lon berish',
      };
      if (editing) {
        await clientAdminRequest(`/templates/${encodeURIComponent(String(editing.id))}`, ctx, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setSuccess('Shablon yangilandi.');
      } else {
        await clientAdminRequest('/templates', ctx, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccess('Shablon yaratildi.');
      }
      setSheetOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shablonni saqlab bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await clientAdminRequest(`/templates/${encodeURIComponent(String(deleteTarget.id))}`, ctx, {
        method: 'DELETE',
      });
      setDeleteTarget(null);
      setSuccess('Shablon o‘chirildi.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'O‘chirib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reklama shablonlari"
        subtitle="Faqat kanal postlari uchun (Super Admin bot xabarlaridan alohida)"
        action={
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[44px] px-3.5 rounded-xl bg-blue-600 text-white text-xs font-medium inline-flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Shablon
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {loading ? (
        <SkeletonCards count={3} />
      ) : items.length === 0 ? (
        <EmptyCard title="Shablonlar yo‘q" description="Kanal postlari uchun standart dizayn va hashtag shablonini yarating." />
      ) : (
        <div className="space-y-2.5">
          {items.map((t) => (
            <div key={String(t.id)} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {String(t.name)}
                </h3>
                <span className="text-slate-500">
                  {t.kind === 'channel_post' ? 'Kanal posti' : 'E’lon posti'}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 whitespace-pre-wrap line-clamp-3">
                {String(t.content)}
              </p>
              {Array.isArray(t.hashtags) && t.hashtags.length > 0 && (
                <p className="text-blue-600 dark:text-blue-400 truncate">
                  {t.hashtags.join(' ')}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openEdit(t)}
                  className="min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 font-medium text-slate-800 dark:text-slate-200"
                >
                  Tahrirlash
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(t)}
                  className="min-h-[42px] rounded-xl bg-rose-50 dark:bg-rose-950/40 font-medium text-rose-600 dark:text-rose-400"
                >
                  O‘chirish
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <BottomSheet
        open={sheetOpen}
        title={editing ? 'Shablonni tahrirlash' : 'Yangi shablon'}
        onClose={() => setSheetOpen(false)}
        footer={
          <button
            type="button"
            disabled={busy || name.trim().length < 2 || content.trim().length < 5}
            onClick={save}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50"
          >
            Saqlash
          </button>
        }
      >
        <div className="space-y-3">
          <TextField label="Shablon nomi" value={name} onChange={setName} required />
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Turi</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value === 'channel_post' ? 'channel_post' : 'ad_post')}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="ad_post">E’lon posti</option>
              <option value="channel_post">Kanal posti</option>
            </select>
          </label>
          <TextAreaField label="Post matni" value={content} onChange={setContent} rows={4} required />
          <TextField label="Hashtaglar" value={hashtags} onChange={setHashtags} placeholder="#reklama #elon #toshkent" />
          <TextField label="Aloqa ma’lumotlari" value={contactInfo} onChange={setContactInfo} placeholder="@admin yoki +998..." />
          <ToggleRow
            label="Mijoz botiga tugma qo‘shish"
            checked={includeBotButton}
            onChange={setIncludeBotButton}
          />
          {includeBotButton && (
            <TextField label="Tugma matni" value={botButtonLabel} onChange={setBotButtonLabel} />
          )}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-1 text-xs">
            <p className="font-semibold text-slate-500">Oldindan ko‘rish</p>
            <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">{content || 'Post matni…'}</p>
            {contactInfo && <p className="text-slate-600 dark:text-slate-400">Aloqa: {contactInfo}</p>}
            {hashtags && <p className="text-blue-600 dark:text-blue-400">{hashtags}</p>}
          </div>
        </div>
      </BottomSheet>

      <ConfirmSheet
        open={Boolean(deleteTarget)}
        title="Shablonni o‘chirish"
        message={`"${String(deleteTarget?.name ?? '')}" shablonini o‘chirmoqchimisiz?`}
        confirmLabel="O‘chirish"
        danger
        busy={busy}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
