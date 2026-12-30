import {
  buildWebAppUrlWithChatId,
  type TelegramInlineButton,
  type TelegramRemoveKeyboardMarkup,
} from '../shared/telegram-api.ts';

/**
 * Legacy Reply Keyboard labels kept solely to recognize and clear old cached
 * Reply Keyboards if an admin taps one before sending /start again.
 */
export const ADMIN_LEGACY_BUTTONS = {
  OPEN_PANEL: 'Admin panel',
  STATUS: 'Tizim holati',
  PROFILE: 'Mening profilim',
  MY_ID: 'Mening ID',
} as const;

export function buildAdminRemoveKeyboard(): TelegramRemoveKeyboardMarkup {
  return { remove_keyboard: true };
}

/**
 * Inline web_app buttons ALWAYS pass signed initData on Android, iOS, and Desktop Telegram.
 * Reply Keyboard web_app buttons are intentionally NOT used.
 */
export function buildAdminInlineWebAppKeyboard(
  adminWebAppUrl: string | null,
  chatId: number,
): { inline_keyboard: TelegramInlineButton[][] } | undefined {
  const dashboardUrl = buildWebAppUrlWithChatId(adminWebAppUrl, chatId, 'path', {
    pathSuffix: 'dashboard',
  });
  const adsUrl = buildWebAppUrlWithChatId(adminWebAppUrl, chatId, 'path', {
    pathSuffix: 'ads',
  });
  const moderationUrl = buildWebAppUrlWithChatId(adminWebAppUrl, chatId, 'path', {
    pathSuffix: 'moderation',
  });
  const customersUrl = buildWebAppUrlWithChatId(adminWebAppUrl, chatId, 'path', {
    pathSuffix: 'customers',
  });
  const financeUrl = buildWebAppUrlWithChatId(adminWebAppUrl, chatId, 'path', {
    pathSuffix: 'finance',
  });

  if (!dashboardUrl || !adsUrl || !moderationUrl || !customersUrl || !financeUrl) {
    return undefined;
  }

  return {
    inline_keyboard: [
      [{ text: 'Admin panelni ochish', web_app: { url: dashboardUrl } }],
      [
        { text: 'E’lonlar', web_app: { url: adsUrl } },
        { text: 'Moderatsiya', web_app: { url: moderationUrl } },
      ],
      [
        { text: 'Mijozlar', web_app: { url: customersUrl } },
        { text: 'Moliya', web_app: { url: financeUrl } },
      ],
    ],
  };
}
