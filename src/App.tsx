import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Database,
  KeyRound,
  LogOut,
  Moon,
  Shield,
  Smartphone,
  Sun,
} from 'lucide-react';
import {
  initFirebaseAuth,
  signInWithGoogle,
  signOutFirebase,
} from './shared/lib/firebase-auth';
import { checkIsAdmin } from './shared/lib/firestore-db';
import { apiRequest, setSuperAdminSessionToken } from './shared/lib/api-client';
import {
  clearSavedChatId,
  clearTelegramInitDataCache,
  extractAdminChatIdFromPath,
  extractChatIdFromPath,
  getTelegramChatId,
  getTelegramInitData,
  initTelegramMiniApp,
  isInsideTelegram,
  saveActiveChatId,
} from './shared/lib/telegram-webapp';
import { useTheme } from './shared/lib/theme';
import { GoogleSignInButton } from './shared/components/GoogleSignInButton';
import { ErrorBanner } from './shared/components/StateViews';
import { CustomerApp } from './frontend/customer/CustomerApp';
import { AdminApp, type VerifiedChatIdAdminAccess } from './frontend/admin/AdminApp';
import { SuperAdminApp } from './frontend/super-admin/SuperAdminApp';

type PortalMode = 'launcher' | 'customer' | 'admin' | 'super-admin';

function detectInitialMode(): PortalMode {
  if (typeof window === 'undefined') return 'launcher';
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/super-admin')) return 'super-admin';
  if (path.startsWith('/admin')) return 'admin';
  if (path.startsWith('/customer')) return 'customer';
  return 'launcher';
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [roleCode, setRoleCode] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [customerChatId, setCustomerChatId] = useState<number | null>(() =>
    detectInitialMode() === 'customer' && isInsideTelegram() ? getTelegramChatId() : null,
  );
  const [telegramVerified, setTelegramVerified] = useState(false);
  const [adminChatIdAccess, setAdminChatIdAccess] = useState<VerifiedChatIdAdminAccess | null>(null);
  const [adminAccessDenied, setAdminAccessDenied] = useState<{
    chatId: number;
    message: string;
  } | null>(null);
  const [mode, setMode] = useState<PortalMode>(detectInitialMode);

  const navigateMode = useCallback((next: PortalMode, explicitChatId?: number | null) => {
    if (next !== 'super-admin') {
      setSuperAdminSessionToken(null);
    }
    if (next !== 'admin') {
      setAdminChatIdAccess(null);
      setAdminAccessDenied(null);
    }
    setMode(next);
    if (typeof window !== 'undefined') {
      const targetPath =
        next === 'super-admin'
          ? '/super-admin'
          : next === 'admin'
            ? '/admin'
            : next === 'customer'
              ? explicitChatId
                ? `/customer/${explicitChatId}`
                : '/customer'
              : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
  }, []);

  const handleUnauthorized = useCallback(() => {
    if (detectInitialMode() !== 'customer') {
      setAuthNotice('Sessiya muddati tugadi. Google bilan qaytadan kiring.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    initTelegramMiniApp();

    const waitForTelegramInitData = async (): Promise<string> => {
      const immediate = getTelegramInitData();
      if (immediate) return immediate;
      await new Promise((resolve) => window.setTimeout(resolve, 200));
      if (!active) return '';
      initTelegramMiniApp();
      return getTelegramInitData();
    };

    const initialMode = detectInitialMode();
    const initialAdminChatId = initialMode === 'admin' ? extractAdminChatIdFromPath() : null;

    // 0. /admin/{chatId} verifies allowlist AND HMAC initData + user.id match when opened in Telegram
    if (initialMode === 'admin' && initialAdminChatId) {
      void (async () => {
        try {
          const initData = await waitForTelegramInitData();
          if (!active) return;
          const res = await apiRequest<{
            allowed: boolean;
            chatId: number;
            role: 'super_admin' | 'admin';
            profile: VerifiedChatIdAdminAccess['profile'];
          }>('/api/admin/access/check-chat-id', {
            method: 'POST',
            body: JSON.stringify({
              chatId: initialAdminChatId,
              ...(initData ? { initData } : {}),
            }),
          });
          if (!active) return;
          if (res.allowed) {
            setAdminChatIdAccess({
              chatId: res.chatId,
              role: res.role,
              profile: res.profile,
            });
            setAdminAccessDenied(null);
          } else {
            setAdminChatIdAccess(null);
            setAdminAccessDenied({
              chatId: initialAdminChatId,
              message: 'Bu Chat ID uchun admin panelga kirish ruxsati berilmagan.',
            });
          }
        } catch (err) {
          if (!active) return;
          setAdminChatIdAccess(null);
          setAdminAccessDenied({
            chatId: initialAdminChatId,
            message:
              err instanceof Error
                ? err.message
                : 'Bu Chat ID uchun admin panelga kirish ruxsati berilmagan.',
          });
        } finally {
          if (active) setIsCheckingAuth(false);
        }
      })();
    }

    // 1. Customer routes (/customer or /customer/{chatId}) strictly require verified Telegram initData
    if (initialMode === 'customer') {
      void (async () => {
        const pathChatId = extractChatIdFromPath();
        const initData = await waitForTelegramInitData();
        if (!active) return;

        if (!initData) {
          setAuthNotice(
            'Bu sahifa faqat Telegram bot ichidagi «Reklama kabinetini ochish» WebApp tugmasi orqali ochiladi.',
          );
          setCustomerChatId(null);
          setTelegramVerified(false);
          setMode('customer');
          setIsCheckingAuth(false);
          return;
        }

        try {
          const res = await apiRequest<{ verified: boolean; chatId: number }>(
            '/api/auth/telegram/verify',
            {
              method: 'POST',
              body: JSON.stringify({
                initData,
                bot: 'customer',
                ...(pathChatId ? { expectedChatId: pathChatId } : {}),
              }),
            },
          );
          if (res.verified && active) {
            saveActiveChatId(res.chatId);
            setCustomerChatId(res.chatId);
            setTelegramVerified(true);
            setAuthNotice(null);
            setMode('customer');
            setIsCheckingAuth(false);
            return;
          }
        } catch (err) {
          if (!active) return;
          setAuthNotice(
            err instanceof Error
              ? err.message
              : 'Telegram initData tekshiruvidan o‘tmadi. Botdagi WebApp tugmasi orqali qayta oching.',
          );
          setCustomerChatId(null);
          setTelegramVerified(false);
          setMode('customer');
          setIsCheckingAuth(false);
          return;
        }

        if (active) {
          setAuthNotice(
            'Telegram WebApp ma’lumotlari tasdiqlanmadi. Botdagi WebApp tugmasini qayta bosing.',
          );
          setCustomerChatId(null);
          setTelegramVerified(false);
          setMode('customer');
          setIsCheckingAuth(false);
        }
      })();
    }

    // 2. Listen to Firebase Auth state cleanly (no Google Drive scope)
    const unsubscribe = initFirebaseAuth((user) => {
      if (!active) return;
      setFirebaseUser(user);
      if (user) {
        void (async () => {
          try {
            const role = await checkIsAdmin(user);
            if (!active) return;
            setIsAdmin(role.isAdmin);
            setRoleCode(role.roleCode);
          } catch {
            if (!active) return;
            setIsAdmin(false);
            setRoleCode(null);
          } finally {
            if (active && initialMode !== 'customer' && !initialAdminChatId) {
              setIsCheckingAuth(false);
            }
          }
        })();
      } else {
        setIsAdmin(false);
        setRoleCode(null);
        if (initialMode !== 'customer' && !initialAdminChatId) {
          setIsCheckingAuth(false);
        }
      }
    });

    const onPopState = () => {
      const nextMode = detectInitialMode();
      setMode(nextMode);
      if (nextMode === 'customer') {
        const cid = extractChatIdFromPath() ?? getTelegramChatId();
        if (cid) {
          saveActiveChatId(cid);
          setCustomerChatId(cid);
          setTelegramVerified(true);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  const handleSignIn = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthNotice(
        err instanceof Error
          ? 'Kirish bekor qilindi yoki pop-up bloklandi. Qayta urinib ko‘ring.'
          : 'Google bilan kirishda xatolik yuz berdi.',
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await apiRequest('/api/super-admin/auth/logout', { method: 'POST' });
    } catch {
      // Ignore if not unlocked
    }
    setSuperAdminSessionToken(null);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore if server session already cleared
    }
    clearSavedChatId();
    clearTelegramInitDataCache();
    setCustomerChatId(null);
    setTelegramVerified(false);
    setAdminChatIdAccess(null);
    setAdminAccessDenied(null);
    if (firebaseUser) {
      await signOutFirebase();
      setFirebaseUser(null);
      setIsAdmin(false);
      setRoleCode(null);
      navigateMode('launcher');
    } else {
      navigateMode('customer', null);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-blue-600 animate-spin" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {mode === 'customer' ? 'Profil aniqlanmoqda…' : 'Firebase Firestore ulanmoqda…'}
          </p>
        </div>
      </div>
    );
  }

  // Customer WebApp by Telegram Chat ID (no Google login required)
  if (mode === 'customer') {
    if (telegramVerified || customerChatId || firebaseUser) {
      return (
        <CustomerApp
          isAdmin={isAdmin}
          onSwitchToAdmin={() => navigateMode('admin')}
          onSwitchToLauncher={() => navigateMode(firebaseUser ? 'launcher' : 'customer', customerChatId)}
          onSignOut={handleSignOut}
          onUnauthorized={handleUnauthorized}
        />
      );
    }

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md">
          <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
            AD Platform
          </span>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Mavzuni almashtirish"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 sm:p-8 space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                Mijozlar kabineti
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Faqat Telegram bot orqali kiring
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Xavfsizlik uchun mijozlar kabineti faqat Telegram bot ichidagi{' '}
                <strong className="text-slate-900 dark:text-slate-100">«Reklama kabineti»</strong>{' '}
                WebApp tugmasi orqali ochiladi.
              </p>
            </div>
            {authNotice && <ErrorBanner message={authNotice} />}
          </div>
        </main>
      </div>
    );
  }

  // /admin/{chatId} server-verified allowlist gate (blocks unauthorized Chat IDs)
  if (mode === 'admin' && adminAccessDenied) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 p-7 space-y-4">
          <h1 className="text-xl font-semibold text-red-700 dark:text-red-400">
            Kirish rad etildi
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {adminAccessDenied.message}{' '}
            <span className="font-mono text-xs text-slate-800 dark:text-slate-200">
              (Chat ID: {adminAccessDenied.chatId})
            </span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Faqat Super Admin ruxsat bergan Telegram Chat ID lar admin panelga kira oladi.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setAdminAccessDenied(null);
                navigateMode('customer');
              }}
              className="flex-1 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
            >
              Mijozlar kabineti
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminAccessDenied(null);
                navigateMode('launcher');
              }}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium"
            >
              Bosh sahifa
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'admin' && adminChatIdAccess) {
    return (
      <AdminApp
        user={firebaseUser}
        chatIdAccess={adminChatIdAccess}
        isAdmin={isAdmin}
        roleCode={adminChatIdAccess.role}
        onRequestGoogleSignIn={handleSignIn}
        onSwitchToCustomer={() => navigateMode('customer')}
        onSignOut={handleSignOut}
        onUnauthorized={handleUnauthorized}
      />
    );
  }

  // Signed-out connect gate for Admin / Launcher
  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="h-16 px-6 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md">
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            AD Platform
          </span>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Mavzuni almashtirish"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-3xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-between gap-8">
              <div className="space-y-4">
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                  Telegram Reklama Platformasi
                </p>
                <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 leading-tight text-balance">
                  Admin panelga Google bilan kiring
                </h1>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                  Platforma endi tezkor <span className="font-medium text-slate-900 dark:text-slate-200">Firebase Firestore</span> bazasi va{' '}
                  <span className="font-medium text-slate-900 dark:text-slate-200">Telegram file_id</span> media omborida ishlaydi. Google Drive ruxsati talab qilinmaydi.
                </p>
              </div>

              <div className="space-y-4">
                {authNotice && <ErrorBanner message={authNotice} />}
                <div className="flex flex-wrap items-center gap-3">
                  <GoogleSignInButton
                    onClick={handleSignIn}
                    disabled={isLoggingIn}
                    label={isLoggingIn ? 'Ulanmoqda…' : 'Google bilan kirish'}
                  />
                  <button
                    type="button"
                    onClick={() => navigateMode('customer')}
                    className="h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Mijozlar kabineti
                  </button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Faqat hisobingizni tasdiqlash uchun asosiy Google Auth kirishi ishlatiladi.
                </p>
              </div>
            </div>

            <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-950/60 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 p-8 flex flex-col justify-center space-y-6">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Yangi arxitektura
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Tez, barqaror va Drive’siz boshqaruv
                </p>
              </div>
              <dl className="space-y-4 text-xs">
                <div>
                  <dt className="font-medium text-slate-900 dark:text-slate-100">
                    Firebase Firestore
                  </dt>
                  <dd className="mt-0.5 text-slate-500 dark:text-slate-400">
                    18 ta kolleksiya, xavfsizlik qoidalari va 1 klikda JSON zaxira yuklab olish.
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-900 dark:text-slate-100">
                    Telegram file_id media
                  </dt>
                  <dd className="mt-0.5 text-slate-500 dark:text-slate-400">
                    WebApp dan yuklangan rasm/videolar yopiq kanalga tushadi va proksi orqali ko‘rsatiladi.
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-900 dark:text-slate-100">
                    Customer &amp; Admin Botlar
                  </dt>
                  <dd className="mt-0.5 text-slate-500 dark:text-slate-400">
                    Mijozlar Google loginsiz /customer/&#123;chatId&#125; orqali kiradi.
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Independent Super Admin WebApp (Firebase + One-Time Key)
  if (mode === 'super-admin') {
    return (
      <SuperAdminApp
        user={firebaseUser}
        isAdmin={isAdmin}
        roleCode={roleCode}
        onSwitchToClientAdmin={() => navigateMode('admin')}
        onSwitchToCustomer={() => navigateMode('customer')}
        onSignOut={handleSignOut}
        onUnauthorized={handleUnauthorized}
      />
    );
  }

  // Independent Client Admin WebApp
  if (mode === 'admin') {
    return (
      <AdminApp
        user={firebaseUser}
        isAdmin={isAdmin}
        roleCode={roleCode}
        onSwitchToCustomer={() => navigateMode('customer')}
        onSignOut={handleSignOut}
        onUnauthorized={handleUnauthorized}
      />
    );
  }

  // Portal Launcher
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="h-16 px-6 flex items-center justify-between gap-8 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md">
        <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
          AD Platform
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
            {firebaseUser.email}
          </span>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Mavzuni almashtirish"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Chiqish"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-12 sm:py-16 space-y-10">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <Database className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Firebase Firestore ulangan · Telegram file_id media</span>
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Interfeysni tanlang
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            Mijoz va Administrator modullari bir-biridan mustaqil ishlaydi.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <button
            type="button"
            onClick={() => navigateMode('super-admin')}
            className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 p-7 hover:border-amber-400 dark:hover:border-amber-600 transition-colors flex flex-col justify-between gap-8"
          >
            <div className="space-y-4">
              <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                  Super Admin
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Bir martalik kalit bilan himoyalangan texnik panel: Firestore baza, JSON zaxira, bot tokenlari, webhook va audit.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-400">
              Kalit bilan ochish
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigateMode('admin')}
            className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 hover:border-blue-400 dark:hover:border-blue-600 transition-colors flex flex-col justify-between gap-8"
          >
            <div className="space-y-4">
              <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                  Admin Panel (Mijoz)
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Mijozga berish uchun qulay boshqaruv: e’lonlar moderatsiyasi, kanallar, media yuklash va mijozlar ro‘yxati.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 dark:text-blue-400">
              Admin panelni ochish
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigateMode('customer')}
            className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 hover:border-blue-400 dark:hover:border-blue-600 transition-colors flex flex-col justify-between gap-8"
          >
            <div className="space-y-4">
              <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                  Customer WebApp
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Telegram Mini App uchun mobile-first mijoz kabineti: e’lonlar, rasm/video yuklash, hamyon va profil.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              Customer WebApp’ni ochish
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </span>
          </button>
        </div>
      </main>
    </div>
  );
}
