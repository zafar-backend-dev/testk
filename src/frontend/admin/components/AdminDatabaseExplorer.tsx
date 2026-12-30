import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import {
  ALL_COLLECTIONS,
  type CollectionName,
} from '../../../shared/types/platform';
import {
  createQuickChannel,
  deleteCollectionDoc,
  getCollectionCounts,
  listCollectionDocs,
  writeAuditLog,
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

type ExplorerCollection = CollectionName | 'media_assets';
const EXPLORER_COLLECTIONS: readonly ExplorerCollection[] = [
  ...ALL_COLLECTIONS,
  'media_assets',
];

export function AdminDatabaseExplorer() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [activeCollection, setActiveCollection] = useState<ExplorerCollection>('channels');
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Quick channel creator state
  const [chTitle, setChTitle] = useState('');
  const [chUsername, setChUsername] = useState('');
  const [chSubs, setChSubs] = useState('10000');
  const [chPrice, setChPrice] = useState('150000');
  const [creatingCh, setCreatingCh] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      const c = await getCollectionCounts();
      setCounts(c);
    } catch {
      // Non-fatal
    }
  }, []);

  const loadCollection = useCallback(async (name: ExplorerCollection) => {
    setLoading(true);
    setError(null);
    try {
      const docs = await listCollectionDocs(name, 100);
      setItems(docs);
    } catch (err) {
      setError(formatFirestoreUserMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    void loadCollection(activeCollection);
  }, [activeCollection, loadCollection]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteCollectionDoc(activeCollection, deleteTarget);
      if (activeCollection !== 'audit_logs') {
        await writeAuditLog({
          action: 'document.deleted',
          resourceType: activeCollection,
          resourceId: deleteTarget,
        }).catch(() => {});
      }
      setDeleteTarget(null);
      setSuccess(`Yozuv '${activeCollection}' kolleksiyasidan o‘chirildi.`);
      await loadSummary();
      await loadCollection(activeCollection);
    } catch (err) {
      setDeleteTarget(null);
      setError(formatFirestoreUserMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleAddChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (chTitle.trim().length < 2) {
      setError('Kanal nomi kamida 2 ta belgi bo‘lishi kerak.');
      return;
    }
    setCreatingCh(true);
    setError(null);
    try {
      await createQuickChannel({
        title: chTitle,
        username: chUsername,
        subscribers: Number(chSubs) || 0,
        priceAmount: Number(chPrice) || 0,
        currency: 'UZS',
      });
      setChTitle('');
      setChUsername('');
      setSuccess('Yangi Telegram kanal Firestore bazasiga qo‘shildi.');
      await loadSummary();
      await loadCollection('channels');
    } catch (err) {
      setError(formatFirestoreUserMessage(err));
    } finally {
      setCreatingCh(false);
    }
  };

  const needle = search.trim().toLowerCase();
  const filteredItems = needle
    ? items.filter((item) => JSON.stringify(item).toLowerCase().includes(needle))
    : items;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Firestore ma’lumotlar bazasi
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            {EXPLORER_COLLECTIONS.length} ta kolleksiya · limit: 100 ta yozuv
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadSummary();
            void loadCollection(activeCollection);
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RefreshCw className="w-4 h-4" />
          Yangilash
        </button>
      </div>

      {error && <ErrorBanner message={error} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Kolleksiyalar
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {EXPLORER_COLLECTIONS.map((col) => {
              const active = activeCollection === col;
              return (
                <li key={col}>
                  <button
                    type="button"
                    onClick={() => setActiveCollection(col)}
                    className={`w-full px-4 py-2.5 flex items-center justify-between text-xs transition-colors ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span className="font-mono truncate">{col}</span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">
                      {counts[col] ?? 0}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="lg:col-span-8 space-y-4">
          {activeCollection === 'channels' && (
            <form
              onSubmit={handleAddChannel}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5"
            >
              <input
                type="text"
                required
                value={chTitle}
                onChange={(e) => setChTitle(e.target.value)}
                placeholder="Kanal nomi"
                className="h-10 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              />
              <input
                type="text"
                value={chUsername}
                onChange={(e) => setChUsername(e.target.value)}
                placeholder="@username"
                className="h-10 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono"
              />
              <input
                type="number"
                min="0"
                value={chSubs}
                onChange={(e) => setChSubs(e.target.value)}
                placeholder="Obunachilar"
                className="h-10 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs tabular-nums"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min="0"
                  value={chPrice}
                  onChange={(e) => setChPrice(e.target.value)}
                  placeholder="Narx (UZS)"
                  className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs tabular-nums"
                />
                <button
                  type="submit"
                  disabled={creatingCh}
                  className="h-10 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1 shrink-0 disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Qo‘shish
                </button>
              </div>
            </form>
          )}

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`${activeCollection} ichidan qidirish...`}
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>

          {loading ? (
            <LoadingRows count={4} />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              title={`${activeCollection} kolleksiyasi bo‘sh`}
              description="Haqiqiy ma’lumotlar qo‘shilgach, bu yerda ko‘rinadi."
            />
          ) : (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {filteredItems.map((item) => {
                const id = String(item.id ?? '');
                const readOnly =
                  activeCollection === 'audit_logs' ||
                  activeCollection === 'transactions' ||
                  activeCollection === 'payments' ||
                  activeCollection === 'payment_attempts';
                return (
                  <div key={id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {id}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                          <span>{String(item.status ?? '—')}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatDateTime(String(item.updatedAt ?? ''))}
                          </span>
                        </p>
                      </div>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(id)}
                          aria-label="O‘chirish"
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <pre className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-100 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-48">
                      {JSON.stringify(item, null, 2)}
                    </pre>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Yozuvni o‘chirishni tasdiqlang"
        description={`'${activeCollection}' kolleksiyasidagi ushbu hujjat Firestore bazasidan o‘chiriladi.`}
        details={
          deleteTarget ? [`Kolleksiya: ${activeCollection}`, `ID: ${deleteTarget}`] : undefined
        }
        confirmLabel="O‘chirish"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
