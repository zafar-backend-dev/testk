import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  RefreshCw,
  Save,
  Trash2,
  Webhook,
} from 'lucide-react';
import type {
  AdminSettingsField,
  AdminSettingsResponse,
  BotDiagnostic,
} from '../../../shared/types/platform';
import { apiRequest } from '../../../shared/lib/api-client';
import { ConfirmModal } from '../../../shared/components/ConfirmModal';
import {
  ErrorBanner,
  LoadingRows,
  SuccessBanner,
} from '../../../shared/components/StateViews';

const SOURCE_LABELS: Record<AdminSettingsField['source'], string> = {
  db: 'Ma’lumotlar bazasi (DB)',
  env: 'Server env (DB ga ko‘chiriladi)',
  admin_panel: 'Admin panel',
  default: 'Standart qiymat',
  unset: 'Kiritilmagan',
};

function isPrivatePreviewUrl(value: string): boolean {
  const lower = value.toLowerCase();
  return lower.includes('ais-pre-') || lower.includes('ais-dev-');
}

export function AdminSettings({
  onUnauthorized,
}: {
  onUnauthorized: () => void;
}) {
  const [data, setData] = useState<AdminSettingsResponse | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [botResult, setBotResult] = useState<Record<string, BotDiagnostic | null>>({});

  const [pendingAction, setPendingAction] = useState<
    | { type: 'save' }
    | { type: 'clear'; field: AdminSettingsField }
    | { type: 'gen_secret'; bot: 'customer' | 'admin' }
    | { type: 'set_webhook'; bot: 'customer' | 'admin' }
    | { type: 'delete_webhook'; bot: 'customer' | 'admin' }
    | null
  >(null);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const originIsPublic =
    currentOrigin.startsWith('https://') && !isPrivatePreviewUrl(currentOrigin);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AdminSettingsResponse>('/api/admin/runtime-settings', {
        onUnauthorized,
      });
      setData(res);
      const initialDrafts: Record<string, string> = {};
      for (const f of res.fields) {
        initialDrafts[f.key] = f.isSecret ? '' : f.value;
      }
      setDrafts(initialDrafts);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Sozlamalarni yuklashda xatolik yuz berdi.',
      );
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const computeUpdates = (): Record<string, string | null> => {
    if (!data) return {};
    const updates: Record<string, string | null> = {};
    for (const f of data.fields) {
      const draftVal = (drafts[f.key] ?? '').trim();
      if (f.isSecret) {
        if (draftVal.length > 0) {
          updates[f.key] = draftVal;
        }
      } else {
        const currentVal = f.source === 'default' ? '' : f.value;
        if (draftVal !== currentVal) {
          updates[f.key] = draftVal.length > 0 ? draftVal : null;
        }
      }
    }
    return updates;
  };

  const pendingUpdates = computeUpdates();
  const changedCount = Object.keys(pendingUpdates).length;

  const executePending = async () => {
    if (!pendingAction) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      if (pendingAction.type === 'save') {
        const updates = computeUpdates();
        const res = await apiRequest<AdminSettingsResponse & { changedKeys: string[] }>(
          '/api/admin/runtime-settings',
          {
            method: 'PATCH',
            body: JSON.stringify({ updates }),
            onUnauthorized,
          },
        );
        setData(res);
        setDrafts((prev) => {
          const next = { ...prev };
          for (const f of res.fields) {
            next[f.key] = f.isSecret ? '' : f.value;
          }
          return next;
        });
        setSuccess(
          res.storage?.syncedToFirestore
            ? `Sozlamalar ma’lumotlar bazasiga (DB + Firestore) doimiy saqlandi (${res.changedKeys.length} ta maydon). Environment variables ga kiritish shart emas.`
            : `Sozlamalar server bazasiga (DB) saqlandi (${res.changedKeys.length} ta maydon).${res.storage?.syncError ? ` Firestore: ${res.storage.syncError}` : ''}`,
        );
      } else if (pendingAction.type === 'clear') {
        const key = pendingAction.field.key;
        const res = await apiRequest<AdminSettingsResponse>('/api/admin/runtime-settings', {
          method: 'PATCH',
          body: JSON.stringify({ updates: { [key]: null } }),
          onUnauthorized,
        });
        setData(res);
        setDrafts((prev) => ({
          ...prev,
          [key]: res.fields.find((f) => f.key === key)?.isSecret
            ? ''
            : res.fields.find((f) => f.key === key)?.value ?? '',
        }));
        setSuccess(`'${pendingAction.field.label}' bazadan tozalandi (rev ${res.revision}).`);
      } else if (pendingAction.type === 'gen_secret') {
        const res = await apiRequest<AdminSettingsResponse>(
          '/api/admin/runtime-settings/generate-webhook-secret',
          {
            method: 'POST',
            body: JSON.stringify({ bot: pendingAction.bot }),
            onUnauthorized,
          },
        );
        setData(res);
        setSuccess(
          `${pendingAction.bot === 'admin' ? 'Admin' : 'Customer'} Bot uchun yangi xavfsiz webhook secret yaratildi va bazaga saqlandi (rev ${res.revision}).`,
        );
      } else if (pendingAction.type === 'set_webhook') {
        const key =
          pendingAction.bot === 'admin'
            ? 'telegram.adminWebhookUrl'
            : 'telegram.customerWebhookUrl';
        const webAppKey =
          pendingAction.bot === 'admin'
            ? 'telegram.adminWebAppUrl'
            : 'telegram.customerWebAppUrl';
        const explicitUrl = (drafts[key] ?? '').trim();
        const explicitWebAppUrl = (drafts[webAppKey] ?? '').trim();
        const targetBaseUrl = originIsPublic ? currentOrigin : undefined;
        const res = await apiRequest<{
          webhookUrl: string;
          webAppUrl: string;
          webhookInfo: BotDiagnostic['webhookInfo'];
        }>(
          '/api/admin/runtime-settings/set-webhook',
          {
            method: 'POST',
            body: JSON.stringify({
              bot: pendingAction.bot,
              webhookUrl: explicitUrl || undefined,
              webAppUrl: explicitWebAppUrl || undefined,
              baseUrl: targetBaseUrl,
            }),
            onUnauthorized,
          },
        );
        setBotResult((prev) => ({
          ...prev,
          [pendingAction.bot]: {
            name: `${pendingAction.bot}-bot`,
            configured: true,
            webhookSecretConfigured: true,
            webAppUrl: res.webAppUrl,
            botInfo: prev[pendingAction.bot]?.botInfo ?? null,
            webhookInfo: res.webhookInfo,
            error: null,
          },
        }));
        await loadSettings();
        setSuccess(
          `Webhook va WebApp URL saqlandi: ${res.webhookUrl} · WebApp: ${res.webAppUrl}`,
        );
      } else if (pendingAction.type === 'delete_webhook') {
        await apiRequest('/api/admin/runtime-settings/delete-webhook', {
          method: 'POST',
          body: JSON.stringify({ bot: pendingAction.bot }),
          onUnauthorized,
        });
        setSuccess(
          `${pendingAction.bot === 'admin' ? 'Admin' : 'Customer'} Bot webhook muvaffaqiyatli o‘chirildi.`,
        );
      }
      setPendingAction(null);
    } catch (err) {
      setPendingAction(null);
      setError(err instanceof Error ? err.message : 'Amalni bajarishda xatolik yuz berdi.');
    } finally {
      setBusy(false);
    }
  };

  const handleTestBot = async (bot: 'customer' | 'admin' | 'super_admin') => {
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ bot: BotDiagnostic }>(
        '/api/admin/runtime-settings/test-bot',
        {
          method: 'POST',
          body: JSON.stringify({ bot }),
          onUnauthorized,
        },
      );
      setBotResult((prev) => ({ ...prev, [bot]: res.bot }));
      const label =
        bot === 'super_admin'
          ? 'Super Admin Bot (3-bot)'
          : bot === 'admin'
            ? 'Admin Bot'
            : 'Customer Bot';
      if (res.bot.botInfo) {
        setSuccess(
          `${label} ulandi: @${res.bot.botInfo.username ?? res.bot.botInfo.first_name}`,
        );
      } else if (res.bot.error) {
        setError(res.bot.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Botni tekshirishda xatolik.');
    }
  };

  const renderField = (field: AdminSettingsField) => {
    const isRevealed = Boolean(revealed[field.key]);
    const inputType = field.isSecret && !isRevealed ? 'password' : 'text';
    const isUrlField =
      field.key === 'telegram.customerWebAppUrl' ||
      field.key === 'telegram.adminWebAppUrl' ||
      field.key === 'telegram.customerWebhookUrl' ||
      field.key === 'telegram.adminWebhookUrl';
    const targetSuffix =
      field.key === 'telegram.adminWebAppUrl'
        ? '/admin'
        : field.key === 'telegram.customerWebAppUrl'
          ? '/customer'
          : field.key === 'telegram.adminWebhookUrl'
            ? '/api/webhooks/admin-bot'
            : '/api/webhooks/customer-bot';
    const showPreviewWarning =
      isUrlField && isPrivatePreviewUrl(drafts[field.key] ?? '');
    const isDirty = Object.prototype.hasOwnProperty.call(pendingUpdates, field.key);
    const looksLikeDriveId =
      field.key === 'drive.rootFolderName' &&
      /^[a-zA-Z0-9_-]{20,60}$/.test((drafts[field.key] ?? '').trim());

    return (
      <div
        key={field.key}
        className="py-5 first:pt-0 last:pb-0 space-y-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={`setting-${field.key}`}
            className="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2"
          >
            <span>{field.label}</span>
            {isDirty && (
              <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                Saqlanmagan
              </span>
            )}
          </label>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {SOURCE_LABELS[field.source]}
            {field.isSecret && field.configured && field.maskedHint ? (
              <span className="font-mono ml-1.5 text-slate-700 dark:text-slate-300">
                · {field.maskedHint}
              </span>
            ) : null}
          </span>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {field.description}{' '}
          <span className="font-mono text-[11px] text-slate-400">
            ({field.envName})
          </span>
        </p>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <input
              id={`setting-${field.key}`}
              type={inputType}
              autoComplete="off"
              value={drafts[field.key] ?? ''}
              onChange={(e) =>
                setDrafts((prev) => ({ ...prev, [field.key]: e.target.value }))
              }
              placeholder={
                field.isSecret
                  ? field.configured
                    ? 'Yangi qiymat kiritib almashtirish…'
                    : 'Qiymatni kiriting…'
                  : field.maskedHint || 'Qiymatni kiriting…'
              }
              className="w-full h-11 px-3.5 pr-10 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            {field.isSecret && (
              <button
                type="button"
                onClick={() =>
                  setRevealed((prev) => ({ ...prev, [field.key]: !prev[field.key] }))
                }
                aria-label={isRevealed ? 'Yashirish' : 'Ko‘rsatish'}
                className="w-9 h-9 flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {isRevealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            )}
          </div>

          {isUrlField && originIsPublic && (
            <button
              type="button"
              onClick={() =>
                setDrafts((prev) => ({
                  ...prev,
                  [field.key]: `${currentOrigin}${targetSuffix}`,
                }))
              }
              className="h-11 px-3 shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              Joriy domen
            </button>
          )}

          {field.source === 'admin_panel' && (
            <button
              type="button"
              onClick={() => setPendingAction({ type: 'clear', field })}
              aria-label="Tozalash"
              title="Admin paneldagi qiymatni o‘chirish"
              className="h-11 w-11 shrink-0 flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-red-600 hover:border-red-200 dark:hover:border-red-900/60 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {showPreviewWarning && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <span className="font-mono">ais-pre-</span> / <span className="font-mono">ais-dev-</span> manzillari yopiq preview URL bo‘lib, Telegram telefon ilovasida <strong>ERR_HTTP_RESPONSE_CODE_FAILURE</strong> xatosini beradi. O‘rniga ommaviy domeningizni kiriting{originIsPublic ? ` (${currentOrigin}${targetSuffix})` : ''}.
            </span>
          </div>
        )}
        {looksLikeDriveId && (
          <p className="text-xs text-blue-600 dark:text-blue-400">
            Bu qiymat Google Drive papka ID ga o‘xshaydi — tizim uni papka ID sifatida ham tanib oladi.
          </p>
        )}
      </div>
    );
  };

  const fieldsByGroup = (predicate: (f: AdminSettingsField) => boolean) =>
    (data?.fields ?? []).filter(predicate);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Platforma sozlamalari
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Bot tokenlari, webhook manzillari va Telegram <span className="font-mono">file_id</span> media kanal ID sini shu yerdan boshqaring
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadSettings}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
          <button
            type="button"
            disabled={changedCount === 0 || busy}
            onClick={() => setPendingAction({ type: 'save' })}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            Saqlash{changedCount > 0 ? ` (${changedCount})` : ''}
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadSettings} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {loading && !data ? (
        <LoadingRows count={5} />
      ) : data ? (
        <div className="space-y-6">
          {/* Customer Bot */}
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Customer Bot
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Mijozlar boti sozlamalari va webhook boshqaruvi
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPendingAction({ type: 'gen_secret', bot: 'customer' })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Secret yaratish
                </button>
                <button
                  type="button"
                  onClick={() => handleTestBot('customer')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Tekshirish
                </button>
                <button
                  type="button"
                  onClick={() => setPendingAction({ type: 'set_webhook', bot: 'customer' })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 whitespace-nowrap"
                >
                  <Webhook className="w-3.5 h-3.5" />
                  Webhook o‘rnatish
                </button>
                <button
                  type="button"
                  onClick={() => setPendingAction({ type: 'delete_webhook', bot: 'customer' })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                >
                  O‘chirish
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {fieldsByGroup((f) => f.key.startsWith('telegram.customer')).map(renderField)}
            </div>

            {botResult.customer && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs space-y-1 font-mono">
                {botResult.customer.botInfo && (
                  <p className="text-emerald-700 dark:text-emerald-300">
                    Bot: @{botResult.customer.botInfo.username ?? botResult.customer.botInfo.first_name} (ID: {botResult.customer.botInfo.id})
                  </p>
                )}
                {botResult.customer.webhookInfo && (
                  <>
                    <p
                      className={
                        isPrivatePreviewUrl(botResult.customer.webhookInfo.url)
                          ? 'text-red-600 dark:text-red-400 break-all'
                          : 'text-slate-700 dark:text-slate-300 break-all'
                      }
                    >
                      Faol webhook: {botResult.customer.webhookInfo.url || 'o‘rnatilmagan'}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Kutilayotgan: {botResult.customer.webhookInfo.pending_update_count}
                      {botResult.customer.webAppUrl ? ` · WebApp: ${botResult.customer.webAppUrl}` : ''}
                    </p>
                    {botResult.customer.webhookInfo.last_error_message && (
                      <p className="text-amber-700 dark:text-amber-300 break-all">
                        Oxirgi xatolik: {botResult.customer.webhookInfo.last_error_message}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </section>

          {/* Admin Bot */}
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Admin Bot
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Faqat ro‘yxatdagi Telegram ID egalari uchun kirish
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPendingAction({ type: 'gen_secret', bot: 'admin' })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Secret yaratish
                </button>
                <button
                  type="button"
                  onClick={() => handleTestBot('admin')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Tekshirish
                </button>
                <button
                  type="button"
                  onClick={() => setPendingAction({ type: 'set_webhook', bot: 'admin' })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 whitespace-nowrap"
                >
                  <Webhook className="w-3.5 h-3.5" />
                  Webhook o‘rnatish
                </button>
                <button
                  type="button"
                  onClick={() => setPendingAction({ type: 'delete_webhook', bot: 'admin' })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                >
                  O‘chirish
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {fieldsByGroup((f) => f.key.startsWith('telegram.admin')).map(renderField)}
            </div>

            {botResult.admin && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs space-y-1 font-mono">
                {botResult.admin.botInfo && (
                  <p className="text-emerald-700 dark:text-emerald-300">
                    Bot: @{botResult.admin.botInfo.username ?? botResult.admin.botInfo.first_name} (ID: {botResult.admin.botInfo.id})
                  </p>
                )}
                {botResult.admin.webhookInfo && (
                  <>
                    <p
                      className={
                        isPrivatePreviewUrl(botResult.admin.webhookInfo.url)
                          ? 'text-red-600 dark:text-red-400 break-all'
                          : 'text-slate-700 dark:text-slate-300 break-all'
                      }
                    >
                      Faol webhook: {botResult.admin.webhookInfo.url || 'o‘rnatilmagan'}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Kutilayotgan: {botResult.admin.webhookInfo.pending_update_count}
                      {botResult.admin.webAppUrl ? ` · WebApp: ${botResult.admin.webAppUrl}` : ''}
                    </p>
                    {botResult.admin.webhookInfo.last_error_message && (
                      <p className="text-amber-700 dark:text-amber-300 break-all">
                        Oxirgi xatolik: {botResult.admin.webhookInfo.last_error_message}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </section>

          {/* Super Admin Bot (3rd dedicated bot for one-time keys) */}
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Super Admin Bot (3-bot)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Faqat bir martalik kirish kalitlarini yuborish uchun alohida bot (webhook talab qilinmaydi)
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleTestBot('super_admin')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 dark:border-amber-900/60 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 whitespace-nowrap self-start sm:self-auto"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Tekshirish
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {fieldsByGroup((f) => f.key.startsWith('telegram.superAdmin')).map(renderField)}
            </div>

            {botResult.super_admin && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs space-y-1 font-mono">
                {botResult.super_admin.botInfo && (
                  <p className="text-emerald-700 dark:text-emerald-300">
                    Bot: @{botResult.super_admin.botInfo.username ?? botResult.super_admin.botInfo.first_name} (ID: {botResult.super_admin.botInfo.id})
                  </p>
                )}
                {botResult.super_admin.webAppUrl && (
                  <p className="text-slate-600 dark:text-slate-400">
                    {botResult.super_admin.webAppUrl}
                  </p>
                )}
                {botResult.super_admin.error && (
                  <p className="text-red-600 dark:text-red-400">
                    {botResult.super_admin.error}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Media Storage & Access */}
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Telegram media kanali va kirish huquqlari
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rasm/videolar saqlanadigan yopiq kanal ID va qo‘shimcha admin Google emaillar
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {fieldsByGroup((f) => f.key === 'telegram.storageChannelId' || f.group === 'security').map(renderField)}
            </div>
          </section>

          {/* Host-managed notice */}
          <section className="rounded-xl bg-slate-100/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 p-5 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              Avtomatik boshqariladigan muhit qiymatlari
            </p>
            <p>
              <span className="font-mono">Joriy domen</span>: {currentOrigin || '—'} ·{' '}
              <span className="font-mono">GEMINI_API_KEY</span>:{' '}
              {data.managedByHost.geminiConfigured ? 'Platforma tomonidan ulangan' : 'Talab etilmagan'}
            </p>
            <p>
              Xavfsizlik sababli saqlangan maxfiy tokenlar brauzerga qaytarilmaydi (faqat oxirgi 4 belgi ko‘rsatiladi). O‘zgarishlar faqat bir martalik kalit bilan tasdiqlangan Super Admin sessiyasida serverda faollashadi.
            </p>
          </section>
        </div>
      ) : null}

      {changedCount > 0 && (
        <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 dark:border-blue-900/70 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 py-3 shadow-lg">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
            {changedCount} ta o‘zgarish hali saqlanmagan
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => setPendingAction({ type: 'save' })}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            Saqlash ({changedCount})
          </button>
        </div>
      )}

      <ConfirmModal
        open={pendingAction !== null}
        title={
          pendingAction?.type === 'save'
            ? 'Sozlamalarni serverda faollashtirish'
            : pendingAction?.type === 'clear'
              ? `'${pendingAction.field.label}' qiymatini o‘chirish`
              : pendingAction?.type === 'gen_secret'
                ? 'Yangi webhook secret yaratish'
                : pendingAction?.type === 'delete_webhook'
                  ? 'Telegram webhook o‘chirish'
                  : 'Telegram webhook o‘rnatish'
        }
        description={
          pendingAction?.type === 'save'
            ? 'O‘zgartirilgan sozlamalar serverda darhol kuchga kiradi. Doimiy saqlash uchun ularni server muhit (env) o‘zgaruvchilarida ham belgilang.'
            : pendingAction?.type === 'clear'
              ? 'Ushbu qiymat tozalanadi (agar server env da qiymat bo‘lsa, o‘sha ishlatiladi).'
              : pendingAction?.type === 'gen_secret'
                ? 'Kriptografik tasodifiy maxfiy kalit yaratilib saqlanadi. Avvalgi secret o‘rniga yangisi yoziladi.'
                : pendingAction?.type === 'delete_webhook'
                  ? `${pendingAction.bot === 'admin' ? 'Admin' : 'Customer'} Bot uchun o‘rnatilgan joriy Telegram webhook o‘chiriladi.`
                  : pendingAction?.type === 'set_webhook'
                    ? `Telegram API orqali ${pendingAction.bot === 'admin' ? 'Admin' : 'Customer'} Bot webhook manzili o‘rnatiladi.`
                    : ''
        }
        details={
          pendingAction?.type === 'save'
            ? Object.keys(pendingUpdates).map((k) => `Yangilanadi: ${k}`)
            : pendingAction?.type === 'set_webhook'
              ? [
                  (drafts[
                    pendingAction.bot === 'admin'
                      ? 'telegram.adminWebhookUrl'
                      : 'telegram.customerWebhookUrl'
                  ] || '').trim() ||
                    `${originIsPublic ? currentOrigin : data?.managedByHost.appUrl ?? ''}/api/webhooks/${pendingAction.bot}-bot`,
                ]
              : undefined
        }
        destructive={pendingAction?.type === 'clear' || pendingAction?.type === 'delete_webhook'}
        confirmLabel="Tasdiqlash"
        busy={busy}
        onConfirm={executePending}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
