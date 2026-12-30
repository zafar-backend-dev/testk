import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { ROLE_LABELS, type StaffRole } from '../../../shared/types/client-admin';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  BottomSheet,
  EmptyCard,
  PageHeader,
  SkeletonCards,
  StatusText,
  TextField,
} from '../components/mobile/MobileUI';

export function StaffPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [chatId, setChatId] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<StaffRole>('moderator');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<{ items: Array<Record<string, unknown>> }>('/staff', ctx);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xodimlarni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openEdit = (s: Record<string, unknown>) => {
    setChatId(String(s.chatId ?? ''));
    setName(String(s.name ?? ''));
    setUsername(String(s.username ?? ''));
    setRole((s.role === 'finance_admin' || s.role === 'client_admin' ? s.role : 'moderator') as StaffRole);
    setStatus(s.status === 'inactive' ? 'inactive' : 'active');
    setSheetOpen(true);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await clientAdminRequest('/staff', ctx, {
        method: 'POST',
        body: JSON.stringify({
          chatId: Number(chatId),
          name: name.trim(),
          username: username.trim() || undefined,
          role,
          status,
        }),
      });
      setSheetOpen(false);
      setChatId('');
      setName('');
      setUsername('');
      setSuccess('Administrator saqlandi.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlab bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Administratorlar"
        subtitle="Ruxsatlar backendda tekshiriladi"
        action={
          <button
            type="button"
            onClick={() => {
              setChatId('');
              setName('');
              setUsername('');
              setRole('moderator');
              setStatus('active');
              setSheetOpen(true);
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-blue-600 text-white text-xs font-medium inline-flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Xodim
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {loading ? (
        <SkeletonCards count={3} />
      ) : items.length === 0 ? (
        <EmptyCard
          title="Qo‘shimcha xodimlar yo‘q"
          description="Moderator yoki Finance Admin rolidagi xodimlarni qo‘shishingiz mumkin."
        />
      ) : (
        <div className="space-y-2.5">
          {items.map((s) => (
            <button
              key={String(s.id)}
              type="button"
              onClick={() => openEdit(s)}
              className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {String(s.name)}
                  </p>
                  <p className="text-xs font-mono text-slate-500">
                    {String(s.chatId)} {s.username ? `· @${String(s.username).replace(/^@/, '')}` : ''}
                  </p>
                </div>
                <StatusText
                  label={s.status === 'inactive' ? 'Nofaol' : 'Faol'}
                  tone={s.status === 'inactive' ? 'red' : 'green'}
                />
              </div>
              <p className="text-xs text-blue-600 dark:text-blue-400 font-medium">
                {ROLE_LABELS[String(s.role)] ?? String(s.role)}
              </p>
            </button>
          ))}
        </div>
      )}

      <BottomSheet
        open={sheetOpen}
        title="Xodim qo‘shish / tahrirlash"
        onClose={() => setSheetOpen(false)}
        footer={
          <button
            type="button"
            disabled={busy || !Number(chatId) || name.trim().length < 2}
            onClick={save}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50"
          >
            Saqlash
          </button>
        }
      >
        <div className="space-y-3">
          <TextField label="Telegram Chat ID" value={chatId} onChange={setChatId} inputMode="numeric" required />
          <TextField label="Ism va familiya" value={name} onChange={setName} required />
          <TextField label="Username (ixtiyoriy)" value={username} onChange={setUsername} />
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Rol</span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as StaffRole)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="client_admin">Client Admin</option>
              <option value="moderator">Moderator</option>
              <option value="finance_admin">Finance Admin</option>
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Holat</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value === 'inactive' ? 'inactive' : 'active')}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="active">Faol</option>
              <option value="inactive">Nofaol</option>
            </select>
          </label>
        </div>
      </BottomSheet>
    </div>
  );
}
