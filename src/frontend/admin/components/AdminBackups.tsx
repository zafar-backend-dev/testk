import { useState, type ChangeEvent } from 'react';
import { Download, FileJson, Upload } from 'lucide-react';
import {
  exportDatabaseBackupJson,
  restoreCollectionFromJson,
  type BackupPayload,
} from '../../../shared/lib/firestore-db';
import { ALL_COLLECTIONS, type CollectionName } from '../../../shared/types/platform';
import { formatFirestoreUserMessage } from '../../../shared/lib/firebase';
import { ConfirmModal } from '../../../shared/components/ConfirmModal';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';

const RESTORABLE_COLLECTIONS: ReadonlySet<string> = new Set<string>([
  ...ALL_COLLECTIONS,
  'media_assets',
]);

export function AdminBackups() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const [lastExportStats, setLastExportStats] = useState<{
    fileName: string;
    totalDocs: number;
    exportedAt: string;
  } | null>(null);

  const handleDownloadJson = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = await exportDatabaseBackupJson();
      const totalDocs = Object.values(payload.collections).reduce(
        (sum, list) => sum + list.length,
        0,
      );
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const fileName = `ad-platform-firestore-backup-${stamp}.json`;
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setLastExportStats({ fileName, totalDocs, exportedAt: payload.exportedAt });
      setSuccess(`Zaxira fayl yuklab olindi: ${fileName} (${totalDocs} ta hujjat).`);
    } catch (err) {
      setError(formatFirestoreUserMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePickJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSuccess(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<BackupPayload>;
      if (!parsed.collections || typeof parsed.collections !== 'object') {
        throw new Error('JSON faylda "collections" bo‘limi topilmadi.');
      }
      setPendingRestore({
        schemaVersion: String(parsed.schemaVersion ?? '2.0.0'),
        exportedAt: String(parsed.exportedAt ?? new Date().toISOString()),
        database: 'firebase_firestore',
        collections: parsed.collections as Record<string, Array<Record<string, unknown>>>,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'JSON faylni o‘qib bo‘lmadi.');
    } finally {
      e.target.value = '';
    }
  };

  const confirmRestore = async () => {
    if (!pendingRestore) return;
    setBusy(true);
    setError(null);
    try {
      let totalRestored = 0;
      for (const [colName, docs] of Object.entries(pendingRestore.collections)) {
        if (!RESTORABLE_COLLECTIONS.has(colName) || !Array.isArray(docs)) continue;
        // Skip immutable collections on client restore
        if (colName === 'audit_logs' || colName === 'transactions' || colName === 'payments') {
          continue;
        }
        const count = await restoreCollectionFromJson(
          colName as CollectionName | 'media_assets',
          docs,
        );
        totalRestored += count;
      }
      setPendingRestore(null);
      setSuccess(`JSON zaxira nusxasidan ${totalRestored} ta hujjat Firestore’ga tiklandi.`);
    } catch (err) {
      setPendingRestore(null);
      setError(formatFirestoreUserMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const pendingCounts = pendingRestore
    ? Object.entries(pendingRestore.collections)
        .filter(([k, v]) => RESTORABLE_COLLECTIONS.has(k) && Array.isArray(v) && v.length > 0)
        .map(([k, v]) => `${k}: ${v.length} ta`)
    : [];

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          JSON zaxira nusxalar
        </h2>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Firestore bazasidagi barcha kolleksiyalarni 1 klikda kompyuterga JSON fayl qilib yuklab oling yoki qayta tiklang
        </p>
      </div>

      {error && <ErrorBanner message={error} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Download className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              JSON eksport (Yuklab olish)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Barcha 18 ta kolleksiya (foydalanuvchilar, e’lonlar, kanallar, hamyonlar, media file_id indeksi va audit) bitta JSON faylga saqlanadi.
            </p>
          </div>
          <div className="space-y-3">
            {lastExportStats && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3 text-xs font-mono text-slate-600 dark:text-slate-400 break-all">
                {lastExportStats.fileName} ({lastExportStats.totalDocs} ta yozuv)
              </div>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadJson}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
            >
              <FileJson className="w-4 h-4" />
              {busy ? 'Tayyorlanmoqda…' : 'JSON zaxirani yuklab olish'}
            </button>
          </div>
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center">
              <Upload className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              JSON import (Tiklash)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Avval yuklab olingan JSON zaxira faylini tanlab, ma’lumotlarni Firestore’ga qayta yuklang. Audit va to‘lov tarixi xavfsizlik uchun o‘zgartirilmaydi.
            </p>
          </div>
          <label className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors">
            <Upload className="w-4 h-4" />
            JSON faylni tanlash
            <input
              type="file"
              accept="application/json,.json"
              disabled={busy}
              onChange={handlePickJson}
              className="sr-only"
            />
          </label>
        </section>
      </div>

      <ConfirmModal
        open={Boolean(pendingRestore)}
        title="JSON zaxira nusxasidan tiklash"
        description="Tanlangan JSON fayldagi yozuvlar Firestore kolleksiyalariga yoziladi. Mavjud bir xil ID li hujjatlar yangilanadi."
        details={
          pendingCounts.length > 0
            ? pendingCounts.slice(0, 10)
            : ['Bo‘sh zaxira fayli']
        }
        confirmLabel="Tiklashni tasdiqlash"
        destructive
        busy={busy}
        onConfirm={confirmRestore}
        onCancel={() => setPendingRestore(null)}
      />
    </div>
  );
}
