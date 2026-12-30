import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Send } from 'lucide-react';
import { formatShortDate } from '../../../shared/types/client-admin';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  BottomSheet,
  EmptyCard,
  FilterStrip,
  PageHeader,
  SkeletonCards,
  StatusText,
} from '../components/mobile/MobileUI';

type PubTab = 'all' | 'queued' | 'scheduled' | 'published' | 'failed';

export function PublishingPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [jobs, setJobs] = useState<Array<Record<string, unknown>>>([]);
  const [ads, setAds] = useState<Array<Record<string, unknown>>>([]);
  const [channels, setChannels] = useState<Array<Record<string, unknown>>>([]);
  const [templates, setTemplates] = useState<Array<Record<string, unknown>>>([]);
  const [tab, setTab] = useState<PubTab>('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [adId, setAdId] = useState('');
  const [channelId, setChannelId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [jRes, aRes, cRes, tRes] = await Promise.all([
        clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/publishing', ctx),
        clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/advertisements', ctx),
        clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/channels', ctx),
        clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/templates', ctx),
      ]);
      setJobs(jRes.items);
      setAds(aRes.items);
      setChannels(cRes.items);
      setTemplates(tRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nashrlar ma’lumotini yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = jobs.filter((j) => (tab === 'all' ? true : String(j.status) === tab));

  const publish = async (allowDuplicate = false) => {
    if (!adId || !channelId) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await clientAdminRequest('/publishing/publish', ctx, {
        method: 'POST',
        body: JSON.stringify({
          adId,
          channelId,
          templateId: templateId || undefined,
          scheduledAt: scheduledAt || undefined,
          allowDuplicate,
        }),
      });
      setSheetOpen(false);
      setScheduledAt('');
      setSuccess(scheduledAt ? 'Nashr rejalashtirildi.' : 'E’lon kanalga nashr qilindi.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nashr qilishda xatolik yuz berdi.');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const retryJob = async (job: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await clientAdminRequest('/publishing/publish', ctx, {
        method: 'POST',
        body: JSON.stringify({
          adId: String(job.adId),
          channelId: String(job.channelId),
          allowDuplicate: true,
        }),
      });
      setSuccess('E’lon qayta nashr qilindi.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Qayta nashr xatoligi.');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const cancelJob = async (jobId: string) => {
    setBusy(true);
    try {
      await clientAdminRequest(`/publishing/${encodeURIComponent(jobId)}/cancel`, ctx, {
        method: 'POST',
      });
      setSuccess('Nashr bekor qilindi.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bekor qilib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Nashrlarni boshqarish"
        subtitle="Takroriy nashrdan himoya faol"
        action={
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="min-h-[44px] px-3.5 rounded-xl bg-blue-600 text-white text-xs font-medium inline-flex items-center gap-1"
          >
            <Send className="w-3.5 h-3.5" />
            Nashr
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <FilterStrip
        items={[
          { id: 'all', label: 'Barchasi', count: jobs.length },
          { id: 'queued', label: 'Navbatda' },
          { id: 'scheduled', label: 'Rejali' },
          { id: 'published', label: 'Nashr etilgan' },
          { id: 'failed', label: 'Xatolik' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {loading ? (
        <SkeletonCards count={3} />
      ) : filtered.length === 0 ? (
        <EmptyCard title="Nashrlar topilmadi" description="Yangi nashr yaratish uchun yuqoridagi tugmani bosing." />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((j) => {
            const st = String(j.status ?? 'queued');
            return (
              <div
                key={String(j.id)}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {String(j.adTitle ?? j.adId)}
                    </h3>
                    <p className="text-slate-500 truncate">{String(j.channelTitle ?? j.channelId)}</p>
                  </div>
                  <StatusText
                    label={st}
                    tone={st === 'published' ? 'green' : st === 'failed' ? 'red' : 'amber'}
                  />
                </div>
                {Boolean(j.telegramMessageId) && (
                  <p className="font-mono text-slate-500">Message ID: {String(j.telegramMessageId)}</p>
                )}
                {Boolean(j.errorMessage) && (
                  <p className="text-rose-600 dark:text-rose-400">{String(j.errorMessage)}</p>
                )}
                <p className="text-slate-400 tabular-nums">{formatShortDate(j.publishedAt ?? j.scheduledAt ?? j.createdAt)}</p>
                <div className="flex items-center gap-2 pt-1">
                  {Boolean(j.publishedUrl) && (
                    <a
                      href={String(j.publishedUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-[40px] px-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium inline-flex items-center gap-1"
                    >
                      Ochish <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {(st === 'failed' || st === 'published') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => retryJob(j)}
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-medium"
                    >
                      Qayta nashr
                    </button>
                  )}
                  {(st === 'queued' || st === 'scheduled') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => cancelJob(String(j.id))}
                      className="min-h-[40px] px-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-medium"
                    >
                      Bekor qilish
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BottomSheet
        open={sheetOpen}
        title="Kanalga nashr qilish"
        onClose={() => setSheetOpen(false)}
        footer={
          <button
            type="button"
            disabled={busy || !adId || !channelId}
            onClick={() => publish(false)}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50"
          >
            {busy ? 'Yuborilmoqda…' : scheduledAt ? 'Rejalashtirish' : 'Hozir nashr qilish'}
          </button>
        }
      >
        <div className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">E’lon</span>
            <select
              value={adId}
              onChange={(e) => setAdId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="">Tanlang…</option>
              {ads.map((a) => (
                <option key={String(a.id)} value={String(a.id)}>
                  {String(a.title)}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Kanal</span>
            <select
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="">Tanlang…</option>
              {channels.map((c) => (
                <option key={String(c.id)} value={String(c.id)}>
                  {String(c.title)}
                </option>
              ))}
            </select>
          </label>
          {templates.length > 0 && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Shablon (ixtiyoriy)</span>
              <select
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              >
                <option value="">Shablonsiz</option>
                {templates.map((t) => (
                  <option key={String(t.id)} value={String(t.id)}>
                    {String(t.name)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Rejali vaqt (ixtiyoriy)</span>
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            />
          </label>
        </div>
      </BottomSheet>
    </div>
  );
}
