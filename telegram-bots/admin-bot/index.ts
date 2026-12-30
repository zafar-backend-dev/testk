import { envService } from '../../backend/services/env.service.ts';
import { getAllowedAdminChatIds } from '../../backend/services/telegram-profile.service.ts';
import { TelegramApiClient, type TelegramUpdate } from '../shared/telegram-api.ts';
import { handleAdminBotUpdate } from './handlers.ts';

export const adminBotModule = {
  name: 'admin-bot',

  isConfigured(): boolean {
    return Boolean(envService.getAdminBotToken());
  },

  async getStatus() {
    const token = envService.getAdminBotToken();
    const webhookSecretConfigured = Boolean(envService.getAdminWebhookSecret());
    const allowedIdsCount = getAllowedAdminChatIds().allAllowed.length;

    if (!token) {
      return {
        name: 'admin-bot',
        configured: false,
        webhookSecretConfigured,
        allowedIdsCount,
        webAppUrl: envService.getAdminWebAppUrl(),
        botInfo: null,
        webhookInfo: null,
        error: 'ADMIN_BOT_TOKEN is not configured in server environment.',
      };
    }

    const client = new TelegramApiClient(token);
    try {
      const [botInfo, webhookInfo] = await Promise.all([
        client.getMe(),
        client.getWebhookInfo(),
      ]);
      return {
        name: 'admin-bot',
        configured: true,
        webhookSecretConfigured,
        allowedIdsCount,
        webAppUrl: envService.getAdminWebAppUrl(),
        botInfo,
        webhookInfo,
        error: null,
      };
    } catch (err) {
      return {
        name: 'admin-bot',
        configured: true,
        webhookSecretConfigured,
        allowedIdsCount,
        webAppUrl: envService.getAdminWebAppUrl(),
        botInfo: null,
        webhookInfo: null,
        error: err instanceof Error ? err.message : 'Failed to reach Telegram Bot API',
      };
    }
  },

  async processWebhook(update: TelegramUpdate, publicOrigin?: string | null) {
    return handleAdminBotUpdate(update, publicOrigin);
  },
};
