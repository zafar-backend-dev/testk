import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Archive,
  Bot,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquareText,
  Moon,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sun,
  UploadCloud,
  UserCheck,
  X,
} from 'lucide-react';
import { useTheme } from '../../shared/lib/theme';
import { apiRequest, setSuperAdminSessionToken } from '../../shared/lib/api-client';
import { ErrorBanner, SuccessBanner } from '../../shared/components/StateViews';
import { AdminOverview } from '../admin/components/AdminOverview';
import { AdminDatabaseExplorer } from '../admin/components/AdminDatabaseExplorer';
import { AdminBackups } from '../admin/components/AdminBackups';
import { AdminMediaUploads } from '../admin/components/AdminMediaUploads';
import { AdminBotsConfig } from '../admin/components/AdminBotsConfig';
import { AdminSettings } from '../admin/components/AdminSettings';
import { AdminSecurityAudit } from '../admin/components/AdminSecurityAudit';
import { SuperAdminChatIds } from './components/SuperAdminChatIds';
import { SuperAdminEnvCrud } from './components/SuperAdminEnvCrud';
import { SuperAdminBotMessages } from './components/SuperAdminBotMessages';

type SuperAdminSection =
  | 'overview'
  | 'chat-ids'
  | 'env-crud'
  | 'bot-messages'
  | 'database'
  | 'backups'
  | 'media'
  | 'bots'
  | 'settings'
  | 'security';

interface DeliveryStatus {
  telegramBotReady: boolean;
  superAdminChatIdConfigured?: boolean;
  adminTelegramIdsCount: number;
  deliveryMode: 'telegram' | 'preview_fallback';
}

interface RequestKeyResponse {
  ok: boolean;
  deliveredVia: 'telegram' | 'inline_setup';
  expiresInSeconds: number;
  previewKey?: string;
  sentToCount?: number;
}

interface VerifyKeyResponse {
  ok: boolean;
  sessionToken: string;
  expiresAt: string;
}

const NAV_ITEMS: Array<{
  id: SuperAdminSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Umumiy ko‘rinish', icon: LayoutDashboard },
  { id: 'chat-ids', label: 'Admin Chat ID lar', icon: UserCheck },
  { id: 'env-crud', label: 'Env o‘zgaruvchilar', icon: SlidersHorizontal },
  { id: 'bot-messages', label: 'Bot xabarlari', icon: MessageSquareText },
  { id: 'database', label: 'Firestore baza', icon: Database },
  { id: 'backups', label: 'JSON zaxira', icon: Archive },
  { id: 'media', label: 'Media (file_id)', icon: UploadCloud },
  { id: 'bots', label: 'Telegram botlar', icon: Bot },
  { id: 'settings', label: 'Sozlamalar', icon: Settings },
  { id: 'security', label: 'Xavfsizlik va Audit', icon: ShieldCheck },
];

export function SuperAdminApp({
  user,
  isAdmin,
  roleCode,
  onSwitchToClientAdmin,
  onSwitchToCustomer,
  onSignOut,
  onUnauthorized,
}: {
  user: User;
  isAdmin: boolean;
  roleCode: string | null;
  onSwitchToClientAdmin: () => void;
  onSwitchToCustomer: () => void;
  onSignOut: () => void;
  onUnauthorized: () => void;
}) {
  const { theme, toggleTheme } = useTheme();
  const [section, setSection] = useState<SuperAdminSection>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);

  // One-time key gate state (always starts locked on mount so every entry requires a fresh key)
  const [unlocked, setUnlocked] = useState(false);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<DeliveryStatus | null>(null);
  const [requestingKey, setRequestingKey] = useState(false);
  const [verifyingKey, setVerifyingKey] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [showApiInfo, setShowApiInfo] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateNotice, setGateNotice] = useState<string | null>(null);

  const lockSession = useCallback(async (callServer = true) => {
    if (callServer) {
      try {
        await apiRequest('/api/super-admin/auth/logout', { method: 'POST' });
      } catch {
        // Ignore if session already expired
      }
    }
    setSuperAdminSessionToken(null);
    setUnlocked(false);
    setSessionExpiresAt(null);
    setKeyInput('');
    setPreviewKey(null);
  }, []);

  // Ensure token is always cleared on mount/unmount so re-entering /super-admin requires a fresh key
  useEffect(() => {
    setSuperAdminSessionToken(null);
    let active = true;
    void (async () => {
      try {
        const status = await apiRequest<{
          authenticated: boolean;
          expiresAt: string | null;
          delivery: DeliveryStatus;
        }>('/api/super-admin/auth/status');
        if (!active) return;
        setDelivery(status.delivery);
      } catch {
        // Gate stays locked; errors shown when requesting a key
      }
    })();
    return () => {
      active = false;
      setSuperAdminSessionToken(null);
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleRequestKey = async () => {
    setRequestingKey(true);
    setGateError(null);
    setGateNotice(null);
    setPreviewKey(null);
    try {
      const res = await apiRequest<RequestKeyResponse>('/api/super-admin/auth/request-key', {
        method: 'POST',
        onUnauthorized,
      });
      setCooldown(30);
      if (res.deliveredVia === 'telegram') {
        setGateNotice(
          'Bir martalik kalit Super Admin botiga (3-bot) yuborildi. Amal qilish muddati: 5 daqiqa.',
        );
      } else if (res.previewKey) {
        setPreviewKey(res.previewKey);
        setGateNotice(
          'Hali Super Admin Bot tokeni yoki Chat ID kiritilmagan. Kalit birinchi kirishda ekranda 1 marta ko‘rsatildi — kirgach Sozlamalarda 3-botni ulang.',
        );
      }
    } catch (err) {
      setGateError(
        err instanceof Error ? err.message : 'Bir martalik kalit so‘rashda xatolik yuz berdi.',
      );
    } finally {
      setRequestingKey(false);
    }
  };

  const handleVerifyKey = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = keyInput.trim().toUpperCase();
    if (cleaned.length < 8) {
      setGateError('Iltimos, bir martalik kalitni to‘liq kiriting.');
      return;
    }
    setVerifyingKey(true);
    setGateError(null);
    try {
      const res = await apiRequest<VerifyKeyResponse>('/api/super-admin/auth/verify-key', {
        method: 'POST',
        body: JSON.stringify({ key: cleaned }),
        onUnauthorized,
      });
      setSuperAdminSessionToken(res.sessionToken);
      setSessionExpiresAt(res.expiresAt);
      setPreviewKey(null);
      setKeyInput('');
      setGateNotice(null);
      setUnlocked(true);
      // Immediately pull persisted runtime settings & bot templates from Firestore
      void Promise.allSettled([
        apiRequest('/api/admin/runtime-settings', { onUnauthorized }),
        apiRequest('/api/admin/bot-templates', { onUnauthorized }),
      ]);
    } catch (err) {
      setGateError(
        err instanceof Error ? err.message : 'Kalitni tekshirishda xatolik yuz berdi.',
      );
    } finally {
      setVerifyingKey(false);
    }
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard blocked
    }
  };

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 space-y-4">
          <h1 className="text-xl font-semibold">Super Admin ruxsati berilmagan</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Ushbu Google akkaunt (<span className="font-mono text-xs">{user.email}</span>) Super Admin
            ro‘yxatida topilmadi.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onSwitchToCustomer}
              className="flex-1 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
            >
              Mijozlar kabineti
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium"
            >
              Chiqish
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Step 2: Mandatory One-Time Key Verification Gate
  if (!unlocked) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="h-16 px-6 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span className="font-display text-base font-bold tracking-tight">
              Super Admin
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSwitchToClientAdmin}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Admin Panel
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Mavzuni almashtirish"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Chiqish"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Bir martalik kalit bilan kirish
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Super Admin paneliga (<span className="font-mono text-xs">{user.email}</span>) har
                safar kirishda yangi bir martalik kalit talab qilinadi. Kalit ishlatilishi bilan
                o‘chiriladi va sessiya brauzer xotirasida saqlanmaydi.
              </p>
            </div>

            {gateError && <ErrorBanner message={gateError} />}
            {gateNotice && (
              <SuccessBanner message={gateNotice} onDismiss={() => setGateNotice(null)} />
            )}

            <div className="space-y-3">
              <button
                type="button"
                onClick={handleRequestKey}
                disabled={requestingKey || cooldown > 0}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {requestingKey
                  ? 'Kalit yaratilmoqda…'
                  : cooldown > 0
                    ? `Qayta so‘rash (${cooldown} s)`
                    : 'Bir martalik kalit so‘rash'}
              </button>

              {delivery && (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                  {delivery.deliveryMode === 'telegram'
                    ? 'Yetkazish: Super Admin Bot (3-bot) ulangan — kalit to‘g‘ridan-to‘g‘ri Telegramga yuboriladi.'
                    : 'Hozircha Super Admin Bot (3-bot) sozlanmagan — kalit birinchi kirishda ekranda 1 marta ko‘rsatiladi.'}
                </p>
              )}
            </div>

            {previewKey && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                    Bir martalik kalit (faqat 1 marta ko‘rsatiladi):
                  </p>
                  <p className="mt-1 font-mono text-base font-bold tracking-wider text-slate-900 dark:text-slate-100 select-all">
                    {previewKey}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(previewKey)}
                  title="Nusxalash"
                  className="shrink-0 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            )}

            <form onSubmit={handleVerifyKey} className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-1.5">
                <label
                  htmlFor="sa-otp-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Bir martalik kalit
                </label>
                <input
                  id="sa-otp-input"
                  type="text"
                  autoComplete="one-time-code"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value.toUpperCase())}
                  placeholder="SA-XXXX-XXXX-XXXX"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono tracking-wider text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />
              </div>

              <button
                type="submit"
                disabled={verifyingKey || keyInput.trim().length < 8}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4" />
                {verifyingKey ? 'Tekshirilmoqda…' : 'Kirishni tasdiqlash'}
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowApiInfo((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <span>Maxsus API ma’lumotlari</span>
                {showApiInfo ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showApiInfo && (
                <div className="mt-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5 text-[11px] font-mono text-slate-600 dark:text-slate-400 space-y-1.5 break-all">
                  <p>
                    <span className="text-slate-900 dark:text-slate-200">POST</span>{' '}
                    /api/super-admin/auth/request-key
                  </p>
                  <p>
                    <span className="text-slate-900 dark:text-slate-200">POST</span>{' '}
                    /api/super-admin/auth/verify-key
                  </p>
                  <p>
                    <span className="text-slate-900 dark:text-slate-200">Header:</span>{' '}
                    Authorization: Bearer &lt;idToken&gt;, X-Super-Admin-Key: &lt;sessionToken&gt;
                  </p>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  const activeItem = NAV_ITEMS.find((i) => i.id === section) ?? NAV_ITEMS[0];

  const selectSection = (id: SuperAdminSection) => {
    setSection(id);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex">
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800">
          <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            Super Admin
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectSection(item.id)}
                className={`w-full h-10 px-3 rounded-lg flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
          <button
            type="button"
            onClick={onSwitchToClientAdmin}
            className="w-full h-10 px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Shield className="w-4 h-4 shrink-0" />
            Admin Panel (Mijoz)
          </button>
          <button
            type="button"
            onClick={onSwitchToCustomer}
            className="w-full h-10 px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            Customer WebApp
          </button>
          <button
            type="button"
            onClick={() => void lockSession(true)}
            className="w-full h-10 px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors"
          >
            <Lock className="w-4 h-4 shrink-0" />
            Sessiyani qulflash
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full h-10 px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50/70 dark:hover:bg-red-950/30 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            Chiqish
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Super Admin
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Yopish"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectSection(item.id)}
                    className={`w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onSwitchToClientAdmin();
                }}
                className="w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-slate-600 dark:text-slate-400"
              >
                <Shield className="w-4 h-4" />
                Admin Panel (Mijoz)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void lockSession(true);
                }}
                className="w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-amber-700 dark:text-amber-400"
              >
                <Lock className="w-4 h-4" />
                Sessiyani qulflash
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-red-600 dark:text-red-400"
              >
                <LogOut className="w-4 h-4" />
                Chiqish
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Menyu"
              className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400 truncate">
              <span>Super Admin</span>
              <span className="mx-2 text-slate-300 dark:text-slate-700">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {activeItem.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 truncate max-w-[230px]">
              {user.email} {roleCode ? `· ${roleCode}` : ''}
              {sessionExpiresAt
                ? ` · ${new Date(sessionExpiresAt).toLocaleTimeString('uz-UZ', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })} gacha`
                : ''}
            </span>
            <button
              type="button"
              onClick={() => void lockSession(true)}
              title="Sessiyani qulflash"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 dark:border-amber-900/60 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
            >
              <Lock className="w-3.5 h-3.5" />
              Qulflash
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Mavzuni almashtirish"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {section === 'overview' && (
            <AdminOverview
              user={user}
              onNavigate={(s) => setSection(s as SuperAdminSection)}
            />
          )}
          {section === 'chat-ids' && <SuperAdminChatIds onUnauthorized={onUnauthorized} />}
          {section === 'env-crud' && <SuperAdminEnvCrud onUnauthorized={onUnauthorized} />}
          {section === 'bot-messages' && <SuperAdminBotMessages onUnauthorized={onUnauthorized} />}
          {section === 'database' && <AdminDatabaseExplorer />}
          {section === 'backups' && <AdminBackups />}
          {section === 'media' && <AdminMediaUploads onUnauthorized={onUnauthorized} />}
          {section === 'bots' && (
            <AdminBotsConfig
              onOpenSettings={() => setSection('settings')}
              onUnauthorized={onUnauthorized}
            />
          )}
          {section === 'settings' && <AdminSettings onUnauthorized={onUnauthorized} />}
          {section === 'security' && <AdminSecurityAudit />}
        </main>
      </div>
    </div>
  );
}
