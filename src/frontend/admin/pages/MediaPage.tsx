import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { Copy, Search, UploadCloud } from 'lucide-react';
import { apiRequest, formatBytes } from '../../../shared/lib/api-client';
import { formatShortDate } from '../../../shared/types/client-admin';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import {
  clientAdminHeaders,
  clientAdminRequest,
  type ClientAdminApiCtx,
} from '../lib/client-admin-api';
import {
  BottomSheet,
  ConfirmSheet,
  EmptyCard,
  FilterStrip,
  PageHeader,
  SkeletonCards,
  TextField,
} from '../components/mobile/MobileUI';

export function MediaPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [assets, setAssets] = useState<Array<Record<string, unknown>>>([]);
  const [tab, setTab] = useState<'all' | 'image' | 'video'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<{ items: Array<Record<string, unknown>> }>(
        '/media-library',
        ctx,
      );
      setAssets(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media fayllarni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      const mime = String(a.mimeType ?? '');
      if (tab === 'image' && !mime.startsWith('image/')) return false;
      if (tab === 'video' && !mime.startsWith('video/')) return false;
      if (!q) return true;
      return (
        String(a.title ?? a.fileName ?? '').toLowerCase().includes(q) ||
        String(a.telegramFileId ?? '').toLowerCase().includes(q)
      );
    });
  }, [assets, tab, search]);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setSuccess(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('folder', file.type.startsWith('video/') ? 'videos' : 'images');
      const res = await apiRequest<{ asset: Record<string, unknown> }>('/api/upload', {
        method: 'POST',
        body: form,
        headers: clientAdminHeaders(ctx.adminChatId),
        onUnauthorized: ctx.onUnauthorized,
      });
      await clientAdminRequest('/media', ctx, {
        method: 'POST',
        body: JSON.stringify({ asset: res.asset }),
      });
      setSuccess('Fayl Telegram kanalga yuklandi va kutubxonaga qo‘shildi.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fayl yuklab bo‘lmadi.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const copyFileId = async (fid: string) => {
    try {
      await navigator.clipboard.writeText(fid);
      setSuccess('Telegram file_id nusxalandi.');
    } catch {
      // Clipboard blocked
    }
  };

  const saveEdit = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await clientAdminRequest(`/media/${encodeURIComponent(String(selected.id))}`, ctx, {
        method: 'PATCH',
        body: JSON.stringify({ title: editTitle.trim() }),
      });
      await load();
      setSelected(null);
      setSuccess('Media ma’lumoti yangilandi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlab bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await clientAdminRequest(`/media/${encodeURIComponent(String(deleteTarget.id))}`, ctx, {
        method: 'DELETE',
      });
      setAssets((prev) => prev.filter((a) => String(a.id) !== String(deleteTarget.id)));
      setDeleteTarget(null);
      setSelected(null);
      setSuccess('Media fayl o‘chirildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'O‘chirib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Media kutubxonasi"
        subtitle={`${assets.length} ta fayl · Telegram file_id`}
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <label className="flex items-center justify-center gap-2 min-h-[56px] rounded-2xl border border-dashed border-blue-400 dark:border-blue-700 bg-blue-50/50 dark:bg-blue-950/20 text-sm font-medium text-blue-700 dark:text-blue-300 cursor-pointer px-4">
        <UploadCloud className="w-5 h-5" />
        <span>{uploading ? 'Yuklanmoqda…' : 'Rasm yoki video yuklash'}</span>
        <input
          type="file"
          disabled={uploading}
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,application/pdf"
          onChange={handleUpload}
          className="sr-only"
        />
      </label>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Nomi yoki file_id…"
          className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
        />
      </div>

      <FilterStrip
        items={[
          { id: 'all', label: 'Barchasi', count: assets.length },
          { id: 'image', label: 'Rasmlar' },
          { id: 'video', label: 'Videolar' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {loading ? (
        <SkeletonCards count={3} />
      ) : filtered.length === 0 ? (
        <EmptyCard title="Media fayllar yo‘q" description="Birinchi rasm yoki videoni yuklang." />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((a) => {
            const fid = String(a.telegramFileId ?? '');
            const url = String(a.mediaUrl ?? `/api/media/${encodeURIComponent(fid)}`);
            const isImg = String(a.mimeType ?? '').startsWith('image/');
            const used = Array.isArray(a.usedInAds) ? a.usedInAds : [];
            return (
              <button
                key={String(a.id)}
                type="button"
                onClick={() => {
                  setSelected(a);
                  setEditTitle(String(a.title ?? a.fileName ?? ''));
                }}
                className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-3 active:scale-[0.99]"
              >
                {isImg ? (
                  <img
                    src={url}
                    alt={String(a.fileName ?? 'Media')}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-xl object-cover shrink-0 bg-slate-100 dark:bg-slate-800"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] font-mono shrink-0 text-slate-600 dark:text-slate-300">
                    {String(a.mimeType ?? 'FILE').split('/')[1]?.slice(0, 4) ?? 'FILE'}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {String(a.title ?? a.fileName ?? 'Media')}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 truncate">{fid}</p>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    {formatBytes(Number(a.sizeBytes ?? 0))} · {used.length} ta e’londa
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <BottomSheet
        open={Boolean(selected)}
        title="Media tafsiloti"
        onClose={() => setSelected(null)}
        footer={
          selected && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(selected)}
                className="min-h-[44px] rounded-xl bg-rose-600 text-white text-sm font-medium"
              >
                O‘chirish
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={saveEdit}
                className="min-h-[44px] rounded-xl bg-blue-600 text-white text-sm font-medium"
              >
                Saqlash
              </button>
            </div>
          )
        }
      >
        {selected && (
          <div className="space-y-3 text-xs">
            <TextField label="Sarlavha" value={editTitle} onChange={setEditTitle} />
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 flex items-center justify-between gap-2">
              <span className="font-mono text-slate-600 dark:text-slate-400 truncate">
                {String(selected.telegramFileId ?? '')}
              </span>
              <button
                type="button"
                onClick={() => copyFileId(String(selected.telegramFileId ?? ''))}
                className="min-w-[40px] min-h-[40px] rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0"
                aria-label="Nusxalash"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-500 tabular-nums">
              Yuklangan: {formatShortDate(selected.uploadedAt)} · Hajm: {formatBytes(Number(selected.sizeBytes ?? 0))}
            </p>
          </div>
        )}
      </BottomSheet>

      <ConfirmSheet
        open={Boolean(deleteTarget)}
        title="Media faylni o‘chirish"
        message="Bu fayl kutubxona indeksidan o‘chiriladi."
        confirmLabel="O‘chirish"
        danger
        busy={busy}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
