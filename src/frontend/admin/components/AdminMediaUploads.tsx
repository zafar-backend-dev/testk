import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Copy, ExternalLink, Trash2, UploadCloud } from 'lucide-react';
import type { MediaAssetRef } from '../../../shared/types/platform';
import { apiRequest, formatBytes, formatDateTime } from '../../../shared/lib/api-client';
import {
  deleteCollectionDoc,
  listMediaAssets,
  saveMediaAssetMetadata,
} from '../../../shared/lib/firestore-db';
import { formatFirestoreUserMessage } from '../../../shared/lib/firebase';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  SuccessBanner,
} from '../../../shared/components/StateViews';

export function AdminMediaUploads({
  adminChatId,
  onUnauthorized,
}: {
  adminChatId?: number;
  onUnauthorized: () => void;
}) {
  const [assets, setAssets] = useState<MediaAssetRef[]>([]);
  const [folder, setFolder] = useState<'images' | 'videos' | 'advertisements'>('images');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (adminChatId) {
        const res = await apiRequest<{ items: MediaAssetRef[] }>(
          '/api/admin/panel/media_assets',
          { headers: { 'x-admin-chat-id': String(adminChatId) } },
        );
        setAssets(res.items);
      } else {
        const list = await listMediaAssets();
        setAssets(
          list.sort((a, b) =>
            String(b.uploadedAt ?? '').localeCompare(String(a.uploadedAt ?? '')),
          ),
        );
      }
    } catch (err) {
      setError(adminChatId ? (err instanceof Error ? err.message : 'Media fayllarni yuklab bo‘lmadi.') : formatFirestoreUserMessage(err));
    } finally {
      setLoading(false);
    }
  }, [adminChatId]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setSuccess(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('folder', folder);
      const res = await apiRequest<{ asset: MediaAssetRef }>('/api/upload', {
        method: 'POST',
        body: form,
        headers: adminChatId ? { 'x-admin-chat-id': String(adminChatId) } : undefined,
        onUnauthorized,
      });
      if (adminChatId) {
        const savedRes = await apiRequest<{ item: MediaAssetRef }>('/api/admin/panel/media', {
          method: 'POST',
          headers: { 'x-admin-chat-id': String(adminChatId) },
          body: JSON.stringify({ asset: res.asset }),
        });
        setAssets((prev) => [savedRes.item, ...prev]);
        setSuccess('Fayl muvaffaqiyatli yuklandi.');
      } else {
        const docId = await saveMediaAssetMetadata(res.asset);
        const saved: MediaAssetRef = { ...res.asset, id: docId };
        setAssets((prev) => [saved, ...prev]);
        setSuccess(
          `Fayl yopiq Telegram kanalga yuklandi va file_id Firestore’ga saqlandi.`,
        );
      }
    } catch (err) {
      setError(adminChatId ? (err instanceof Error ? err.message : 'Fayl yuklab bo‘lmadi.') : formatFirestoreUserMessage(err));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDelete = async (asset: MediaAssetRef) => {
    if (!asset.id) return;
    setError(null);
    try {
      if (adminChatId) {
        await apiRequest(`/api/admin/panel/media/${encodeURIComponent(asset.id)}`, {
          method: 'DELETE',
          headers: { 'x-admin-chat-id': String(adminChatId) },
        });
        setAssets((prev) => prev.filter((a) => a.id !== asset.id));
        setSuccess('Media fayl o‘chirildi.');
      } else {
        await deleteCollectionDoc('media_assets', asset.id);
        setAssets((prev) => prev.filter((a) => a.id !== asset.id));
        setSuccess('Media yozuvi Firestore indeksidan o‘chirildi.');
      }
    } catch (err) {
      setError(adminChatId ? (err instanceof Error ? err.message : 'Media faylni o‘chirib bo‘lmadi.') : formatFirestoreUserMessage(err));
    }
  };

  const copyFileId = async (fileId: string) => {
    try {
      await navigator.clipboard.writeText(fileId);
      setSuccess('Telegram file_id nusxalandi.');
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Media yuklash (Telegram file_id)
        </h2>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Fayl yopiq Telegram kanalga yuboriladi, olingan <span className="font-mono">file_id</span> esa Firestore’da saqlanadi va <span className="font-mono">/api/media/:fileId</span> orqali ko‘rsatiladi
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadAssets} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {(['images', 'videos', 'advertisements'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFolder(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors ${
                folder === f
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <label className="flex flex-col items-center justify-center gap-2 min-h-[120px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 cursor-pointer hover:border-blue-400 transition-colors p-4 text-center">
          <UploadCloud className="w-6 h-6 text-slate-400" />
          <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
            {uploading ? 'Telegram kanalga yuklanmoqda…' : `Rasm, video yoki fayl tanlash (${folder})`}
          </span>
          <span className="text-xs text-slate-500">
            JPEG, PNG, WebP, GIF, MP4, WebM, PDF · maks. 20 MB (Telegram Bot API limiti)
          </span>
          <input
            type="file"
            disabled={uploading}
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,application/pdf"
            onChange={handleUpload}
            className="sr-only"
          />
        </label>
      </div>

      {loading ? (
        <LoadingRows count={4} />
      ) : assets.length === 0 ? (
        <EmptyState
          title="Hozircha media fayllar yo‘q"
          description="Birinchi rasm yoki videoni yuklang — u yopiq Telegram kanalga saqlanadi va file_id bu yerda ko‘rinadi."
        />
      ) : (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Ko‘rinish</th>
                <th className="px-4 py-3 font-medium">Fayl</th>
                <th className="px-4 py-3 font-medium">Telegram file_id</th>
                <th className="px-4 py-3 font-medium text-right">Hajmi</th>
                <th className="px-4 py-3 font-medium text-right">Sana</th>
                <th className="px-4 py-3 font-medium text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {assets.map((asset) => {
                const fileId = asset.telegramFileId ?? '';
                const url = asset.mediaUrl ?? `/api/media/${encodeURIComponent(fileId)}`;
                const isImage = asset.mimeType.startsWith('image/');
                return (
                  <tr key={asset.id ?? fileId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5">
                      {isImage ? (
                        <img
                          src={url}
                          alt={asset.fileName}
                          className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                          loading="lazy"
                        />
                      ) : (
                        <span className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">
                          {asset.mimeType.split('/')[1]?.slice(0, 4) ?? 'FILE'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100 max-w-[180px] truncate">
                      {asset.fileName}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500 max-w-[200px] truncate">
                      {fileId}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatBytes(asset.sizeBytes)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(asset.uploadedAt)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => copyFileId(fileId)}
                          title="file_id nusxalash"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          title="Ochish"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        {asset.id && (
                          <button
                            type="button"
                            onClick={() => handleDelete(asset)}
                            title="Indeksdan o‘chirish"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
