import { useCallback, useEffect, useState } from 'react';
import {
  AD_STATUS_LABELS,
  formatShortDate,
  REJECTION_PRESETS,
} from '../../../shared/types/client-admin';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  BottomSheet,
  EmptyCard,
  FilterStrip,
  PageHeader,
  SkeletonCards,
  StatusText,
  TextAreaField,
} from '../components/mobile/MobileUI';

interface AnalysisResult {
  adId: string;
  urls: string[];
  mediaCount: number;
  blockedWordsFound: string[];
  duplicateAds: Array<{ id: string; title: string; status: string }>;
  linkLimitExceeded: boolean;
  flags: string[];
}

export function ModerationPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [tab, setTab] = useState<'queue' | 'history'>('queue');
  const [queue, setQueue] = useState<Array<Record<string, unknown>>>([]);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [activeAd, setActiveAd] = useState<Record<string, unknown> | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [adsRes, histRes] = await Promise.all([
        clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/advertisements', ctx),
        clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/moderation/history', ctx),
      ]);
      setQueue(
        adsRes.items.filter((a) =>
          ['new', 'pending', 'moderation'].includes(String(a.status ?? 'new')),
        ),
      );
      setHistory(histRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderatsiya ma’lumotlarini yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const inspect = async (ad: Record<string, unknown>) => {
    setActiveAd(ad);
    setAnalysis(null);
    setReason('');
    setNote('');
    try {
      const res = await clientAdminRequest<AnalysisResult>(
        `/moderation/analyze/${encodeURIComponent(String(ad.id))}`,
        ctx,
      );
      setAnalysis(res);
    } catch {
      // Optional check
    }
  };

  const decide = async (status: 'approved' | 'rejected') => {
    if (!activeAd) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await clientAdminRequest(
        `/advertisements/${encodeURIComponent(String(activeAd.id))}/status`,
        ctx,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            reason: status === 'rejected' ? reason.trim() : undefined,
            note: note.trim() || undefined,
            notifyCustomer: true,
          }),
        },
      );
      setActiveAd(null);
      setSuccess(status === 'approved' ? 'E’lon tasdiqlandi.' : 'E’lon rad etildi.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Amalni bajarib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  // Moderator activity stats derived from history
  const modStats = history.reduce<Record<string, { approved: number; rejected: number }>>((acc, h) => {
    const name = String(h.moderatorName ?? 'Admin');
    if (!acc[name]) acc[name] = { approved: 0, rejected: 0 };
    if (h.toStatus === 'approved') acc[name].approved += 1;
    if (h.toStatus === 'rejected') acc[name].rejected += 1;
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <PageHeader
        title="Moderatsiya"
        subtitle={`Navbatda: ${queue.length} ta · Tarix: ${history.length} ta`}
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <FilterStrip
        items={[
          { id: 'queue', label: 'Navbat', count: queue.length },
          { id: 'history', label: 'Tarix va faoliyat', count: history.length },
        ]}
        active={tab}
        onChange={setTab}
      />

      {loading ? (
        <SkeletonCards count={3} />
      ) : tab === 'queue' ? (
        queue.length === 0 ? (
          <EmptyCard
            title="Moderatsiya navbati bo‘sh"
            description="Barcha yangi e’lonlar ko‘rib chiqilgan."
          />
        ) : (
          <div className="space-y-2.5">
            {queue.map((ad) => (
              <button
                key={String(ad.id)}
                type="button"
                onClick={() => inspect(ad)}
                className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2 active:scale-[0.99]"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {String(ad.title ?? 'Nomsiz e’lon')}
                  </h3>
                  <StatusText label={AD_STATUS_LABELS[String(ad.status ?? 'new')] ?? 'Yangi'} tone="amber" />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                  {String(ad.body ?? ad.description ?? '')}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {String(ad.customerName ?? 'Mijoz')} · {formatShortDate(ad.createdAt)}
                </p>
              </button>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-3">
          {Object.keys(modStats).length > 0 && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Moderatorlar faoliyati
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {Object.entries(modStats).map(([name, st]) => (
                  <div key={name} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{name}</span>
                    <span className="tabular-nums text-slate-500">
                      <span className="text-emerald-600 dark:text-emerald-400">+{st.approved}</span>
                      {' · '}
                      <span className="text-rose-600 dark:text-rose-400">-{st.rejected}</span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {history.length === 0 ? (
            <EmptyCard title="Tarix bo‘sh" description="Hozircha moderatsiya qarorlari yo‘q." />
          ) : (
            history.map((h) => (
              <div
                key={String(h.id)}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {String(h.adTitle ?? h.adId)}
                  </span>
                  <StatusText
                    label={`${String(h.fromStatus)} → ${String(h.toStatus)}`}
                    tone={h.toStatus === 'approved' ? 'green' : h.toStatus === 'rejected' ? 'red' : 'muted'}
                  />
                </div>
                {Boolean(h.reason) && (
                  <p className="text-rose-600 dark:text-rose-400">Sabab: {String(h.reason)}</p>
                )}
                <p className="text-slate-500 tabular-nums">
                  {String(h.moderatorName ?? 'Admin')} · {formatShortDate(h.createdAt)}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      <BottomSheet
        open={Boolean(activeAd)}
        title="E’lonni tekshirish"
        onClose={() => setActiveAd(null)}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy || !reason.trim()}
              onClick={() => decide('rejected')}
              className="min-h-[46px] rounded-xl bg-rose-600 text-white text-sm font-medium disabled:opacity-50"
            >
              Rad etish
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => decide('approved')}
              className="min-h-[46px] rounded-xl bg-emerald-600 text-white text-sm font-medium disabled:opacity-50"
            >
              Tasdiqlash
            </button>
          </div>
        }
      >
        {activeAd && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {String(activeAd.title ?? '')}
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                {String(activeAd.body ?? activeAd.description ?? '')}
              </p>
            </div>

            {analysis && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Avtomatik tekshiruv
                </p>
                <p className="text-slate-600 dark:text-slate-400">
                  Havolalar: {analysis.urls.length} · Media: {analysis.mediaCount} · Takroriy: {analysis.duplicateAds.length}
                </p>
                {analysis.blockedWordsFound.length > 0 && (
                  <p className="text-rose-600 dark:text-rose-400">
                    Taqiqlangan so‘zlar: {analysis.blockedWordsFound.join(', ')}
                  </p>
                )}
                {analysis.duplicateAds.length > 0 && (
                  <p className="text-amber-600 dark:text-amber-400">
                    Takroriy e’lonlar: {analysis.duplicateAds.map((d) => d.title).join(', ')}
                  </p>
                )}
                {analysis.flags.length === 0 && (
                  <p className="text-emerald-600 dark:text-emerald-400">
                    Spam yoki takroriy belgilar aniqlanmadi.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <p className="font-medium text-slate-700 dark:text-slate-300">
                Rad etish sababi (rad etishda majburiy)
              </p>
              {REJECTION_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setReason(p)}
                  className="w-full text-left min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                >
                  {p}
                </button>
              ))}
              <TextAreaField
                label="Maxsus sabab"
                value={reason}
                onChange={setReason}
                rows={2}
                placeholder="Sabab…"
              />
            </div>

            <TextAreaField
              label="Mijozga izoh (ixtiyoriy)"
              value={note}
              onChange={setNote}
              rows={2}
              placeholder="Telegram orqali yuboriladigan izoh…"
            />
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
