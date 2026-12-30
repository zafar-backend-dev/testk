import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { formatMoney } from '../../../shared/types/client-admin';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  BottomSheet,
  ConfirmSheet,
  EmptyCard,
  PageHeader,
  SkeletonCards,
  StatusText,
  TextAreaField,
  TextField,
  ToggleRow,
} from '../components/mobile/MobileUI';

export function PricingPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [plans, setPlans] = useState<Array<Record<string, unknown>>>([]);
  const [channels, setChannels] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Record<string, unknown> | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState<'UZS' | 'USD'>('UZS');
  const [durationDays, setDurationDays] = useState('7');
  const [postCount, setPostCount] = useState('1');
  const [featuresText, setFeaturesText] = useState('');
  const [channelIds, setChannelIds] = useState<string[]>([]);
  const [status, setStatus] = useState<'active' | 'paused' | 'archived'>('active');
  const [visible, setVisible] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pRes, cRes] = await Promise.all([
        clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/pricing', ctx),
        clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/channels', ctx),
      ]);
      setPlans(pRes.items);
      setChannels(cRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tariflarni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setPrice('');
    setCurrency('UZS');
    setDurationDays('7');
    setPostCount('1');
    setFeaturesText('');
    setChannelIds([]);
    setStatus('active');
    setVisible(true);
    setSheetOpen(true);
  };

  const openEdit = (p: Record<string, unknown>) => {
    setEditing(p);
    setName(String(p.name ?? ''));
    setDescription(String(p.description ?? ''));
    setPrice(String(p.price ?? 0));
    setCurrency(String(p.currency ?? 'UZS') === 'USD' ? 'USD' : 'UZS');
    setDurationDays(String(p.durationDays ?? 7));
    setPostCount(String(p.postCount ?? 1));
    setFeaturesText(Array.isArray(p.features) ? p.features.join('\n') : '');
    setChannelIds(Array.isArray(p.channelIds) ? p.channelIds.map(String) : []);
    setStatus(
      p.status === 'paused' || p.status === 'archived' ? p.status : 'active',
    );
    setVisible(p.visibleToCustomers !== false);
    setSheetOpen(true);
  };

  const toggleChannel = (cid: string) => {
    setChannelIds((prev) =>
      prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid],
    );
  };

  const savePlan = async () => {
    setBusy(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        price: Number(price) || 0,
        currency,
        durationDays: Number(durationDays) || 7,
        postCount: Number(postCount) || 1,
        channelIds,
        features: featuresText
          .split('\n')
          .map((f) => f.trim())
          .filter(Boolean),
        status,
        visibleToCustomers: visible,
      };
      if (editing) {
        const res = await clientAdminRequest<{ item: Record<string, unknown> }>(
          `/pricing/${encodeURIComponent(String(editing.id))}`,
          ctx,
          { method: 'PATCH', body: JSON.stringify(payload) },
        );
        setPlans((prev) => prev.map((x) => (String(x.id) === String(res.item.id) ? res.item : x)));
        setSuccess('Tarif yangilandi.');
      } else {
        const res = await clientAdminRequest<{ item: Record<string, unknown> }>('/pricing', ctx, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setPlans((prev) => [res.item, ...prev]);
        setSuccess('Yangi tarif yaratildi.');
      }
      setSheetOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tarifni saqlab bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await clientAdminRequest(`/pricing/${encodeURIComponent(String(deleteTarget.id))}`, ctx, {
        method: 'DELETE',
      });
      setPlans((prev) => prev.filter((p) => String(p.id) !== String(deleteTarget.id)));
      setDeleteTarget(null);
      setSuccess('Tarif o‘chirildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'O‘chirib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reklama tariflari va narxlar"
        subtitle={`${plans.length} ta tarif`}
        action={
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[44px] px-3.5 rounded-xl bg-blue-600 text-white text-xs font-medium inline-flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Tarif
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {loading ? (
        <SkeletonCards count={3} />
      ) : plans.length === 0 ? (
        <EmptyCard
          title="Tariflar hali qo‘shilmagan"
          description="Birinchi reklama tarifini yarating va kanallarga bog‘lang."
        />
      ) : (
        <div className="space-y-2.5">
          {plans.map((p) => {
            const st = String(p.status ?? 'active');
            return (
              <div
                key={String(p.id)}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {String(p.name)}
                    </h3>
                    <p className="text-lg font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                      {formatMoney(Number(p.price ?? 0), String(p.currency ?? 'UZS'))}
                    </p>
                  </div>
                  <StatusText
                    label={st === 'active' ? 'Faol' : st === 'paused' ? 'To‘xtatilgan' : 'Arxiv'}
                    tone={st === 'active' ? 'green' : st === 'paused' ? 'amber' : 'muted'}
                  />
                </div>
                <p className="text-xs text-slate-500 tabular-nums">
                  {Number(p.durationDays ?? 7)} kun · {Number(p.postCount ?? 1)} ta post ·{' '}
                  {p.visibleToCustomers === false ? 'Yashirin' : 'Mijozga ko‘rinadi'}
                </p>
                {Boolean(p.description) && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">{String(p.description)}</p>
                )}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    className="min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    Tahrirlash
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(p)}
                    className="min-h-[42px] rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs font-medium text-rose-600 dark:text-rose-400"
                  >
                    O‘chirish
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BottomSheet
        open={sheetOpen}
        title={editing ? 'Tarifni tahrirlash' : 'Yangi tarif yaratish'}
        onClose={() => setSheetOpen(false)}
        footer={
          <button
            type="button"
            disabled={busy || name.trim().length < 2}
            onClick={savePlan}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50"
          >
            {busy ? 'Saqlanmoqda…' : 'Saqlash'}
          </button>
        }
      >
        <div className="space-y-3">
          <TextField label="Tarif nomi" value={name} onChange={setName} required />
          <TextAreaField label="Tavsif" value={description} onChange={setDescription} rows={2} />
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <TextField label="Narx" value={price} onChange={setPrice} type="number" inputMode="numeric" required />
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Valyuta</span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value === 'USD' ? 'USD' : 'UZS')}
                className="w-full min-h-[44px] px-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              >
                <option value="UZS">UZS</option>
                <option value="USD">USD</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <TextField label="Davomiylik (kun)" value={durationDays} onChange={setDurationDays} type="number" inputMode="numeric" />
            <TextField label="Postlar soni" value={postCount} onChange={setPostCount} type="number" inputMode="numeric" />
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'active' | 'paused' | 'archived')}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="active">Faol</option>
              <option value="paused">To‘xtatilgan</option>
              <option value="archived">Arxivlangan</option>
            </select>
          </label>
          {channels.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Kanallar</span>
              <div className="space-y-1.5">
                {channels.map((c) => {
                  const cid = String(c.id);
                  const selected = channelIds.includes(cid);
                  return (
                    <button
                      key={cid}
                      type="button"
                      onClick={() => toggleChannel(cid)}
                      className={`w-full min-h-[42px] px-3 rounded-xl border text-left text-xs font-medium ${
                        selected
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-400 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {String(c.title)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <TextAreaField
            label="Imkoniyatlar (har bir qatorda bittadan)"
            value={featuresText}
            onChange={setFeaturesText}
            rows={3}
          />
          <ToggleRow
            label="Mijozlarga ko‘rinsin"
            description="O‘chirilganda tarif faqat adminlar uchun ko‘rinadi"
            checked={visible}
            onChange={setVisible}
          />
        </div>
      </BottomSheet>

      <ConfirmSheet
        open={Boolean(deleteTarget)}
        title="Tarifni o‘chirish"
        message={`"${String(deleteTarget?.name ?? '')}" tarifini o‘chirmoqchimisiz?`}
        confirmLabel="O‘chirish"
        danger
        busy={busy}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
