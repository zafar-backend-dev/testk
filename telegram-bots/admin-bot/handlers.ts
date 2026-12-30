import { envService } from '../../backend/services/env.service.ts';
import { clientAdminStore } from '../../backend/services/client-admin-store.service.ts';
import { botTemplatesService } from '../../backend/services/bot-templates.service.ts';
import {
  getAllowedAdminChatIds,
  isChatIdAllowedAdmin,
} from '../../backend/services/telegram-profile.service.ts';
import {
  buildWebAppUrlWithChatId,
  resolvePublicWebAppUrl,
  TelegramApiClient,
  type TelegramUpdate,
} from '../shared/telegram-api.ts';
import {
  ADMIN_LEGACY_BUTTONS,
  buildAdminInlineWebAppKeyboard,
  buildAdminRemoveKeyboard,
} from './keyboards.ts';

export async function handleAdminBotUpdate(
  update: TelegramUpdate,
  publicOrigin?: string | null,
): Promise<{
  handled: boolean;
  action: string;
}> {
  const token = envService.getAdminBotToken();
  if (!token) {
    return { handled: false, action: 'admin_bot_token_missing' };
  }

  const client = new TelegramApiClient(token);
  const adminWebAppUrl = resolvePublicWebAppUrl(
    envService.getAdminWebAppUrl(),
    publicOrigin,
    '/admin',
  );

  // Gracefully migrate any stale cached Inline callback buttons to WebApp (allowlist enforced)
  if (update.callback_query) {
    const cq = update.callback_query;
    const senderId = cq.from.id;
    const chatId = cq.message?.chat.id ?? senderId;
    clientAdminStore.recordTelegramUser(cq.from);
    const access = isChatIdAllowedAdmin(senderId);
    if (!access.allowed || !access.role) {
      await client
        .answerCallbackQuery(cq.id, 'Kirish ruxsati berilmagan.')
        .catch(() => {});
      return { handled: true, action: 'admin_callback_denied' };
    }
    await client
      .answerCallbackQuery(cq.id, 'Admin panel endi WebApp ichida ochiladi.')
      .catch(() => {});
    const inlineWebApp = buildAdminInlineWebAppKeyboard(adminWebAppUrl, chatId);
    if (inlineWebApp) {
      await client.sendMessage(
        chatId,
        botTemplatesService.render('admin.open_panel_prompt', {
          firstName: cq.from.first_name ?? '',
          username: cq.from.username ?? null,
          chatId,
          role: access.role === 'super_admin' ? 'Super Admin' : 'Admin',
        }),
        inlineWebApp,
      );
    }
    return { handled: true, action: 'admin_legacy_callback_redirect' };
  }

  const fromUser = update.message?.from;
  const senderId = fromUser?.id;
  const chatId = update.message?.chat.id;
  const text = update.message?.text?.trim();

  if (fromUser) {
    clientAdminStore.recordTelegramUser(fromUser);
  }

  if (!senderId || !chatId || !text) {
    return { handled: false, action: 'missing_message' };
  }

  const baseVars = {
    firstName: fromUser?.first_name ?? '',
    lastName: fromUser?.last_name ?? null,
    username: fromUser?.username ?? null,
    chatId,
  };
  const removeKeyboard = buildAdminRemoveKeyboard();

  // Allow checking own ID even before allowlist configuration
  if (text === ADMIN_LEGACY_BUTTONS.MY_ID || text === '/id') {
    await client.sendMessage(
      chatId,
      botTemplatesService.render('admin.show_id', baseVars),
      removeKeyboard,
    );
    return { handled: true, action: 'admin_show_id' };
  }

  // Strict allowlist guard (checks both SUPER_ADMIN_CHAT_ID and ADMIN_ALLOWED_TELEGRAM_IDS)
  const access = isChatIdAllowedAdmin(senderId);
  if (!access.allowed || !access.role) {
    await client.sendMessage(
      chatId,
      botTemplatesService.render('admin.access_denied', { ...baseVars, chatId: senderId }),
      removeKeyboard,
    );
    return { handled: true, action: 'admin_access_denied' };
  }

  const inlineWebApp = buildAdminInlineWebAppKeyboard(adminWebAppUrl, chatId);
  const fullAdminUrl = buildWebAppUrlWithChatId(adminWebAppUrl, chatId, 'path', {
    pathSuffix: 'dashboard',
  });
  const roleLabel = access.role === 'super_admin' ? 'Super Admin' : 'Admin';
  const adminVars = { ...baseVars, role: roleLabel };

  if (text.startsWith('/start') || text.startsWith('/admin')) {
    if (fullAdminUrl) {
      await client.setChatMenuButton(fullAdminUrl, 'Admin panel', chatId).catch(() => {});
    }
    // Clear any old persistent Reply Keyboard from user's Telegram client
    await client.sendMessage(
      chatId,
      botTemplatesService.render('admin.start', adminVars),
      removeKeyboard,
    );
    if (inlineWebApp) {
      await client.sendMessage(
        chatId,
        botTemplatesService.render('admin.open_panel_prompt', adminVars),
        inlineWebApp,
      );
    } else {
      await client.sendMessage(
        chatId,
        'Admin WebApp manzili DB sozlamalarida kiritilmagan.',
      );
    }
    return { handled: true, action: 'admin_start' };
  }

  if (text === ADMIN_LEGACY_BUTTONS.OPEN_PANEL) {
    await client.sendMessage(
      chatId,
      botTemplatesService.render('admin.open_panel_prompt', adminVars),
      inlineWebApp ?? removeKeyboard,
    );
    return { handled: true, action: 'admin_legacy_open_panel' };
  }

  if (text === ADMIN_LEGACY_BUTTONS.PROFILE) {
    await client.sendMessage(
      chatId,
      botTemplatesService.render('admin.profile', adminVars),
      inlineWebApp ?? removeKeyboard,
    );
    return { handled: true, action: 'admin_legacy_profile' };
  }

  if (text === ADMIN_LEGACY_BUTTONS.STATUS) {
    const { allAllowed } = getAllowedAdminChatIds();
    await client.sendMessage(
      chatId,
      botTemplatesService.render('admin.status', {
        ...adminVars,
        count: allAllowed.length,
        customerBotStatus: envService.getCustomerBotToken() ? 'ulangan' : 'sozlanmagan',
        superAdminBotStatus: envService.getSuperAdminBotToken() ? 'ulangan' : 'sozlanmagan',
        storageChannelStatus: envService.getStorageChannelId() ? 'ulangan' : 'sozlanmagan',
      }),
      inlineWebApp ?? removeKeyboard,
    );
    return { handled: true, action: 'admin_legacy_status' };
  }

  await client.sendMessage(
    chatId,
    botTemplatesService.render('admin.default', adminVars),
    inlineWebApp ?? removeKeyboard,
  );
  return { handled: true, action: 'admin_default' };
}
