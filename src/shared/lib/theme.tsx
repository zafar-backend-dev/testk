import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { getTelegramWebApp } from './telegram-webapp';

type Theme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = 'ad_platform_theme';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    const tgScheme = getTelegramWebApp()?.colorScheme;
    if (tgScheme === 'dark' || tgScheme === 'light') {
      return tgScheme;
    }
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage failures
    }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage failures
    }
    const tg = getTelegramWebApp() as (ReturnType<typeof getTelegramWebApp> & {
      isVersionAtLeast?: (v: string) => boolean;
    });
    if (tg && tg.isVersionAtLeast?.('6.1')) {
      try {
        tg.setHeaderColor?.(theme === 'dark' ? '#0b1120' : '#f8fafc');
        tg.setBackgroundColor?.(theme === 'dark' ? '#0b1120' : '#f8fafc');
      } catch {
        // Unsupported Telegram client version
      }
    }
  }, [theme]);

  useEffect(() => {
    const tg = getTelegramWebApp();
    if (!tg?.onEvent) return;
    const onThemeChanged = () => {
      const next = tg.colorScheme;
      if (next === 'dark' || next === 'light') {
        setThemeState(next);
      }
    };
    tg.onEvent('themeChanged', onThemeChanged);
    return () => {
      tg.offEvent?.('themeChanged', onThemeChanged);
    };
  }, []);

  const setTheme = (next: Theme) => setThemeState(next);
  const toggleTheme = () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
