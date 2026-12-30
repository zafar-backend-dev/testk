import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, Save } from 'lucide-react';
import { apiRequest } from '../../../shared/lib/api-client';
import {
  ErrorBanner,
  LoadingRows,
  SuccessBanner,
} from '../../../shared/components/StateViews';

interface BotTemplateItem {
  key: string;
  bot: 'admin' | 'customer';
  label: string;
  description: string;
  defaultBody: string;
  body: string;
  isCustomized: boolean;
  availableVars: string[];
}

const VAR_DESCRIPTIONS: Record<string, string> = {
  '{f}': 'Ism (first_name)',
  '{l}': 'Familiya (null bo‘lsa "")',
  '{fl}': 'To‘liq ism (familiya null bo‘lsa faqat ism)',
  '{u}': 'Username (@username)',
  '{id}': 'Chat ID',
  '{role}': 'Rol (Super Admin / Admin)',
  '{count}': 'Adminlar soni',
  '{customerBotStatus}': 'Customer Bot holati',
  '{superAdminBotStatus}': 'Super Admin Bot holati',
  '{storageChannelStatus}': 'Media kanal holati',
};

function renderPreview(
  tpl: string,
  firstName: string,
  lastName: string | null,
): string {
  const f = firstName.trim();
  const l = (lastName ?? '').trim();
  const fl = l ? `${f} ${l}`.trim() : f;
  return tpl
    .replace(/\{fl\}/g, fl)
    .replace(/\{f\}/g, f)
    .replace(/\{l\}/g, l)
    .replace(/\{u\}/g, '@Ziyatov_Zafar_Official')
    .replace(/\{id\}/g, '7882316826')
    .replace(/\{role\}/g, 'Super Admin')
    .replace(/\{count\}/g, '2')
    .replace(/\{customerBotStatus\}/g, 'ulangan')
    .replace(/\{superAdminBotStatus\}/g, 'ulangan')
    .replace(/\{storageChannelStatus\}/g, 'ulangan')
    .replace(/<\/?b>/g, '')
    .replace(/<\/?code>/g, '');
}

export function SuperAdminBotMessages({
  onUnauthorized,
}: {
  onUnauthorized: () => void;
}) {
  const [items, setItems] = useState<BotTemplateItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<'all' | 'admin' | 'customer'>('all');
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ items: BotTemplateItem[] }>('/api/admin/bot-templates', {
        onUnauthorized,
      });
      setItems(res.items);
      const next: Record<string, string> = {};
      for (const item of res.items) next[item.key] = item.body;
      setDrafts(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xabar shablonlarini yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const handleSave = async (item: BotTemplateItem) => {
    const body = (drafts[item.key] ?? '').trim();
    if (!body) {
      setError('Xabar matni bo‘sh bo‘lishi mumkin emas.');
      return;
    }
    setBusyKey(item.key);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ items: BotTemplateItem[]; syncedToFirestore: boolean; error?: string }>(
        `/api/admin/bot-templates/${encodeURIComponent(item.key)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ body }),
          onUnauthorized,
        },
      );
      setItems(res.items);
      if (res.syncedToFirestore) {
        setSuccess(`«${item.label}» doimiy saqlandi (DB + Firestore).`);
      } else {
        setError(
          `«${item.label}» faqat lokal diskka saqlandi — Firestore ga yozilmadi${res.error ? `: ${res.error}` : '.'}`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlashda xatolik yuz berdi.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleReset = async (item: BotTemplateItem) => {
    setBusyKey(item.key);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ items: BotTemplateItem[]; syncedToFirestore?: boolean }>(
        `/api/admin/bot-templates/${encodeURIComponent(item.key)}`,
        { method: 'DELETE', onUnauthorized },
      );
      setItems(res.items);
      const resetItem = res.items.find((i) => i.key === item.key);
      if (resetItem) {
        setDrafts((prev) => ({ ...prev, [item.key]: resetItem.body }));
      }
      setSuccess(
        res.syncedToFirestore
          ? `«${item.label}» standart holatga qaytarildi (DB + Firestore).`
          : `«${item.label}» lokal holatda standartga qaytarildi.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Qaytarishda xatolik yuz berdi.');
    } finally {
      setBusyKey(null);
    }
  };

  const insertVar = (key: string, token: string) => {
    setDrafts((prev) => ({ ...prev, [key]: `${prev[key] ?? ''}${token}` }));
  };

  const visibleItems = items.filter((i) => filter === 'all' || i.bot === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Bot xabarlari shablonlari
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Admin Bot va Mijoz (User) Bot yuboradigan barcha xabarlarni bu yerdan tahrirlang.
          </p>
        </div>
        <button
          type="button"
          onClick={loadTemplates}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Yangilash
        </button>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
        <p className="font-semibold text-slate-900 dark:text-slate-100">
          O‘zgaruvchilar (placeholder’lar):
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-slate-600 dark:text-slate-400">
          <div>
            <code className="font-mono font-semibold text-amber-700 dark:text-amber-300">{'{f}'}</code>{' '}
            — ism (first_name)
          </div>
          <div>
            <code className="font-mono font-semibold text-amber-700 dark:text-amber-300">{'{l}'}</code>{' '}
            — familiya (null bo‘lsa <code className="font-mono">""</code>)
          </div>
          <div>
            <code className="font-mono font-semibold text-amber-700 dark:text-amber-300">{'{fl}'}</code>{' '}
            — to‘liq ism (familiya null bo‘lsa faqat ism)
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: 'Barchasi' },
            { id: 'admin', label: 'Admin Bot' },
            { id: 'customer', label: 'Mijoz (User) Bot' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
              filter === tab.id
                ? 'bg-amber-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} onRetry={loadTemplates} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {loading ? (
        <LoadingRows count={5} />
      ) : (
        <div className="space-y-4">
          {visibleItems.map((item) => {
            const draft = drafts[item.key] ?? item.body;
            const isBusy = busyKey === item.key;
            const isDirty = draft !== item.body;
            return (
              <section
                key={item.key}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.label}
                      </h3>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                          item.bot === 'admin'
                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                            : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        }`}
                      >
                        {item.bot === 'admin' ? 'Admin Bot' : 'Mijoz Bot'}
                      </span>
                      {item.isCustomized && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                          O‘zgartirilgan
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {item.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.isCustomized && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReset(item)}
                        className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Standart
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy || !isDirty}
                      onClick={() => void handleSave(item)}
                      className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Saqlash
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {item.availableVars.map((v) => (
                    <button
                      key={v}
                      type="button"
                      title={VAR_DESCRIPTIONS[v] ?? v}
                      onClick={() => insertVar(item.key, v)}
                      className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-950/60 font-mono text-[11px] text-slate-700 dark:text-slate-200"
                    >
                      {v}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={4}
                  value={draft}
                  onChange={(e) =>
                    setDrafts((prev) => ({ ...prev, [item.key]: e.target.value }))
                  }
                  className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                    <p className="text-[10px] font-medium text-slate-500">
                      Ko‘rinishi (Zafar Ziyatov)
                    </p>
                    <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                      {renderPreview(draft, 'Zafar', 'Ziyatov')}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                    <p className="text-[10px] font-medium text-slate-500">
                      Ko‘rinishi (familiya null: Botir)
                    </p>
                    <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                      {renderPreview(draft, 'Botir', null)}
                    </p>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
