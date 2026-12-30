export interface TelegramThemeParams {
  bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  secondary_bg_color?: string;
  header_bg_color?: string;
  section_bg_color?: string;
}

export interface TelegramSafeAreaInset {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

export interface TelegramWebAppInstance {
  initData: string;
  initDataUnsafe?: {
    user?: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    };
    chat?: {
      id: number;
      type?: string;
    };
  };
  colorScheme?: 'light' | 'dark';
  platform?: string;
  version?: string;
  viewportHeight?: number;
  viewportStableHeight?: number;
  themeParams?: TelegramThemeParams;
  safeAreaInset?: TelegramSafeAreaInset;
  contentSafeAreaInset?: TelegramSafeAreaInset;
  ready: () => void;
  expand: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  onEvent?: (eventType: string, callback: () => void) => void;
  offEvent?: (eventType: string, callback: () => void) => void;
  BackButton?: {
    isVisible?: boolean;
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  MainButton?: {
    text?: string;
    isVisible?: boolean;
    setText: (text: string) => void;
    show: () => void;
    hide: () => void;
    enable?: () => void;
    disable?: () => void;
    showProgress?: (leaveActive?: boolean) => void;
    hideProgress?: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

export function applyTelegramThemeVars(tg: TelegramWebAppInstance | null): void {
  if (typeof document === 'undefined' || !tg?.themeParams) return;
  const root = document.documentElement;
  const tp = tg.themeParams;
  const entries: Array<[string, string | undefined]> = [
    ['--tg-bg-color', tp.bg_color],
    ['--tg-text-color', tp.text_color],
    ['--tg-hint-color', tp.hint_color],
    ['--tg-link-color', tp.link_color],
    ['--tg-button-color', tp.button_color],
    ['--tg-button-text-color', tp.button_text_color],
    ['--tg-secondary-bg-color', tp.secondary_bg_color],
    ['--tg-header-bg-color', tp.header_bg_color],
    ['--tg-section-bg-color', tp.section_bg_color],
  ];
  for (const [cssVar, val] of entries) {
    if (typeof val === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(val.trim())) {
      root.style.setProperty(cssVar, val.trim());
    }
  }
}

export function applyTelegramSafeAreaVars(tg: TelegramWebAppInstance | null): void {
  if (typeof document === 'undefined' || !tg) return;
  const root = document.documentElement;
  const top = Math.max(
    tg.safeAreaInset?.top ?? 0,
    tg.contentSafeAreaInset?.top ?? 0,
  );
  const bottom = Math.max(
    tg.safeAreaInset?.bottom ?? 0,
    tg.contentSafeAreaInset?.bottom ?? 0,
  );
  const left = tg.safeAreaInset?.left ?? 0;
  const right = tg.safeAreaInset?.right ?? 0;
  if (top > 0) root.style.setProperty('--tg-safe-top', `${top}px`);
  if (bottom > 0) root.style.setProperty('--tg-safe-bottom', `${bottom}px`);
  if (left > 0) root.style.setProperty('--tg-safe-left', `${left}px`);
  if (right > 0) root.style.setProperty('--tg-safe-right', `${right}px`);
  if (tg.viewportStableHeight && tg.viewportStableHeight > 0) {
    root.style.setProperty('--tg-viewport-stable-height', `${tg.viewportStableHeight}px`);
  }
  if (tg.viewportHeight && tg.viewportHeight > 0) {
    root.style.setProperty('--tg-viewport-height', `${tg.viewportHeight}px`);
  }
  applyTelegramThemeVars(tg);
}

export function initTelegramMiniApp(): TelegramWebAppInstance | null {
  const tg = getTelegramWebApp();
  if (!tg) return null;
  try {
    tg.ready();
    tg.expand();
    applyTelegramSafeAreaVars(tg);
  } catch {
    // Running outside Telegram container
  }
  return tg;
}

const INIT_DATA_STORAGE_KEY = 'adp_tg_init_data';

function extractTgWebAppDataFromParams(raw: string): string {
  if (!raw) return '';
  try {
    const cleaned = raw.startsWith('#') || raw.startsWith('?') ? raw.slice(1) : raw;
    const params = new URLSearchParams(cleaned);
    return (params.get('tgWebAppData') ?? '').trim();
  } catch {
    return '';
  }
}

function readCachedInitData(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.sessionStorage.getItem(INIT_DATA_STORAGE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

function cacheInitData(value: string): void {
  if (typeof window === 'undefined' || !value) return;
  try {
    window.sessionStorage.setItem(INIT_DATA_STORAGE_KEY, value);
  } catch {
    // Ignore storage restriction
  }
}

export function clearTelegramInitDataCache(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(INIT_DATA_STORAGE_KEY);
  } catch {
    // Ignore storage restriction
  }
}

export function getTelegramInitData(): string {
  if (typeof window === 'undefined') return '';

  // 1. Official Telegram WebApp SDK property
  const sdkInitData = (getTelegramWebApp()?.initData ?? '').trim();
  if (sdkInitData) {
    cacheInitData(sdkInitData);
    return sdkInitData;
  }

  // 2. URL hash fragment (tgWebAppData=...)
  const fromHash = extractTgWebAppDataFromParams(window.location.hash);
  if (fromHash) {
    cacheInitData(fromHash);
    return fromHash;
  }

  // 3. URL search query (tgWebAppData=...)
  const fromSearch = extractTgWebAppDataFromParams(window.location.search);
  if (fromSearch) {
    cacheInitData(fromSearch);
    return fromSearch;
  }

  // 4. Official Telegram WebApp SDK sessionStorage payload
  try {
    const rawParams = window.sessionStorage.getItem('__telegram__initParams');
    if (rawParams) {
      const parsed = JSON.parse(rawParams) as { tgWebAppData?: string };
      const fromTgStorage = (parsed?.tgWebAppData ?? '').trim();
      if (fromTgStorage) {
        cacheInitData(fromTgStorage);
        return fromTgStorage;
      }
    }
  } catch {
    // Ignore malformed sessionStorage entry
  }

  // 5. Locally cached initData from initial Telegram launch before SPA navigation
  return readCachedInitData();
}

function parseUserIdFromInitData(initData: string): number | null {
  if (!initData) return null;
  try {
    const params = new URLSearchParams(initData);
    const rawUser = params.get('user');
    if (!rawUser) return null;
    const parsed = JSON.parse(rawUser) as { id?: number };
    return parseNumericChatId(parsed?.id);
  } catch {
    return null;
  }
}

function parseNumericChatId(raw: string | number | null | undefined): number | null {
  if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw !== 0) {
    return raw;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^-?\d{5,20}$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isSafeInteger(n) && n !== 0) return n;
    }
  }
  return null;
}

const ACTIVE_CHAT_ID_KEY = 'adp_active_chat_id';

export function extractChatIdFromPath(pathname?: string): number | null {
  const path =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '');
  const match = path.match(/^\/customer\/(-?\d{5,20})(?:\/|$)/i);
  if (!match) return null;
  return parseNumericChatId(match[1]);
}

export function extractAdminChatIdFromPath(pathname?: string): number | null {
  const path =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '');
  const match = path.match(/^\/admin\/(\d{5,20})(?:\/|$)/i);
  if (!match) return null;
  return parseNumericChatId(match[1]);
}

export function saveActiveChatId(chatId: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(ACTIVE_CHAT_ID_KEY, String(chatId));
  } catch {
    // Ignore storage restriction
  }
}

export function getSavedChatId(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseNumericChatId(window.sessionStorage.getItem(ACTIVE_CHAT_ID_KEY));
  } catch {
    return null;
  }
}

export function clearSavedChatId(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ACTIVE_CHAT_ID_KEY);
  } catch {
    // Ignore storage restriction
  }
}

/**
 * Extracts user's Telegram chatId from:
 * 1) Telegram Mini App SDK initDataUnsafe / parsed initData
 * 2) URL path segment (/customer/{chatId})
 * 3) URL query parameter (?chatId=... / ?chat_id=...)
 * 4) sessionStorage from previous visit
 * NOTE: Server always trusts HMAC-verified initData over unverified URL params.
 */
export function getTelegramChatId(): number | null {
  const tg = getTelegramWebApp();
  const unsafeChatId =
    parseNumericChatId(tg?.initDataUnsafe?.chat?.id) ??
    parseNumericChatId(tg?.initDataUnsafe?.user?.id) ??
    parseUserIdFromInitData(getTelegramInitData());
  if (unsafeChatId) return unsafeChatId;

  const fromPath = extractChatIdFromPath();
  if (fromPath) return fromPath;

  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery =
        parseNumericChatId(params.get('chatId')) ??
        parseNumericChatId(params.get('chat_id'));
      if (fromQuery) return fromQuery;
    } catch {
      // Ignore malformed query string
    }
  }

  return getSavedChatId();
}

export function isInsideTelegram(): boolean {
  return Boolean(getTelegramInitData());
}

export function triggerHaptic(type: 'light' | 'medium' = 'light'): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.impactOccurred(type);
  } catch {
    // Optional haptic feedback
  }
}
