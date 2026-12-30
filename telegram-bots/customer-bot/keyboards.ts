import {
  buildWebAppUrlWithChatId,
  type TelegramInlineButton,
  type TelegramRemoveKeyboardMarkup,
} from '../shared/telegram-api.ts';

/**
 * Legacy Reply Keyboard labels kept solely to recognize and clear old cached
 * Reply Keyboards if a user taps one before sending /start again.
 */
export const CUSTOMER_LEGACY_BUTTONS = {
  OPEN_WEBAPP: 'Reklama kabineti',
  MY_ADS: "Mening e'lonlarim",
  WALLET: 'Hamyon',
  SUPPORT: "Qo'llab-quvvatlash",
  HELP: 'Yordam',
} as const;

export type CustomerWebAppTab = 'home' | 'ads' | 'create' | 'wallet' | 'profile';

/**
 * Removes any legacy persistent Reply Keyboard from the user's Telegram client.
 */
export function buildCustomerRemoveKeyboard(): TelegramRemoveKeyboardMarkup {
  return { remove_keyboard: true };
}

/**
 * Inline web_app buttons ALWAYS pass signed initData on Android, iOS, and Desktop Telegram.
 * Reply Keyboard web_app buttons are intentionally NOT used.
 */
export function buildCustomerInlineWebAppKeyboard(
  webAppUrl: string | null,
  chatId: number,
  focusTab?: CustomerWebAppTab,
): { inline_keyboard: TelegramInlineButton[][] } | undefined {
  const homeUrl = buildWebAppUrlWithChatId(webAppUrl, chatId, 'path');
  const adsUrl = buildWebAppUrlWithChatId(webAppUrl, chatId, 'path', {
    queryParams: { tab: 'ads' },
  });
  const createUrl = buildWebAppUrlWithChatId(webAppUrl, chatId, 'path', {
    queryParams: { tab: 'create' },
  });
  const walletUrl = buildWebAppUrlWithChatId(webAppUrl, chatId, 'path', {
    queryParams: { tab: 'wallet' },
  });
  const profileUrl = buildWebAppUrlWithChatId(webAppUrl, chatId, 'path', {
    queryParams: { tab: 'profile' },
  });

  if (!homeUrl || !adsUrl || !createUrl || !walletUrl || !profileUrl) {
    return undefined;
  }

  if (focusTab && focusTab !== 'home') {
    const focusMap: Record<Exclude<CustomerWebAppTab, 'home'>, { text: string; url: string }> = {
      ads: { text: 'E’lonlarimni ochish', url: adsUrl },
      create: { text: 'Yangi e’lon yaratish', url: createUrl },
      wallet: { text: 'Hamyonni ochish', url: walletUrl },
      profile: { text: 'Profilni ochish', url: profileUrl },
    };
    const primary = focusMap[focusTab];
    return {
      inline_keyboard: [
        [{ text: primary.text, web_app: { url: primary.url } }],
        [{ text: 'Reklama kabineti (Asosiy)', web_app: { url: homeUrl } }],
      ],
    };
  }

  return {
    inline_keyboard: [
      [{ text: 'Reklama kabinetini ochish', web_app: { url: homeUrl } }],
      [
        { text: 'E’lonlar', web_app: { url: adsUrl } },
        { text: 'Yangi e’lon', web_app: { url: createUrl } },
      ],
      [
        { text: 'Hamyon', web_app: { url: walletUrl } },
        { text: 'Profil', web_app: { url: profileUrl } },
      ],
    ],
  };
}
