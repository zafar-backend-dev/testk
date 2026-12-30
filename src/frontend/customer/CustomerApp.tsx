import { useCallback, useEffect, useState } from 'react';
import {
  Home,
  Megaphone,
  Moon,
  PlusSquare,
  Sun,
  User,
  Wallet,
} from 'lucide-react';
import type { CustomerWorkspaceData } from '../../shared/types/platform';
import { apiRequest } from '../../shared/lib/api-client';
import { listPublicCatalog } from '../../shared/lib/firestore-db';
import { useTheme } from '../../shared/lib/theme';
import {
  applyTelegramSafeAreaVars,
  getTelegramWebApp,
  triggerHaptic,
} from '../../shared/lib/telegram-webapp';
import { ErrorBanner, LoadingRows } from '../../shared/components/StateViews';
import { CustomerHome } from './components/CustomerHome';
import { CustomerAds } from './components/CustomerAds';
import { CustomerCreateAd } from './components/CustomerCreateAd';
import { CustomerWallet } from './components/CustomerWallet';
import { CustomerProfile } from './components/CustomerProfile';

type CustomerTab = 'home' | 'ads' | 'create' | 'wallet' | 'profile';

const NAV_ITEMS: Array<{
  id: CustomerTab;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Asosiy', icon: Home },
  { id: 'ads', label: 'E’lonlar', icon: Megaphone },
  { id: 'create', label: 'Yaratish', icon: PlusSquare },
  { id: 'wallet', label: 'Hamyon', icon: Wallet },
  { id: 'profile', label: 'Profil', icon: User },
];

const VALID_TABS = new Set<CustomerTab>(['home', 'ads', 'create', 'wallet', 'profile']);

function detectInitialCustomerTab(): CustomerTab {
  if (typeof window === 'undefined') return 'home';
  try {
    const raw = (new URLSearchParams(window.location.search).get('tab') ?? '').trim().toLowerCase();
    if (VALID_TABS.has(raw as CustomerTab)) {
      return raw as CustomerTab;
    }
  } catch {
    // Ignore malformed query string
  }
  return 'home';
}

export function CustomerApp({
  isAdmin,
  onSwitchToAdmin,
  onSwitchToLauncher,
  onSignOut,
  onUnauthorized,
}: {
  isAdmin: boolean;
  onSwitchToAdmin: () => void;
  onSwitchToLauncher: () => void;
  onSignOut: () => void;
  onUnauthorized: () => void;
}) {
  const { theme, toggleTheme } = useTheme();
  const [tab, setTab] = useState<CustomerTab>(detectInitialCustomerTab);
  const [workspace, setWorkspace] = useState<CustomerWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, pubChannels, pubCategories, pubPlans] = await Promise.all([
        apiRequest<CustomerWorkspaceData>('/api/customer/workspace', {
          onUnauthorized,
        }),
        listPublicCatalog('channels', 50).catch(() => []),
        listPublicCatalog('advertisement_categories', 50).catch(() => []),
        listPublicCatalog('pricing_plans', 50).catch(() => []),
      ]);
      setWorkspace({
        ...data,
        channels: pubChannels.length > 0 ? pubChannels : data.channels,
        categories:
          pubCategories.length > 0
            ? pubCategories.map((c) => ({
                id: String(c.id ?? ''),
                name: String(c.name ?? ''),
                slug: String(c.slug ?? ''),
              }))
            : data.categories,
        pricingPlans:
          pubPlans.length > 0
            ? pubPlans.map((p) => ({
                id: String(p.id ?? ''),
                name: String(p.name ?? ''),
                description: String(p.description ?? ''),
                durationHours: Number(p.durationHours ?? 24),
                priceAmount: Number(p.priceAmount ?? 0),
                currency: String(p.currency ?? 'UZS'),
              }))
            : data.pricingPlans,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ma'lumotlarni yuklashda xatolik yuz berdi.",
      );
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleTabChange = useCallback((next: CustomerTab) => {
    triggerHaptic('light');
    setTab(next);
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        if (next === 'home') {
          url.searchParams.delete('tab');
        } else {
          url.searchParams.set('tab', next);
        }
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {
        // Ignore URL update failures
      }
    }
  }, []);

  useEffect(() => {
    const tg = getTelegramWebApp();
    if (!tg) return;
    applyTelegramSafeAreaVars(tg);
    const onResize = () => applyTelegramSafeAreaVars(tg);
    tg.onEvent?.('viewportChanged', onResize);
    tg.onEvent?.('safeAreaChanged', onResize);
    tg.onEvent?.('contentSafeAreaChanged', onResize);
    tg.onEvent?.('themeChanged', onResize);
    return () => {
      tg.offEvent?.('viewportChanged', onResize);
      tg.offEvent?.('safeAreaChanged', onResize);
      tg.offEvent?.('contentSafeAreaChanged', onResize);
      tg.offEvent?.('themeChanged', onResize);
    };
  }, []);

  useEffect(() => {
    const tg = getTelegramWebApp();
    const bb = tg?.BackButton;
    if (!bb) return;
    const onBack = () => {
      if (tab !== 'home') {
        handleTabChange('home');
      }
    };
    if (tab !== 'home') {
      bb.show();
      bb.onClick(onBack);
    } else {
      bb.hide();
    }
    return () => {
      bb.offClick(onBack);
    };
  }, [tab, handleTabChange]);

  return (
    <div
      className="min-h-[100dvh] bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col"
      style={{ paddingTop: 'var(--tg-safe-top, 0px)' }}
    >
      {/* Compact sticky top header (<= 56px, respects 15% mobile sticky cap with bottom nav) */}
      <header className="sticky top-0 z-30 h-14 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={onSwitchToLauncher}
            className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            AD Platform
          </button>

          {/* Desktop nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabChange(item.id)}
                className={`whitespace-nowrap shrink-0 transition-colors ${
                  tab === item.id
                    ? 'text-blue-600 dark:text-blue-400 font-semibold'
                    : 'hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Mavzuni almashtirish"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main viewport */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-10">
        {loading && !workspace ? (
          <LoadingRows count={5} />
        ) : error && !workspace ? (
          <ErrorBanner message={error} onRetry={loadWorkspace} />
        ) : workspace ? (
          <>
            {error && (
              <div className="mb-4">
                <ErrorBanner message={error} onRetry={loadWorkspace} />
              </div>
            )}
            {tab === 'home' && <CustomerHome data={workspace} onNavigate={handleTabChange} />}
            {tab === 'ads' && (
              <CustomerAds data={workspace} onCreateClick={() => handleTabChange('create')} />
            )}
            {tab === 'create' && (
              <CustomerCreateAd
                driveInitialized={Boolean(workspace.driveInitialized)}
                onCreated={async () => {
                  await loadWorkspace();
                  setTab('ads');
                }}
                onUnauthorized={onUnauthorized}
              />
            )}
            {tab === 'wallet' && <CustomerWallet data={workspace} />}
            {tab === 'profile' && (
              <CustomerProfile
                data={workspace}
                isAdmin={isAdmin}
                onOpenAdmin={onSwitchToAdmin}
                onSignOut={onSignOut}
                onUpdated={loadWorkspace}
                onUnauthorized={onUnauthorized}
              />
            )}
          </>
        ) : null}
      </main>

      {/* Mobile thumb-zone bottom navigation (56px height) */}
      <nav
        aria-label="Asosiy navigatsiya"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabChange(item.id)}
                className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium mt-0.5 leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
