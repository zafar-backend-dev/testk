import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Database, RefreshCw, Sparkles } from 'lucide-react';
import {
  getCollectionCounts,
  listCollectionDocs,
  seedInitialPlatformData,
} from '../../../shared/lib/firestore-db';
import { formatFirestoreUserMessage } from '../../../shared/lib/firebase';
import { formatDateTime } from '../../../shared/lib/api-client';
import { ConfirmModal } from '../../../shared/components/ConfirmModal';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  SuccessBanner,
} from '../../../shared/components/StateViews';

export function AdminOverview({
  user,
  onNavigate,
}: {
  user: User;
  onNavigate: (section: string) => void;
}) {
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmSeed, setConfirmSeed] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [c, recentLogs] = await Promise.all([
        getCollectionCounts(),
        listCollectionDocs('audit_logs', 10),
      ]);
      setCounts(c);
      setLogs(
        recentLogs.sort((a, b) =>
          String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')),
        ),
      );
    } catch (err) {
      setError(formatFirestoreUserMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSeed = async () => {
    setSeeding(true);
    setError(null);
    try {
      await seedInitialPlatformData(user);
      setConfirmSeed(false);
      setSuccess(
        'Firestore boshlang‘ich RBAC rollari, ruxsatlar va asosiy admin yozuvi yaratildi.',
      );
      await loadOverview();
    } catch (err) {
      setConfirmSeed(false);
      setError(formatFirestoreUserMessage(err));
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Umumiy ko‘rinish
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Firebase Firestore markaziy baza va Telegram file_id media ombori
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {counts && counts.admins === 0 && (
            <button
              type="button"
              onClick={() => setConfirmSeed(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              Boshlang‘ich sozlash
            </button>
          )}
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadOverview} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {loading && !counts ? (
        <LoadingRows count={4} />
      ) : counts ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {[
              { label: 'Foydalanuvchilar', value: counts.users ?? 0 },
              { label: 'E’lonlar', value: counts.advertisements ?? 0 },
              { label: 'Kanallar', value: counts.channels ?? 0 },
              { label: 'Media fayllar (file_id)', value: counts.media_assets ?? 0 },
              { label: 'Administratorlar', value: counts.admins ?? 0 },
              { label: 'RBAC rollar', value: counts.roles ?? 0 },
              { label: 'Tranzaksiyalar', value: counts.transactions ?? 0 },
              { label: 'Audit yozuvlar', value: counts.audit_logs ?? 0 },
            ].map((item) => (
              <div key={item.label} className="bg-white dark:bg-slate-900 p-5">
                <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
                <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Tezkor boshqaruv
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Media fayllar uchun Sozlamalar bo‘limida yopiq Telegram kanal ID (-100...) ni kiriting va botni kanalga admin qiling.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium whitespace-nowrap"
              >
                Sozlamalarni ochish
              </button>
              <button
                type="button"
                onClick={() => onNavigate('backups')}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium whitespace-nowrap"
              >
                JSON zaxira yuklab olish
              </button>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                So‘nggi audit yozuvlari
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('security')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Barcha yozuvlar
              </button>
            </div>
            {logs.length === 0 ? (
              <EmptyState
                title="Audit yozuvlari yo‘q"
                description="Tizimdagi har bir muhim amal shu yerda qayd etiladi."
              />
            ) : (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Amal</th>
                      <th className="px-4 py-3 font-medium">Ijrochi</th>
                      <th className="px-4 py-3 font-medium">Resurs</th>
                      <th className="px-4 py-3 font-medium text-right">Vaqt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {logs.map((entry, idx) => (
                      <tr key={String(entry.id ?? idx)} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono text-xs text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {String(entry.action ?? '—')}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {String(entry.actorEmail ?? entry.actorId ?? '—')}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {String(entry.resourceType ?? '—')}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 text-right whitespace-nowrap tabular-nums">
                          {formatDateTime(String(entry.createdAt ?? ''))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}

      <ConfirmModal
        open={confirmSeed}
        title="Boshlang‘ich Firestore tuzilmasini yaratish"
        description="Sizning akkauntingiz asosiy Super Admin sifatida yoziladi va boshlang‘ich RBAC rollari hamda ruxsatlar yaratiladi."
        confirmLabel="Yaratish"
        busy={seeding}
        onConfirm={handleSeed}
        onCancel={() => setConfirmSeed(false)}
      />
    </div>
  );
}
