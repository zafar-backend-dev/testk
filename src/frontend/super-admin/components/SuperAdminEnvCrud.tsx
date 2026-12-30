import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Database,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  AdminSettingsField,
  AdminSettingsResponse,
} from '../../../shared/types/platform';
import { apiRequest } from '../../../shared/lib/api-client';
import { ConfirmModal } from '../../../shared/components/ConfirmModal';
import {
  ErrorBanner,
  LoadingRows,
  SuccessBanner,
} from '../../../shared/components/StateViews';

const GROUP_LABELS: Record<'telegram' | 'drive' | 'security', string> = {
  telegram: 'Telegram',
  security: 'Xavfsizlik',
  drive: 'Zaxira / Drive',
};

export function SuperAdminEnvCrud({
  onUnauthorized,
}: {
  onUnauthorized: () => void;
}) {
  const [data, setData] = useState<AdminSettingsResponse | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create custom variable form
  const [showCreate, setShowCreate] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newGroup, setNewGroup] = useState<'telegram' | 'drive' | 'security'>('telegram');
  const [newIsSecret, setNewIsSecret] = useState(false);
  const [newDesc, setNewDesc] = useState('');
  const [newValue, setNewValue] = useState('');

  const [pendingDelete, setPendingDelete] = useState<AdminSettingsField | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AdminSettingsResponse>('/api/admin/runtime-settings', {
        onUnauthorized,
      });
      setData(res);
      const nextDrafts: Record<string, string> = {};
      for (const f of [...res.fields, ...(res.customFields ?? [])]) {
        nextDrafts[f.key] = f.isSecret ? '' : f.value;
      }
      setDrafts(nextDrafts);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'DB o‘zgaruvchilarini yuklashda xatolik yuz berdi.',
      );
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveBuiltIn = async (field: AdminSettingsField) => {
    const val = (drafts[field.key] ?? '').trim();
    if (!val && field.isSecret) {
      setError('Yangi maxfiy qiymatni kiriting yoki tozalash tugmasini bosing.');
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      let syncedToFirestore = false;
      let syncError: string | null = null;
      if (field.isCustom) {
        const res = await apiRequest<{ syncedToFirestore?: boolean; syncError?: string | null }>(
          '/api/admin/runtime-settings/custom',
          {
            method: 'POST',
            body: JSON.stringify({
              key: field.key,
              label: field.label,
              group: field.group,
              isSecret: field.isSecret,
              description: field.description,
              value: val,
            }),
            onUnauthorized,
          },
        );
        syncedToFirestore = Boolean(res.syncedToFirestore);
        syncError = res.syncError ?? null;
      } else {
        const res = await apiRequest<{ storage?: { syncedToFirestore?: boolean; syncError?: string | null } }>(
          '/api/admin/runtime-settings',
          {
            method: 'PATCH',
            body: JSON.stringify({ updates: { [field.key]: val || null } }),
            onUnauthorized,
          },
        );
        syncedToFirestore = Boolean(res.storage?.syncedToFirestore);
        syncError = res.storage?.syncError ?? null;
      }
      await loadAll();
      if (syncedToFirestore) {
        setSuccess(`«${field.envName}» bazaga (DB + Firestore) doimiy saqlandi.`);
      } else {
        setError(
          `«${field.envName}» faqat vaqtinchalik server diskiga saqlandi — Firestore sinxronizatsiyasi amalga oshmadi${syncError ? `: ${syncError}` : '.'}`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlashda xatolik yuz berdi.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCustom = async (e: FormEvent) => {
    e.preventDefault();
    if (!newKey.trim() || !newValue.trim()) {
      setError('Kalit nomi va qiymatni kiriting.');
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ syncedToFirestore?: boolean; syncError?: string | null }>(
        '/api/admin/runtime-settings/custom',
        {
          method: 'POST',
          body: JSON.stringify({
            key: newKey.trim(),
            label: newLabel.trim() || newKey.trim(),
            group: newGroup,
            isSecret: newIsSecret,
            description: newDesc.trim(),
            value: newValue.trim(),
          }),
          onUnauthorized,
        },
      );
      setNewKey('');
      setNewLabel('');
      setNewDesc('');
      setNewValue('');
      setNewIsSecret(false);
      setShowCreate(false);
      await loadAll();
      if (res.syncedToFirestore) {
        setSuccess('Yangi o‘zgaruvchi ma’lumotlar bazasiga (DB + Firestore) doimiy qo‘shildi.');
      } else {
        setError(
          `Yangi o‘zgaruvchi faqat vaqtinchalik diskka qo‘shildi — Firestore ga yozilmadi${res.syncError ? `: ${res.syncError}` : '.'}`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Qo‘shishda xatolik yuz berdi.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      let syncedToFirestore = false;
      let syncError: string | null = null;
      if (pendingDelete.isCustom) {
        const res = await apiRequest<{ syncedToFirestore?: boolean; syncError?: string | null }>(
          `/api/admin/runtime-settings/custom/${encodeURIComponent(pendingDelete.key)}`,
          { method: 'DELETE', onUnauthorized },
        );
        syncedToFirestore = Boolean(res.syncedToFirestore);
        syncError = res.syncError ?? null;
      } else {
        const res = await apiRequest<{ storage?: { syncedToFirestore?: boolean; syncError?: string | null } }>(
          '/api/admin/runtime-settings',
          {
            method: 'PATCH',
            body: JSON.stringify({ updates: { [pendingDelete.key]: null } }),
            onUnauthorized,
          },
        );
        syncedToFirestore = Boolean(res.storage?.syncedToFirestore);
        syncError = res.storage?.syncError ?? null;
      }
      const deletedName = pendingDelete.envName;
      setPendingDelete(null);
      await loadAll();
      if (syncedToFirestore) {
        setSuccess(`«${deletedName}» bazadan (DB + Firestore) o‘chirildi.`);
      } else {
        setError(
          `«${deletedName}» lokal diskdan o‘chirildi, lekin Firestore sinxronizatsiyasi amalga oshmadi${syncError ? `: ${syncError}` : '.'}`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'O‘chirishda xatolik yuz berdi.');
    } finally {
      setBusy(false);
    }
  };

  const allItems = [...(data?.fields ?? []), ...(data?.customFields ?? [])].filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [item.key, item.envName, item.label, item.description, item.group]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Env o‘zgaruvchilar (Faqat DB CRUD)
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Tizim <strong>.env</strong> faylidan umuman foydalanmaydi — barcha kalit va tokenlar faqat DB (Firestore + ichki baza) da saqlanadi.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Yangi qo‘shish
          </button>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex items-center justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-300">
        <span className="inline-flex items-center gap-2 font-medium">
          <Database className="w-4 h-4 shrink-0" />
          Rejim: Faqat DB (rev {data?.revision ?? 1}) · .env o‘chirilgan
        </span>
        <span className="tabular-nums">
          {allItems.filter((i) => i.configured).length} / {allItems.length} faol
        </span>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadAll} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {showCreate && (
        <form
          onSubmit={handleCreateCustom}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Yangi env o‘zgaruvchi yaratish
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              type="text"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              placeholder="KALIT_NOMI (masalan: PAYMENT_KEY) *"
              required
              className="h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono"
            />
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Tushunarli nomi"
              className="h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            />
            <select
              value={newGroup}
              onChange={(e) => setNewGroup(e.target.value as 'telegram' | 'drive' | 'security')}
              className="h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="telegram">Telegram</option>
              <option value="security">Xavfsizlik</option>
              <option value="drive">Zaxira / Drive</option>
            </select>
            <input
              type={newIsSecret ? 'password' : 'text'}
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
              placeholder="Qiymat *"
              required
              className="h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono sm:col-span-2"
            />
            <label className="h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={newIsSecret}
                onChange={(e) => setNewIsSecret(e.target.checked)}
              />
              Maxfiy qiymat (yashirilgan)
            </label>
          </div>
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Qisqa izoh (ixtiyoriy)"
            className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
          />
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium disabled:opacity-50"
            >
              DB ga saqlash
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
          placeholder="Kalit nomi yoki tavsif bo‘yicha qidirish…"
          className="w-full h-10 pl-10 pr-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
        />
      </div>

      {loading ? (
        <LoadingRows count={6} />
      ) : (
        <div className="space-y-3">
          {allItems.map((field) => {
            const isRevealed = Boolean(revealed[field.key]);
            return (
              <div
                key={field.key}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {field.envName}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                      {GROUP_LABELS[field.group]}
                    </span>
                    {field.isCustom && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
                        Maxsus
                      </span>
                    )}
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded font-medium ${
                        field.configured
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {field.configured ? 'DB da saqlangan' : 'Kiritilmagan'}
                    </span>
                  </div>
                  {field.isSecret && field.configured && field.maskedHint && (
                    <span className="font-mono text-xs text-slate-500">{field.maskedHint}</span>
                  )}
                </div>

                {field.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{field.description}</p>
                )}

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <input
                      type={field.isSecret && !isRevealed ? 'password' : 'text'}
                      value={drafts[field.key] ?? ''}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      placeholder={
                        field.isSecret && field.configured
                          ? 'Yangi maxfiy qiymat…'
                          : 'Qiymatni kiriting…'
                      }
                      className="w-full h-10 px-3 pr-9 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono"
                    />
                    {field.isSecret && (
                      <button
                        type="button"
                        onClick={() =>
                          setRevealed((prev) => ({ ...prev, [field.key]: !prev[field.key] }))
                        }
                        aria-label={isRevealed ? 'Yashirish' : 'Ko‘rsatish'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveBuiltIn(field)}
                    className="h-10 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Saqlash
                  </button>
                  {field.configured && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPendingDelete(field)}
                      title="DB dan o‘chirish"
                      className="h-10 w-10 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center justify-center disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={pendingDelete !== null}
        title="O‘zgaruvchini DB dan o‘chirish"
        description={
          pendingDelete
            ? `«${pendingDelete.envName}» qiymatini ma’lumotlar bazasidan o‘chirmoqchimisiz?`
            : ''
        }
        confirmLabel="O‘chirish"
        destructive
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
