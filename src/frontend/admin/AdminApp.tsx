import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  Bell,
  FileText,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Moon,
  Radio,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Tag,
  UploadCloud,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useTheme } from '../../shared/lib/theme';
import {
  applyTelegramSafeAreaVars,
  getTelegramWebApp,
  triggerHaptic,
} from '../../shared/lib/telegram-webapp';
import {
  CLIENT_ADMIN_NAV_ITEMS,
  ROLE_LABELS,
  type ClientAdminSection,
} from '../../shared/types/client-admin';
import type { TelegramProfileSummary } from '../super-admin/components/SuperAdminChatIds';
import { clientAdminRequest } from './lib/client-admin-api';
import { DashboardPage } from './pages/DashboardPage';
import { AdsPage } from './pages/AdsPage';
import { ModerationPage } from './pages/ModerationPage';
import { CustomersPage } from './pages/CustomersPage';
import { FinancePage } from './pages/FinancePage';
import { PricingPage } from './pages/PricingPage';
import { ChannelsPage } from './pages/ChannelsPage';
import { MediaPage } from './pages/MediaPage';
import { PublishingPage } from './pages/PublishingPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { SupportPage } from './pages/SupportPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { StaffPage } from './pages/StaffPage';
import { ActivityPage } from './pages/ActivityPage';
import { SettingsPage } from './pages/SettingsPage';
import { HelpPage } from './pages/HelpPage';

export interface VerifiedChatIdAdminAccess {
  chatId: number;
  role: 'super_admin' | 'admin';
  profile: TelegramProfileSummary;
}

const SECTION_ICONS: Record<ClientAdminSection, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  ads: Megaphone,
  moderation: ShieldCheck,
  customers: Users,
  finance: Wallet,
  pricing: Tag,
  channels: Radio,
  media: UploadCloud,
  publishing: Send,
  templates: FileText,
  notifications: Bell,
  support: MessageSquare,
  analytics: BarChart3,
  staff: UserCog,
  activity: History,
  settings: Settings,
  help: HelpCircle,
};

const VALID_SECTIONS = new Set<ClientAdminSection>(CLIENT_ADMIN_NAV_ITEMS.map((i) => i.id));

function detectSectionFromPath(): ClientAdminSection {
  if (typeof window === 'undefined') return 'dashboard';
  const parts = window.location.pathname.toLowerCase().split('/').filter(Boolean);
  // /admin/{chatId}/{section} or /admin/{section}
  const maybeLast = parts[parts.length - 1] ?? '';
  if (VALID_SECTIONS.has(maybeLast as ClientAdminSection)) {
    return maybeLast as ClientAdminSection;
  }
  return 'dashboard';
}

function formatTelegramName(p: TelegramProfileSummary): string {
  const full = [p.firstName, p.lastName].filter(Boolean).join(' ').trim();
  return full || p.title || `Admin ${p.chatId}`;
}

export function AdminApp({
  user,
  chatIdAccess,
  isAdmin,
  roleCode,
  onSwitchToCustomer,
  onSignOut,
  onUnauthorized,
}: {
  user: User | null;
  chatIdAccess?: VerifiedChatIdAdminAccess | null;
  isAdmin: boolean;
  roleCode: string | null;
  onRequestGoogleSignIn?: () => void;
  onSwitchToCustomer: () => void;
  onSignOut: () => void;
  onUnauthorized: () => void;
}) {
  const { theme, toggleTheme } = useTheme();
  const [section, setSection] = useState<ClientAdminSection>(detectSectionFromPath);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [permissions, setPermissions] = useState<string[] | null>(null);
  const [staffRole, setStaffRole] = useState<string>(roleCode ?? 'client_admin');
  const [unreadCount, setUnreadCount] = useState(0);

  const clientAdminChatId = chatIdAccess && !user ? chatIdAccess.chatId : undefined;
  const ctx = useMemo(
    () => ({ adminChatId: clientAdminChatId, onUnauthorized }),
    [clientAdminChatId, onUnauthorized],
  );

  // Sync URL with selected section: /admin/{chatId}/{section}
  const navigateTo = useCallback(
    (next: ClientAdminSection) => {
      triggerHaptic('light');
      setSection(next);
      setDrawerOpen(false);
      if (typeof window !== 'undefined') {
        const base = chatIdAccess ? `/admin/${chatIdAccess.chatId}` : '/admin';
        const target = `${base}/${next}`;
        if (window.location.pathname !== target) {
          window.history.pushState({}, '', target);
        }
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    },
    [chatIdAccess],
  );

  // Load real RBAC permissions and unread notifications count
  useEffect(() => {
    if (!isAdmin && !chatIdAccess) return;
    let active = true;
    void (async () => {
      try {
        const [me, dash] = await Promise.all([
          clientAdminRequest<{ role: string; permissions: string[] }>('/me', ctx),
          clientAdminRequest<{ counts?: { unreadNotifications?: number } }>('/dashboard', ctx),
        ]);
        if (!active) return;
        setPermissions(me.permissions);
        setStaffRole(me.role);
        setUnreadCount(Number(dash.counts?.unreadNotifications ?? 0));
      } catch {
        // Fallback: keep UI responsive, backend still enforces every request
      }
    })();
    return () => {
      active = false;
    };
  }, [isAdmin, chatIdAccess, ctx.adminChatId]);

  // Telegram WebApp SDK lifecycle: Safe Area, Viewport Height, Theme Params, BackButton
  useEffect(() => {
    const tg = getTelegramWebApp();
    if (!tg) return;
    applyTelegramSafeAreaVars(tg);
    const onChange = () => applyTelegramSafeAreaVars(tg);
    tg.onEvent?.('viewportChanged', onChange);
    tg.onEvent?.('safeAreaChanged', onChange);
    tg.onEvent?.('contentSafeAreaChanged', onChange);
    tg.onEvent?.('themeChanged', onChange);
    return () => {
      tg.offEvent?.('viewportChanged', onChange);
      tg.offEvent?.('safeAreaChanged', onChange);
      tg.offEvent?.('contentSafeAreaChanged', onChange);
      tg.offEvent?.('themeChanged', onChange);
    };
  }, []);

  useEffect(() => {
    const tg = getTelegramWebApp();
    const bb = tg?.BackButton;
    if (!bb) return;

    const handleBack = () => {
      if (drawerOpen) {
        setDrawerOpen(false);
      } else if (section !== 'dashboard') {
        navigateTo('dashboard');
      }
    };

    if (drawerOpen || section !== 'dashboard') {
      bb.show();
      bb.onClick(handleBack);
    } else {
      bb.hide();
    }
    return () => {
      bb.offClick(handleBack);
    };
  }, [drawerOpen, section, navigateTo]);

  useEffect(() => {
    const onPop = () => setSection(detectSectionFromPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const visibleNavItems = useMemo(() => {
    if (!permissions) return CLIENT_ADMIN_NAV_ITEMS;
    return CLIENT_ADMIN_NAV_ITEMS.filter(
      (item) => !item.permission || permissions.includes(item.permission),
    );
  }, [permissions]);

  const activeItem =
    CLIENT_ADMIN_NAV_ITEMS.find((i) => i.id === section) ?? CLIENT_ADMIN_NAV_ITEMS[0];

  if (!isAdmin && !chatIdAccess) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h1 className="text-lg font-semibold">Admin ruxsati berilmagan</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Kirish ruxsati olish uchun Super Adminga murojaat qiling.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onSwitchToCustomer}
              className="min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-medium"
            >
              Mijozlar kabineti
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              Chiqish
            </button>
          </div>
        </div>
      </div>
    );
  }

  const displayName = chatIdAccess
    ? formatTelegramName(chatIdAccess.profile)
    : user?.email ?? 'Admin';

  const bottomTabs: Array<{ id: ClientAdminSection | 'menu'; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Asosiy', icon: LayoutDashboard },
    { id: 'ads', label: 'E’lonlar', icon: Megaphone },
    { id: 'moderation', label: 'Moderatsiya', icon: ShieldCheck },
    { id: 'finance', label: 'Moliya', icon: Wallet },
    { id: 'menu', label: 'Menyu', icon: Menu },
  ];

  const groupedNav = [
    { key: 'asosiy', label: 'Asosiy' },
    { key: 'operatsiya', label: 'Operatsiyalar' },
    { key: 'boshqaruv', label: 'Kontent va aloqa' },
    { key: 'tizim', label: 'Tahlil va tizim' },
  ] as const;

  return (
    <div
      className="min-h-[100dvh] bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col"
      style={{
        paddingTop: 'var(--tg-safe-top, 0px)',
      }}
    >
      {/* Compact Sticky Mobile Top Bar (52px) */}
      <header className="sticky top-0 z-30 h-[52px] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Menyu"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 active:bg-slate-100 dark:active:bg-slate-800"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex-1 min-w-0 text-center">
          <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {activeItem.label}
          </p>
        </div>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => navigateTo('notifications')}
            aria-label="Bildirishnomalar"
            className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-2 right-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Mavzuni almashtirish"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Slide-Over Mobile Drawer with ALL 17 Menus */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            className="relative w-[84vw] max-w-[310px] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
            style={{
              paddingTop: 'var(--tg-safe-top, 0px)',
              paddingBottom: 'var(--tg-safe-bottom, 0px)',
            }}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {displayName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {ROLE_LABELS[staffRole] ?? 'Client Admin'}
                  {chatIdAccess ? ` · ${chatIdAccess.chatId}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Yopish"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-4">
              {groupedNav.map((grp) => {
                const items = visibleNavItems.filter((i) => i.group === grp.key);
                if (items.length === 0) return null;
                return (
                  <div key={grp.key} className="space-y-0.5">
                    <p className="px-2.5 py-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {grp.label}
                    </p>
                    {items.map((item) => {
                      const Icon = SECTION_ICONS[item.id] ?? Activity;
                      const active = section === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigateTo(item.id)}
                          className={`w-full min-h-[44px] px-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                            active
                              ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                              : 'text-slate-700 dark:text-slate-300 active:bg-slate-100 dark:active:bg-slate-800'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate flex-1 text-left">{item.label}</span>
                          {item.id === 'notifications' && unreadCount > 0 && (
                            <span className="text-[11px] font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                              {unreadCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>

            <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 space-y-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onSwitchToCustomer();
                }}
                className="w-full min-h-[44px] px-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                Mijozlar WebApp
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full min-h-[44px] px-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-rose-600 dark:text-rose-400"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                Chiqish
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Mobile Content Area */}
      <main className="flex-1 w-full max-w-lg mx-auto px-3.5 pt-4 pb-24">
        {section === 'dashboard' && <DashboardPage ctx={ctx} onNavigate={navigateTo} />}
        {section === 'ads' && <AdsPage ctx={ctx} />}
        {section === 'moderation' && <ModerationPage ctx={ctx} />}
        {section === 'customers' && <CustomersPage ctx={ctx} />}
        {section === 'finance' && <FinancePage ctx={ctx} />}
        {section === 'pricing' && <PricingPage ctx={ctx} />}
        {section === 'channels' && <ChannelsPage ctx={ctx} />}
        {section === 'media' && <MediaPage ctx={ctx} />}
        {section === 'publishing' && <PublishingPage ctx={ctx} />}
        {section === 'templates' && <TemplatesPage ctx={ctx} />}
        {section === 'notifications' && (
          <NotificationsPage ctx={ctx} onUnreadChange={setUnreadCount} />
        )}
        {section === 'support' && <SupportPage ctx={ctx} />}
        {section === 'analytics' && <AnalyticsPage ctx={ctx} />}
        {section === 'staff' && <StaffPage ctx={ctx} />}
        {section === 'activity' && <ActivityPage ctx={ctx} />}
        {section === 'settings' && <SettingsPage ctx={ctx} />}
        {section === 'help' && <HelpPage onNavigate={navigateTo} />}
      </main>

      {/* Fixed Mobile Bottom Navigation Bar */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800"
        style={{ paddingBottom: 'var(--tg-safe-bottom, 0px)' }}
      >
        <div className="max-w-lg mx-auto grid grid-cols-5 h-[58px]">
          {bottomTabs.map((tab) => {
            const Icon = tab.icon;
            const active = tab.id === section;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'menu') {
                    triggerHaptic('light');
                    setDrawerOpen(true);
                  } else {
                    navigateTo(tab.id);
                  }
                }}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium leading-none truncate max-w-full px-1">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
