import { envService } from '../../backend/services/env.service.ts';
import { clientAdminStore } from '../../backend/services/client-admin-store.service.ts';
import { botTemplatesService } from '../../backend/services/bot-templates.service.ts';
import {
  buildWebAppUrlWithChatId,
  resolvePublicWebAppUrl,
  TelegramApiClient,
  type TelegramUpdate,
} from '../shared/telegram-api.ts';
import {
  buildCustomerInlineWebAppKeyboard,
  buildCustomerRemoveKeyboard,
  CUSTOMER_LEGACY_BUTTONS,
} from './keyboards.ts';

export async function handleCustomerBotUpdate(
  update: TelegramUpdate,
  publicOrigin?: string | null,
): Promise<{
  handled: boolean;
  action: string;
}> {
  const token = envService.getCustomerBotToken();
  if (!token) {
    return { handled: false, action: 'customer_bot_token_missing' };
  }

  const client = new TelegramApiClient(token);
  const webAppUrl = resolvePublicWebAppUrl(
    envService.getCustomerWebAppUrl(),
    publicOrigin,
    '/customer',
  );

  // Gracefully migrate any stale cached Inline callback buttons to WebApp
  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message?.chat.id ?? cq.from.id;
    clientAdminStore.recordTelegramUser(cq.from);
    await client
      .answerCallbackQuery(cq.id, 'Bo‘lim endi WebApp ichida ochiladi.')
      .catch(() => {});
    const inlineWebApp = buildCustomerInlineWebAppKeyboard(webAppUrl, chatId);
    if (inlineWebApp) {
      await client.sendMessage(
        chatId,
        botTemplatesService.render('customer.open_webapp_prompt', {
          firstName: cq.from.first_name ?? '',
          username: cq.from.username ?? null,
          chatId,
        }),
        inlineWebApp,
      );
    }
    return { handled: true, action: 'legacy_callback_redirect' };
  }

  if (update.message?.from) {
    clientAdminStore.recordTelegramUser(update.message.from);
  }

  if (update.message?.text) {
    const chatId = update.message.chat.id;
    const text = update.message.text.trim();
    const fromUser = update.message.from;
    const vars = {
      firstName: fromUser?.first_name ?? '',
      lastName: fromUser?.last_name ?? null,
      username: fromUser?.username ?? null,
      chatId,
    };

    const removeKeyboard = buildCustomerRemoveKeyboard();
    const inlineWebApp = buildCustomerInlineWebAppKeyboard(webAppUrl, chatId);
    const fullCustomerUrl = buildWebAppUrlWithChatId(webAppUrl, chatId, 'path');

    if (text.startsWith('/start')) {
      if (fullCustomerUrl) {
        await client.setChatMenuButton(fullCustomerUrl, 'Reklama kabineti', chatId).catch(() => {});
      }
      // Clear any old persistent Reply Keyboard left on user's Telegram client
      await client.sendMessage(
        chatId,
        botTemplatesService.render('customer.start', vars),
        removeKeyboard,
      );
      if (inlineWebApp) {
        await client.sendMessage(
          chatId,
          botTemplatesService.render('customer.open_webapp_prompt', vars),
          inlineWebApp,
        );
      } else {
        await client.sendMessage(
          chatId,
          'Reklama kabineti manzili DB sozlamalarida kiritilmagan.',
        );
      }
      return { handled: true, action: 'start_command' };
    }

    if (text.startsWith('/help') || text === CUSTOMER_LEGACY_BUTTONS.HELP) {
      await client.sendMessage(
        chatId,
        botTemplatesService.render('customer.help', vars),
        inlineWebApp ?? removeKeyboard,
      );
      return { handled: true, action: 'help_command' };
    }

    // Legacy Reply Keyboard text taps: clear old Reply Keyboard & send Inline WebApp button
    if (text === CUSTOMER_LEGACY_BUTTONS.OPEN_WEBAPP) {
      await client.sendMessage(
        chatId,
        botTemplatesService.render('customer.open_webapp_prompt', vars),
        inlineWebApp ?? removeKeyboard,
      );
      return { handled: true, action: 'legacy_open_webapp' };
    }

    if (text === CUSTOMER_LEGACY_BUTTONS.MY_ADS) {
      const adsInline = buildCustomerInlineWebAppKeyboard(webAppUrl, chatId, 'ads');
      await client.sendMessage(
        chatId,
        botTemplatesService.render('customer.my_ads', vars),
        adsInline ?? removeKeyboard,
      );
      return { handled: true, action: 'legacy_reply_ads' };
    }

    if (text === CUSTOMER_LEGACY_BUTTONS.WALLET) {
      const walletInline = buildCustomerInlineWebAppKeyboard(webAppUrl, chatId, 'wallet');
      await client.sendMessage(
        chatId,
        botTemplatesService.render('customer.wallet', vars),
        walletInline ?? removeKeyboard,
      );
      return { handled: true, action: 'legacy_reply_wallet' };
    }

    if (text === CUSTOMER_LEGACY_BUTTONS.SUPPORT) {
      await client.sendMessage(
        chatId,
        botTemplatesService.render('customer.support', vars),
        inlineWebApp ?? removeKeyboard,
      );
      return { handled: true, action: 'legacy_reply_support' };
    }

    await client.sendMessage(
      chatId,
      botTemplatesService.render('customer.default', vars),
      inlineWebApp ?? removeKeyboard,
    );
    return { handled: true, action: 'default_reply' };
  }

  return { handled: false, action: 'ignored_update' };
}
