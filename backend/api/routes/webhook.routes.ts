import { Router, type Request } from 'express';
import { envService } from '../../services/env.service.ts';
import { verifyWebhookSecretHeader } from '../../../telegram-bots/shared/webhook-security.ts';
import {
  isPrivateOrLocalUrl,
  type TelegramUpdate,
} from '../../../telegram-bots/shared/telegram-api.ts';
import { customerBotModule } from '../../../telegram-bots/customer-bot/index.ts';
import { adminBotModule } from '../../../telegram-bots/admin-bot/index.ts';

function extractPublicOrigin(req: Request): string | null {
  const forwardedHost = String(req.headers['x-forwarded-host'] ?? '')
    .split(',')[0]
    .trim();
  const host = forwardedHost || String(req.get('host') ?? '').trim();
  if (!host) return null;
  const forwardedProto = String(req.headers['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim();
  const proto = forwardedProto || req.protocol || 'https';
  const candidate = `${proto}://${host}`;
  return isPrivateOrLocalUrl(candidate) ? null : candidate;
}

export const webhookRoutes = Router();

webhookRoutes.post('/customer-bot', async (req, res, next) => {
  try {
    const secretHeader = req.headers['x-telegram-bot-api-secret-token'];
    verifyWebhookSecretHeader(
      typeof secretHeader === 'string' ? secretHeader : undefined,
      envService.getCustomerWebhookSecret(),
    );

    const outcome = await customerBotModule.processWebhook(
      req.body as TelegramUpdate,
      extractPublicOrigin(req),
    );
    res.json({ ok: true, bot: 'customer-bot', ...outcome });
  } catch (err) {
    next(err);
  }
});

webhookRoutes.post('/admin-bot', async (req, res, next) => {
  try {
    const secretHeader = req.headers['x-telegram-bot-api-secret-token'];
    verifyWebhookSecretHeader(
      typeof secretHeader === 'string' ? secretHeader : undefined,
      envService.getAdminWebhookSecret(),
    );

    const outcome = await adminBotModule.processWebhook(
      req.body as TelegramUpdate,
      extractPublicOrigin(req),
    );
    res.json({ ok: true, bot: 'admin-bot', ...outcome });
  } catch (err) {
    next(err);
  }
});
