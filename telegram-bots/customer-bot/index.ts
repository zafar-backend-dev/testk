import { envService } from '../../backend/services/env.service.ts';
import { TelegramApiClient, type TelegramUpdate } from '../shared/telegram-api.ts';
import { handleCustomerBotUpdate } from './handlers.ts';

export const customerBotModule = {
  name: 'customer-bot',

  isConfigured(): boolean {
    return Boolean(envService.getCustomerBotToken());
  },

  async getStatus() {
    const token = envService.getCustomerBotToken();
    const webhookSecretConfigured = Boolean(envService.getCustomerWebhookSecret());
    if (!token) {
      return {
        name: 'customer-bot',
        configured: false,
        webhookSecretConfigured,
        webAppUrl: envService.getCustomerWebAppUrl(),
        botInfo: null,
        webhookInfo: null,
        error: 'CUSTOMER_BOT_TOKEN is not configured in server environment.',
      };
    }

    const client = new TelegramApiClient(token);
    try {
      const [botInfo, webhookInfo] = await Promise.all([
        client.getMe(),
        client.getWebhookInfo(),
      ]);
      return {
        name: 'customer-bot',
        configured: true,
        webhookSecretConfigured,
        webAppUrl: envService.getCustomerWebAppUrl(),
        botInfo,
        webhookInfo,
        error: null,
      };
    } catch (err) {
      return {
        name: 'customer-bot',
        configured: true,
        webhookSecretConfigured,
        webAppUrl: envService.getCustomerWebAppUrl(),
        botInfo: null,
        webhookInfo: null,
        error: err instanceof Error ? err.message : 'Failed to reach Telegram Bot API',
      };
    }
  },

  async processWebhook(update: TelegramUpdate, publicOrigin?: string | null) {
    return handleCustomerBotUpdate(update, publicOrigin);
  },
};
