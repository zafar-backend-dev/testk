import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Settings } from 'lucide-react';
import type { BotDiagnostic } from '../../../shared/types/platform';
import { apiRequest } from '../../../shared/lib/api-client';
import { ErrorBanner, LoadingRows } from '../../../shared/components/StateViews';

interface BotsStatusResponse {
  env: {
    customerBotConfigured: boolean;
    adminBotConfigured: boolean;
    superAdminBotConfigured?: boolean;
    superAdminChatIdConfigured?: boolean;
    storageChannelConfigured?: boolean;
    appUrl: string | null;
  };
  bots: {
    customer: BotDiagnostic;
    admin: BotDiagnostic;
    superAdmin?: BotDiagnostic;
  };
}

export function AdminBotsConfig({
  onOpenSettings,
  onUnauthorized,
}: {
  onOpenSettings: () => void;
  onUnauthorized: () => void;
}) {
  const [data, setData] = useState<BotsStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<BotsStatusResponse>('/api/admin/bots-status', {
        onUnauthorized,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Telegram botlar holatini yuklashda xatolik',
      );
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Telegram botlar holati
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Customer Bot, Admin Bot va Super Admin Bot (3-bot) ulanish holati
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium whitespace-nowrap"
          >
            <Settings className="w-4 h-4" />
            Sozlamalar
          </button>
          <button
            type="button"
            onClick={loadConfig}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadConfig} />}

      {loading && !data ? (
        <LoadingRows count={4} />
      ) : data ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {[
            { title: 'Customer Bot', info: data.bots.customer },
            { title: 'Admin Bot', info: data.bots.admin },
            ...(data.bots.superAdmin
              ? [{ title: 'Super Admin Bot (3-bot)', info: data.bots.superAdmin }]
              : []),
          ].map(({ title, info }) => (
            <section
              key={title}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {title}
                </h3>
                <span className={info.configured ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400 font-medium'}>
                  {info.configured ? 'Token ulangan' : 'Token kiritilmagan'}
                </span>
              </div>
              {info.botInfo && (
                <p className="font-mono text-slate-700 dark:text-slate-300">
                  @{info.botInfo.username ?? info.botInfo.first_name} (ID: {info.botInfo.id})
                </p>
              )}
              <p className="text-slate-500">
                WebApp URL: <span className="font-mono text-slate-800 dark:text-slate-200 break-all">{info.webAppUrl ?? '—'}</span>
              </p>
              {info.webhookInfo && (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3 font-mono space-y-1">
                  <p className="break-all">Webhook: {info.webhookInfo.url || 'o‘rnatilmagan'}</p>
                  <p className="text-slate-500">Kutilayotgan: {info.webhookInfo.pending_update_count}</p>
                  {info.webhookInfo.last_error_message && (
                    <p className="text-amber-600 dark:text-amber-400 break-all">
                      Xato: {info.webhookInfo.last_error_message}
                    </p>
                  )}
                </div>
              )}
              {info.error && (
                <p className="text-red-600 dark:text-red-400">{info.error}</p>
              )}
            </section>
          ))}
        </div>
      ) : null}
    </div>
  );
}
