import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { listCollectionDocs } from '../../../shared/lib/firestore-db';
import { formatFirestoreUserMessage } from '../../../shared/lib/firebase';
import { formatDateTime } from '../../../shared/lib/api-client';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
} from '../../../shared/components/StateViews';

export function AdminSecurityAudit() {
  const [roles, setRoles] = useState<Array<Record<string, unknown>>>([]);
  const [admins, setAdmins] = useState<Array<Record<string, unknown>>>([]);
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rolesDocs, adminsDocs, logsDocs] = await Promise.all([
        listCollectionDocs('roles', 50),
        listCollectionDocs('admins', 50),
        listCollectionDocs('audit_logs', 100),
      ]);
      setRoles(rolesDocs);
      setAdmins(adminsDocs);
      setLogs(
        logsDocs.sort((a, b) =>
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
    void loadData();
  }, [loadData]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Xavfsizlik, RBAC va Audit
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Firestore xavfsizlik qoidalari bilan himoyalangan administrator rollari va audit jurnali
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RefreshCw className="w-4 h-4" />
          Yangilash
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <LoadingRows count={5} />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Administratorlar ({admins.length})
              </div>
              {admins.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    title="Admin yozuvlari yo‘q"
                    description="Umumiy ko‘rinish bo‘limidan boshlang‘ich sozlashni ishga tushiring."
                  />
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {admins.map((a) => (
                    <div
                      key={String(a.id)}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {String(a.displayName ?? a.email)}
                        </p>
                        <p className="text-slate-500 truncate">{String(a.email)}</p>
                      </div>
                      <span className="font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {String(a.roleId)} · {String(a.status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100">
                RBAC rollar ({roles.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {roles.map((r) => {
                  const perms = Array.isArray(r.permissionCodes) ? r.permissionCodes : [];
                  return (
                    <div key={String(r.id)} className="px-4 py-3 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {String(r.name)}
                        </span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {perms.length} ruxsat
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {String(r.description ?? '')}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Audit jurnali ({logs.length})
            </div>
            {logs.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="Audit jurnali bo‘sh"
                  description="Muhim amallar bajarilgach bu yerda yoziladi."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Amal</th>
                      <th className="px-4 py-2.5 font-medium">Ijrochi</th>
                      <th className="px-4 py-2.5 font-medium">Resurs</th>
                      <th className="px-4 py-2.5 font-medium">Holat</th>
                      <th className="px-4 py-2.5 font-medium text-right">Vaqt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {logs.slice(0, 100).map((entry, idx) => (
                      <tr
                        key={String(entry.id ?? idx)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-2.5 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {String(entry.action ?? '—')}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {String(entry.actorEmail ?? entry.actorId ?? '—')}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {String(entry.resourceType ?? '—')}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {String(entry.status ?? '—')}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-500 tabular-nums whitespace-nowrap">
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
      )}
    </div>
  );
}
