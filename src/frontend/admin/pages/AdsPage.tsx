import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Plus, Search } from 'lucide-react';
import {
  AD_STATUS_LABELS,
  AD_STATUS_TONES,
  formatMoney,
  formatShortDate,
  REJECTION_PRESETS,
} from '../../../shared/types/client-admin';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  BottomSheet,
  ConfirmSheet,
  EmptyCard,
  FilterStrip,
  PageHeader,
  PaginationBar,
  SkeletonCards,
  StatusText,
  TextAreaField,
  TextField,
} from '../components/mobile/MobileUI';

type AdFilter =
  | 'all'
  | 'new'
  | 'moderation'
  | 'approved'
  | 'ready_to_publish'
  | 'published'
  | 'rejected'
  | 'expired'
  | 'archived';

const FILTERS: Array<{ id: AdFilter; label: string }> = [
  { id: 'all', label: 'Barchasi' },
  { id: 'new', label: 'Yangi' },
  { id: 'moderation', label: 'Moderatsiyada' },
  { id: 'approved', label: 'Tasdiqlangan' },
  { id: 'ready_to_publish', label: 'Nashr kutilmoqda' },
  { id: 'published', label: 'Nashr qilingan' },
  { id: 'rejected', label: 'Rad etilgan' },
  { id: 'expired', label: 'Muddati tugagan' },
  { id: 'archived', label: 'Arxivlangan' },
];

const PAGE_SIZE = 10;

export function AdsPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [ads, setAds] = useState<Array<Record<string, unknown>>>([]);
  const [channels, setChannels] = useState<Array<Record<string, unknown>>>([]);
  const [plans, setPlans] = useState<Array<Record<string, unknown>>>([]);
  const [filter, setFilter] = useState<AdFilter>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selectedAd, setSelectedAd] = useState<Record<string, unknown> | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Record<string, unknown> | null>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formBody, setFormBody] = useState('');
  const [formCategory, setFormCategory] = useState('Umumiy');
  const [formBudget, setFormBudget] = useState('0');
  const [formCurrency, setFormCurrency] = useState<'UZS' | 'USD'>('UZS');
  const [formUrl, setFormUrl] = useState('');
  const [formButtonText, setFormButtonText] = useState('Batafsil');
  const [formPlanId, setFormPlanId] = useState('');
  const [formChannelId, setFormChannelId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [adsRes, chRes, plRes] = await Promise.all([
        clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/advertisements', ctx),
        clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/channels', ctx),
        clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/pricing_plans', ctx),
      ]);
      setAds(adsRes.items);
      setChannels(chRes.items);
      setPlans(plRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'E’lonlarni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ads.filter((ad) => {
      const st = String(ad.status ?? 'new');
      if (filter === 'moderation' && !['pending', 'moderation'].includes(st)) return false;
      if (filter !== 'all' && filter !== 'moderation' && st !== filter) return false;
      if (!q) return true;
      return (
        String(ad.id ?? '').toLowerCase().includes(q) ||
        String(ad.title ?? '').toLowerCase().includes(q) ||
        String(ad.body ?? '').toLowerCase().includes(q) ||
        String(ad.customerName ?? '').toLowerCase().includes(q) ||
        String(ad.customerUsername ?? '').toLowerCase().includes(q)
      );
    });
  }, [ads, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [filter, search]);

  const resetForm = () => {
    setFormTitle('');
    setFormBody('');
    setFormCategory('Umumiy');
    setFormBudget('0');
    setFormCurrency('UZS');
    setFormUrl('');
    setFormButtonText('Batafsil');
    setFormPlanId('');
    setFormChannelId('');
    setEditMode(false);
  };

  const openEdit = (ad: Record<string, unknown>) => {
    setFormTitle(String(ad.title ?? ''));
    setFormBody(String(ad.body ?? ad.description ?? ''));
    setFormCategory(String(ad.category ?? 'Umumiy'));
    setFormBudget(String(ad.budgetAmount ?? 0));
    setFormCurrency(String(ad.currency ?? 'UZS') === 'USD' ? 'USD' : 'UZS');
    setFormUrl(String(ad.targetUrl ?? ''));
    setFormButtonText(String(ad.buttonText ?? 'Batafsil'));
    setFormPlanId(String(ad.planId ?? ''));
    setFormChannelId(String(ad.channelId ?? ''));
    setEditMode(true);
    setCreateOpen(true);
  };

  const submitForm = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        title: formTitle.trim(),
        body: formBody.trim(),
        category: formCategory.trim() || 'Umumiy',
        budgetAmount: Number(formBudget) || 0,
        currency: formCurrency,
        targetUrl: formUrl.trim() || undefined,
        buttonText: formButtonText.trim() || 'Batafsil',
        planId: formPlanId || undefined,
        channelId: formChannelId || undefined,
      };
      if (editMode && selectedAd) {
        const res = await clientAdminRequest<{ item: Record<string, unknown> }>(
          `/advertisements/${encodeURIComponent(String(selectedAd.id))}`,
          ctx,
          { method: 'PATCH', body: JSON.stringify(payload) },
        );
        setAds((prev) => prev.map((a) => (String(a.id) === String(res.item.id) ? res.item : a)));
        setSelectedAd(res.item);
        setSuccess('E’lon yangilandi.');
      } else {
        const res = await clientAdminRequest<{ item: Record<string, unknown> }>(
          '/advertisements',
          ctx,
          { method: 'POST', body: JSON.stringify(payload) },
        );
        setAds((prev) => [res.item, ...prev]);
        setSuccess('Yangi e’lon yaratildi.');
      }
      setCreateOpen(false);
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'E’lonni saqlab bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (ad: Record<string, unknown>, status: string, reason?: string) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await clientAdminRequest<{ item: Record<string, unknown> }>(
        `/advertisements/${encodeURIComponent(String(ad.id))}/status`,
        ctx,
        {
          method: 'PATCH',
          body: JSON.stringify({ status, reason, notifyCustomer: true }),
        },
      );
      setAds((prev) => prev.map((a) => (String(a.id) === String(res.item.id) ? res.item : a)));
      setSelectedAd(res.item);
      setRejectOpen(false);
      setRejectReason('');
      setSuccess(`E’lon statusi: ${AD_STATUS_LABELS[status] ?? status}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Statusni o‘zgartirib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  const extendAd = async (ad: Record<string, unknown>, days: number) => {
    setBusy(true);
    setError(null);
    try {
      const res = await clientAdminRequest<{ item: Record<string, unknown> }>(
        `/advertisements/${encodeURIComponent(String(ad.id))}/extend`,
        ctx,
        { method: 'POST', body: JSON.stringify({ days }) },
      );
      setAds((prev) => prev.map((a) => (String(a.id) === String(res.item.id) ? res.item : a)));
      setSelectedAd(res.item);
      setSuccess(`Muddat +${days} kunga uzaytirildi.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Muddatni uzaytirib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  const publishAd = async (ad: Record<string, unknown>, allowDuplicate = false) => {
    const channelId = String(ad.channelId ?? channels[0]?.id ?? '');
    if (!channelId) {
      setError('Nashr qilish uchun avval kanal tanlang.');
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await clientAdminRequest('/publishing/publish', ctx, {
        method: 'POST',
        body: JSON.stringify({ adId: String(ad.id), channelId, allowDuplicate }),
      });
      await load();
      setSuccess('E’lon kanalga nashr qilindi.');
      setSelectedAd(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nashr qilishda xatolik.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      await clientAdminRequest(`/advertisements/${encodeURIComponent(String(deleteTarget.id))}`, ctx, {
        method: 'DELETE',
      });
      setAds((prev) => prev.filter((a) => String(a.id) !== String(deleteTarget.id)));
      setDeleteTarget(null);
      setSelectedAd(null);
      setSuccess('E’lon o‘chirildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'E’lonni o‘chirib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="E’lonlarni boshqarish"
        subtitle={`${filtered.length} ta e’lon ko‘rsatilmoqda`}
        action={
          <button
            type="button"
            onClick={() => {
              resetForm();
              setCreateOpen(true);
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-blue-600 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Yangi
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ID, sarlavha yoki mijoz bo‘yicha qidirish…"
          className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
        />
      </div>

      <FilterStrip
        items={FILTERS.map((f) => ({
          id: f.id,
          label: f.label,
          count:
            f.id === 'all'
              ? ads.length
              : f.id === 'moderation'
                ? ads.filter((a) => ['pending', 'moderation'].includes(String(a.status ?? ''))).length
                : ads.filter((a) => String(a.status ?? 'new') === f.id).length,
        }))}
        active={filter}
        onChange={setFilter}
      />

      {loading ? (
        <SkeletonCards count={4} />
      ) : paginated.length === 0 ? (
        <EmptyCard
          title="E’lonlar topilmadi"
          description="Tanlangan filtr bo‘yicha e’lon yo‘q."
        />
      ) : (
        <div className="space-y-2.5">
          {paginated.map((ad) => {
            const st = String(ad.status ?? 'new');
            return (
              <button
                key={String(ad.id)}
                type="button"
                onClick={() => setSelectedAd(ad)}
                className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2 active:scale-[0.99] transition-transform"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-slate-400 truncate">
                      {String(ad.id)} · {String(ad.category ?? 'Umumiy')}
                    </p>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {String(ad.title ?? 'Nomsiz e’lon')}
                    </h3>
                  </div>
                  <StatusText
                    label={AD_STATUS_LABELS[st] ?? st}
                    tone={AD_STATUS_TONES[st] ?? 'muted'}
                  />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                  {String(ad.body ?? ad.description ?? '')}
                </p>
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
                  <span className="truncate">
                    {String(ad.customerName ?? 'Mijoz')}
                    {ad.customerUsername ? ` @${String(ad.customerUsername).replace(/^@/, '')}` : ''}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                    {formatMoney(Number(ad.budgetAmount ?? 0), String(ad.currency ?? 'UZS'))}
                  </span>
                </div>
              </button>
            );
          })}
          <PaginationBar page={page} totalPages={totalPages} onChange={setPage} />
        </div>
      )}

      {/* Ad Detail Bottom Sheet */}
      <BottomSheet
        open={Boolean(selectedAd)}
        title={String(selectedAd?.title ?? 'E’lon tafsiloti')}
        onClose={() => setSelectedAd(null)}
        footer={
          selectedAd && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => changeStatus(selectedAd, 'approved')}
                className="min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-medium"
              >
                Tasdiqlash
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setRejectOpen(true)}
                className="min-h-[44px] rounded-xl bg-rose-600 text-white text-xs font-medium"
              >
                Rad etish
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => publishAd(selectedAd, String(selectedAd.status) === 'published')}
                className="min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-medium"
              >
                {String(selectedAd.status) === 'published' ? 'Qayta nashr' : 'Nashr qilish'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => openEdit(selectedAd)}
                className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                Tahrirlash
              </button>
            </div>
          )
        }
      >
        {selectedAd && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono text-slate-500">{String(selectedAd.id)}</span>
              <StatusText
                label={AD_STATUS_LABELS[String(selectedAd.status ?? 'new')] ?? String(selectedAd.status)}
                tone={AD_STATUS_TONES[String(selectedAd.status ?? 'new')] ?? 'muted'}
              />
            </div>
            <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
              {String(selectedAd.body ?? selectedAd.description ?? '')}
            </p>
            <dl className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500">Mijoz</dt>
                <dd className="text-slate-900 dark:text-slate-100 text-right">
                  {String(selectedAd.customerName ?? '—')}
                </dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500">Budjet</dt>
                <dd className="font-semibold tabular-nums">
                  {formatMoney(Number(selectedAd.budgetAmount ?? 0), String(selectedAd.currency ?? 'UZS'))}
                </dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500">Reja</dt>
                <dd>{String(selectedAd.planName || 'Tanlanmagan')}</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500">Kanal</dt>
                <dd>{String(selectedAd.channelTitle || 'Tanlanmagan')}</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500">Yaratilgan</dt>
                <dd className="tabular-nums">{formatShortDate(selectedAd.createdAt)}</dd>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <dt className="text-slate-500">Muddati</dt>
                <dd className="tabular-nums">{formatShortDate(selectedAd.expiresAt)}</dd>
              </div>
              {Boolean(selectedAd.rejectionReason) && (
                <div className="py-2 space-y-0.5">
                  <dt className="text-rose-600 dark:text-rose-400">Rad etish sababi</dt>
                  <dd className="text-slate-700 dark:text-slate-300">
                    {String(selectedAd.rejectionReason)}
                  </dd>
                </div>
              )}
              {Boolean(selectedAd.publishedUrl) && (
                <div className="py-2 flex justify-between gap-2">
                  <dt className="text-slate-500">Nashr havolasi</dt>
                  <dd>
                    <a
                      href={String(selectedAd.publishedUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400"
                    >
                      Ochish <ExternalLink className="w-3 h-3" />
                    </a>
                  </dd>
                </div>
              )}
            </dl>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => extendAd(selectedAd, 7)}
                className="min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-medium"
              >
                +7 kun
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => changeStatus(selectedAd, 'archived')}
                className="min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-medium"
              >
                Arxivlash
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteTarget(selectedAd)}
                className="min-h-[42px] rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-medium"
              >
                O‘chirish
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Reject Reason Sheet */}
      <BottomSheet
        open={rejectOpen}
        title="Rad etish sababi"
        onClose={() => setRejectOpen(false)}
        footer={
          <button
            type="button"
            disabled={busy || !rejectReason.trim()}
            onClick={() => selectedAd && changeStatus(selectedAd, 'rejected', rejectReason.trim())}
            className="w-full min-h-[46px] rounded-xl bg-rose-600 text-white text-sm font-medium disabled:opacity-50"
          >
            Rad etishni tasdiqlash
          </button>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            {REJECTION_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setRejectReason(preset)}
                className="w-full text-left min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300"
              >
                {preset}
              </button>
            ))}
          </div>
          <TextAreaField
            label="Yoki o‘z sababingizni yozing"
            value={rejectReason}
            onChange={setRejectReason}
            placeholder="Sabab matni…"
          />
        </div>
      </BottomSheet>

      {/* Create / Edit Sheet */}
      <BottomSheet
        open={createOpen}
        title={editMode ? 'E’lonni tahrirlash' : 'Yangi e’lon qo‘shish'}
        onClose={() => setCreateOpen(false)}
        footer={
          <button
            type="button"
            disabled={busy || formTitle.trim().length < 2 || formBody.trim().length < 5}
            onClick={submitForm}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50"
          >
            {busy ? 'Saqlanmoqda…' : 'Saqlash'}
          </button>
        }
      >
        <div className="space-y-3">
          <TextField label="Sarlavha" value={formTitle} onChange={setFormTitle} required />
          <TextAreaField label="E’lon matni" value={formBody} onChange={setFormBody} rows={4} required />
          <TextField label="Kategoriya" value={formCategory} onChange={setFormCategory} />
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <TextField
                label="Budjet"
                value={formBudget}
                onChange={setFormBudget}
                inputMode="numeric"
                type="number"
              />
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Valyuta</span>
              <select
                value={formCurrency}
                onChange={(e) => setFormCurrency(e.target.value === 'USD' ? 'USD' : 'UZS')}
                className="w-full min-h-[44px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              >
                <option value="UZS">UZS</option>
                <option value="USD">USD</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Reklama tarifi</span>
            <select
              value={formPlanId}
              onChange={(e) => setFormPlanId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="">Tanlanmagan</option>
              {plans.map((p) => (
                <option key={String(p.id)} value={String(p.id)}>
                  {String(p.name)} — {formatMoney(Number(p.price ?? 0), String(p.currency ?? 'UZS'))}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Nashr kanali</span>
            <select
              value={formChannelId}
              onChange={(e) => setFormChannelId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="">Tanlanmagan</option>
              {channels.map((c) => (
                <option key={String(c.id)} value={String(c.id)}>
                  {String(c.title)}
                </option>
              ))}
            </select>
          </label>
          <TextField label="Havola (ixtiyoriy)" value={formUrl} onChange={setFormUrl} inputMode="url" placeholder="https://..." />
          <TextField label="Tugma matni" value={formButtonText} onChange={setFormButtonText} />
        </div>
      </BottomSheet>

      <ConfirmSheet
        open={Boolean(deleteTarget)}
        title="E’lonni o‘chirish"
        message={`"${String(deleteTarget?.title ?? '')}" e’lonini butunlay o‘chirmoqchimisiz?`}
        confirmLabel="O‘chirish"
        danger
        busy={busy}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
