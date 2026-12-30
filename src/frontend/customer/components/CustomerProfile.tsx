import { useState, type FormEvent } from 'react';
import { LogOut, Moon, Save, Shield, Sun } from 'lucide-react';
import type { CustomerWorkspaceData } from '../../../shared/types/platform';
import { apiRequest } from '../../../shared/lib/api-client';
import { saveActiveChatId } from '../../../shared/lib/telegram-webapp';
import { useTheme } from '../../../shared/lib/theme';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';

export function CustomerProfile({
  data,
  isAdmin,
  onOpenAdmin,
  onSignOut,
  onUpdated,
  onUnauthorized,
}: {
  data: CustomerWorkspaceData;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  onSignOut: () => void;
  onUpdated?: () => Promise<void>;
  onUnauthorized?: () => void;
}) {
  const { theme, toggleTheme } = useTheme();
  const [chatIdInput, setChatIdInput] = useState(
    data.identity.chatId ? String(data.identity.chatId) : '',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSaveChatId = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const cleaned = chatIdInput.trim();
    if (!/^\d{5,20}$/.test(cleaned)) {
      setError('Telegram Chat ID kamida 5 ta raqamdan iborat bo‘lishi kerak.');
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/api/customer/link-chat-id', {
        method: 'POST',
        body: JSON.stringify({ chatId: cleaned }),
        onUnauthorized,
      });
      const numId = Number(cleaned);
      saveActiveChatId(numId);
      if (typeof window !== 'undefined' && window.location.pathname.toLowerCase().startsWith('/customer')) {
        window.history.replaceState({}, '', `/customer/${numId}`);
      }
      setSuccess(`Telegram Chat ID (${cleaned}) saqlandi.`);
      if (onUpdated) await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chat ID saqlashda xatolik.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Foydalanuvchi profili</p>
          <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
            {data.identity.firstName}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {data.identity.googleEmail ?? (data.identity.username ? `@${data.identity.username}` : 'Telegram foydalanuvchisi')}
          </p>
        </div>

        <dl className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Foydalanuvchi ID</dt>
            <dd className="mt-1 font-mono text-xs text-slate-900 dark:text-slate-100 break-all">
              {data.identity.userId}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Telegram Chat ID</dt>
            <dd className="mt-1 font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums">
              {data.identity.chatId ? String(data.identity.chatId) : 'Bog‘lanmagan'}
              {data.identity.chatId && data.identity.chatIdVerified ? ' · tasdiqlangan' : ''}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Baza versiyasi</dt>
            <dd className="mt-1 font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums">
              {data.revision ? `rev ${data.revision}` : 'Ulanmagan'}
            </dd>
          </div>
        </dl>
      </div>

      {/* Link or switch Chat ID directly */}
      {!data.identity.chatIdVerified && (
        <form
          onSubmit={handleSaveChatId}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
        >
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Telegram Chat ID bog‘lash
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Bot orqali ochilganda Chat ID avtomatik aniqlanadi. Brauzerdan kirgan bo‘lsangiz, o‘z ID raqamingizni shu yerda saqlashingiz mumkin.
            </p>
          </div>
          {error && <ErrorBanner message={error} />}
          {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}
          <div className="flex items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={chatIdInput}
              onChange={(e) => setChatIdInput(e.target.value)}
              placeholder="Masalan: 123456789"
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saqlanmoqda…' : 'Saqlash'}
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        <button
          type="button"
          onClick={toggleTheme}
          className="w-full min-h-[56px] px-5 flex items-center justify-between text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
        >
          <span className="flex items-center gap-3">
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            Mavzu rejimi
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {theme === 'dark' ? 'Qorong‘i' : 'Yorug‘'}
          </span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="w-full min-h-[56px] px-5 flex items-center justify-between text-sm font-medium text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
          >
            <span className="flex items-center gap-3">
              <Shield className="w-4 h-4" />
              Admin boshqaruv paneliga o‘tish
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[56px] px-5 flex items-center justify-between text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50/60 dark:hover:bg-red-950/30 transition-colors"
        >
          <span className="flex items-center gap-3">
            <LogOut className="w-4 h-4" />
            Hisobdan chiqish
          </span>
        </button>
      </div>
    </div>
  );
}
