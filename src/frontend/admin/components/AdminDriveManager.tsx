import { useCallback, useEffect, useState } from 'react';
import {
  CloudUpload,
  ExternalLink,
  Folder,
  FolderPlus,
  RefreshCw,
} from 'lucide-react';
import type {
  DriveFileMetadata,
  DriveStructureSummary,
} from '../../../shared/types/platform';
import { apiRequest, formatBytes, formatDateTime } from '../../../shared/lib/api-client';
import { ConfirmModal } from '../../../shared/components/ConfirmModal';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  SuccessBanner,
} from '../../../shared/components/StateViews';

export function AdminDriveManager({
  onRefreshSession,
  onUnauthorized,
}: {
  onRefreshSession: () => Promise<void>;
  onUnauthorized: () => void;
}) {
  const [structure, setStructure] = useState<DriveStructureSummary | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<{
    path: string;
    id: string;
  } | null>(null);
  const [folderFiles, setFolderFiles] = useState<DriveFileMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [filesLoading, setFilesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'init' | 'sync' | null>(null);
  const [busy, setBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ structure: DriveStructureSummary }>(
        '/api/drive/status',
        { onUnauthorized },
      );
      setStructure(res.structure);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Drive holatini olishda xatolik');
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const openFolder = async (path: string, id: string) => {
    setSelectedFolder({ path, id });
    setFilesLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ files: DriveFileMetadata[] }>(
        `/api/drive/folders/${encodeURIComponent(id)}/files`,
        { onUnauthorized },
      );
      setFolderFiles(res.files);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Papka tarkibini o‘qishda xatolik');
    } finally {
      setFilesLoading(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setBusy(true);
    setError(null);
    try {
      if (confirmAction === 'init') {
        const res = await apiRequest<{ createdFolders: string[]; alreadyExisted: boolean }>(
          '/api/drive/init',
          { method: 'POST', onUnauthorized },
        );
        setSuccess(
          res.alreadyExisted
            ? `Tuzilma tekshirildi. Yangi yaratilgan papkalar: ${res.createdFolders.length} ta.`
            : `AD_PLATFORM papkalar va db.json muvaffaqiyatli yaratildi.`,
        );
        await onRefreshSession();
        await loadStatus();
      } else if (confirmAction === 'sync') {
        const report = await apiRequest<{
          syncedFiles: Array<unknown>;
          failedFiles: Array<{ localPath: string; error: string }>;
        }>('/api/drive/sync-source', {
          method: 'POST',
          onUnauthorized,
        });
        setSuccess(
          `Source code sinxronizatsiyasi yakunlandi: ${report.syncedFiles.length} ta fayl yuklandi/yangilandi${
            report.failedFiles.length > 0 ? `, ${report.failedFiles.length} ta xatolik` : ''
          }.`,
        );
        if (selectedFolder) {
          await openFolder(selectedFolder.path, selectedFolder.id);
        }
      }
      setConfirmAction(null);
    } catch (err) {
      setConfirmAction(null);
      setError(err instanceof Error ? err.message : 'Amalni bajarishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Google Drive boshqaruvi
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Haqiqiy <span className="font-mono">{structure?.rootFolderName ?? 'AD_PLATFORM'}</span> papka tuzilmasi va source code sinxronizatsiyasi
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
          <button
            type="button"
            onClick={() => setConfirmAction('init')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" />
            Papkalar yaratish
          </button>
          <button
            type="button"
            onClick={() => setConfirmAction('sync')}
            disabled={!structure?.initialized}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <CloudUpload className="w-4 h-4" />
            Source code sinxronlash
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadStatus} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {loading && !structure ? (
        <LoadingRows count={6} />
      ) : structure ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Folder tree */}
          <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Papka daraxti ({Object.keys(structure.folders).length} / {Object.keys(structure.folders).length + structure.missingFolders.length})
              </span>
              <span className="font-mono text-[11px] text-slate-500 truncate max-w-[160px]">
                {structure.rootFolderId ?? 'mavjud emas'}
              </span>
            </div>
            {Object.keys(structure.folders).length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="AD_PLATFORM topilmadi"
                  description="Papkalar daraxtini yaratish uchun 'Papkalar yaratish' tugmasini bosing."
                />
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
                {Object.entries(structure.folders)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([path, id]) => {
                    const active = selectedFolder?.id === id;
                    return (
                      <li key={path}>
                        <button
                          type="button"
                          onClick={() => openFolder(path, id)}
                          className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left text-xs transition-colors ${
                            active
                              ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Folder className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-mono truncate">{path}</span>
                          </span>
                          <span className="font-mono text-[10px] text-slate-400 shrink-0">
                            {id.slice(0, 8)}…
                          </span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
            )}
          </div>

          {/* Selected folder files */}
          <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 font-mono">
                {selectedFolder
                  ? `${structure.rootFolderName}/${selectedFolder.path}`
                  : 'Papka tarkibi'}
              </span>
            </div>
            <div className="p-4">
              {!selectedFolder ? (
                <EmptyState
                  title="Papka tanlang"
                  description="Google Drive ichidagi haqiqiy fayllarni ko‘rish uchun chap tomondagi istalgan papkani bosing."
                />
              ) : filesLoading ? (
                <LoadingRows count={4} />
              ) : folderFiles.length === 0 ? (
                <EmptyState
                  title="Bu papka bo‘sh"
                  description="Hozircha bu papkaga hech qanday fayl yuklanmagan."
                />
              ) : (
                <div className="overflow-x-auto -mx-4">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Nomi</th>
                        <th className="px-4 py-2.5 font-medium text-right">Hajmi</th>
                        <th className="px-4 py-2.5 font-medium text-right">Yangilangan</th>
                        <th className="px-4 py-2.5 font-medium text-right">Havola</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {folderFiles.map((file) => (
                        <tr key={file.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-2.5 font-mono text-slate-900 dark:text-slate-100 max-w-[240px] truncate">
                            {file.name}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {file.mimeType.includes('folder') ? 'Papka' : formatBytes(file.size)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-500 whitespace-nowrap tabular-nums">
                            {formatDateTime(file.modifiedTime)}
                          </td>
                          <td className="px-4 py-2.5 text-right whitespace-nowrap">
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                Ochish
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={confirmAction !== null}
        title={
          confirmAction === 'sync'
            ? 'Manba kodlarini Google Drive’ga sinxronlash'
            : 'AD_PLATFORM papkalarini yaratish/tekshirish'
        }
        description={
          confirmAction === 'sync'
            ? 'Loyihadagi barcha ruxsat etilgan source code fayllari (backend, frontend, telegram-bots, documentation, schema.json) AD_PLATFORM papkalariga yuklanadi yoki yangilanadi. .env va maxfiy fayllar yuklanmaydi.'
            : 'Yetishmayotgan AD_PLATFORM papkalari va boshlang‘ich db.json/schema.json fayllari Google Drive’da yaratiladi. Mavjud db.json ustidan yozilmaydi.'
        }
        confirmLabel={confirmAction === 'sync' ? 'Sinxronlashni boshlash' : 'Bajarish'}
        busy={busy}
        onConfirm={executeConfirmedAction}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
