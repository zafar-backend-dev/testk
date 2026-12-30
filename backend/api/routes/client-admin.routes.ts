import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  clientAdminStore,
  ROLE_DEFAULT_PERMISSIONS,
  type ActorInfo,
  type ClientAdminCollection,
  type StaffPermission,
  type StaffRole,
} from '../../services/client-admin-store.service.ts';
import { isChatIdAllowedAdmin } from '../../services/telegram-profile.service.ts';
import {
  extractBearerToken,
  listCustomEnvVarsView,
} from '../../services/runtime-config-store.service.ts';
import { verifyFirebaseIdToken } from '../../services/firebase-token.service.ts';
import { envService } from '../../services/env.service.ts';
import { verifyTelegramInitData } from '../../services/telegram-auth.service.ts';
import { TelegramApiClient } from '../../../telegram-bots/shared/telegram-api.ts';
import { ForbiddenError, NotFoundError, ValidationError } from '../../repositories/errors.ts';

export const clientAdminRoutes = Router();

interface ClientAdminRequest extends Request {
  clientAdminActor?: ActorInfo;
  clientAdminPermissions?: StaffPermission[];
  clientAdminStaffRole?: StaffRole;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSafeHttpUrl(raw: string): boolean {
  if (!raw) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function csvSafeCell(val: unknown): string {
  const s = String(val ?? '');
  const trimmed = s.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function getCustomerBotClient(): TelegramApiClient | null {
  const token = envService.getCustomerBotToken() || envService.getAdminBotToken();
  return token ? new TelegramApiClient(token) : null;
}

function getPublishingBotClient(): TelegramApiClient | null {
  const token = envService.getAdminBotToken() || envService.getCustomerBotToken();
  return token ? new TelegramApiClient(token) : null;
}

async function requireClientAdminAuth(
  req: ClientAdminRequest,
  _res: Response,
  next: NextFunction,
) {
  try {
    const rawChatId = req.headers['x-admin-chat-id'];
    if (typeof rawChatId === 'string' && /^\d{5,20}$/.test(rawChatId.trim())) {
      const chatId = Number(rawChatId.trim());
      const rawInitData =
        typeof req.headers['x-telegram-init-data'] === 'string'
          ? req.headers['x-telegram-init-data'].trim()
          : '';
      if (rawInitData) {
        const adminToken = envService.getAdminBotToken();
        if (!adminToken) {
          throw new ForbiddenError('Admin bot tokeni serverda sozlanmagan.');
        }
        const verified = verifyTelegramInitData(rawInitData, adminToken);
        if (verified.user.id !== chatId) {
          throw new ForbiddenError('Telegram initData va so‘rov Chat ID mos emas.');
        }
      }

      const allowAccess = isChatIdAllowedAdmin(chatId);
      const permInfo = clientAdminStore.resolvePermissionsForChatId(
        chatId,
        allowAccess.allowed,
        allowAccess.role === 'super_admin',
      );

      if ((allowAccess.allowed || permInfo.permissions.length > 0) && permInfo.active) {
        req.clientAdminActor = {
          chatId,
          name: allowAccess.role === 'super_admin' ? `Super Admin (${chatId})` : `Admin (${chatId})`,
          role: permInfo.role,
          ip: req.ip,
        };
        req.clientAdminStaffRole = permInfo.role;
        req.clientAdminPermissions = permInfo.permissions;
        next();
        return;
      }
      throw new ForbiddenError('Bu Chat ID uchun admin panelga kirish ruxsati berilmagan.');
    }

    const token = extractBearerToken(req.headers.authorization);
    if (token) {
      const user = await verifyFirebaseIdToken(token);
      if (user.emailVerified && user.email) {
        req.clientAdminActor = {
          chatId: 0,
          name: user.email,
          role: 'client_admin',
          ip: req.ip,
        };
        req.clientAdminStaffRole = 'client_admin';
        req.clientAdminPermissions = ROLE_DEFAULT_PERMISSIONS.client_admin;
        next();
        return;
      }
    }

    throw new ForbiddenError('Admin ruxsati talab qilinadi.');
  } catch (err) {
    next(err);
  }
}

function requirePerm(perm: StaffPermission) {
  return (req: ClientAdminRequest, _res: Response, next: NextFunction) => {
    const perms = req.clientAdminPermissions ?? [];
    if (!perms.includes(perm)) {
      next(new ForbiddenError(`Bu amal uchun "${perm}" ruxsati talab qilinadi.`));
      return;
    }
    next();
  };
}

function getActor(req: ClientAdminRequest): ActorInfo {
  return req.clientAdminActor ?? { chatId: 0, name: 'Admin', role: 'client_admin' };
}

clientAdminRoutes.use(requireClientAdminAuth);

function isHamyonConfigured(): boolean {
  try {
    return listCustomEnvVarsView().some(
      (item) => item.key.toUpperCase() === 'HAMYON_API_KEY' && item.configured,
    );
  } catch {
    return false;
  }
}

// Session permissions info (never exposes secrets)
clientAdminRoutes.get('/me', (req: ClientAdminRequest, res) => {
  res.json({
    actor: getActor(req),
    role: req.clientAdminStaffRole ?? 'client_admin',
    permissions: req.clientAdminPermissions ?? [],
    paymentProvider: 'Hamyon API',
    hamyonConfigured: isHamyonConfigured(),
  });
});

// 1. Dashboard & Overview (backwards-compatible)
clientAdminRoutes.get('/overview', requirePerm('dashboard.view'), (_req, res) => {
  res.json(clientAdminStore.getDashboard());
});

clientAdminRoutes.get('/dashboard', requirePerm('dashboard.view'), (_req, res) => {
  res.json(clientAdminStore.getDashboard());
});

// 2. Advertisements
const adCreateSchema = z.object({
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(5).max(4000),
  category: z.string().trim().max(80).optional(),
  budgetAmount: z.number().nonnegative().default(0),
  currency: z.enum(['UZS', 'USD']).default('UZS'),
  customerChatId: z.number().int().positive().optional(),
  customerName: z.string().trim().max(120).optional(),
  customerUsername: z.string().trim().max(64).optional(),
  planId: z.string().trim().max(80).optional(),
  channelId: z.string().trim().max(80).optional(),
  targetUrl: z.string().trim().max(500).optional(),
  buttonText: z.string().trim().max(60).optional(),
  mediaFileIds: z.array(z.string().trim().min(5).max(200)).max(10).optional(),
  expiresAt: z.string().trim().max(64).optional(),
});

const adUpdateSchema = adCreateSchema.partial();

const adStatusSchema = z.object({
  status: z.enum([
    'new',
    'pending',
    'moderation',
    'approved',
    'ready_to_publish',
    'published',
    'rejected',
    'expired',
    'paused',
    'completed',
    'archived',
  ]),
  reason: z.string().trim().max(500).optional(),
  note: z.string().trim().max(500).optional(),
  notifyCustomer: z.boolean().optional(),
});

clientAdminRoutes.post('/advertisements', requirePerm('ads.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = adCreateSchema.parse(req.body);
    if (parsed.targetUrl && !isSafeHttpUrl(parsed.targetUrl)) {
      throw new ValidationError('Havola faqat http:// yoki https:// bilan boshlanishi kerak.');
    }
    const created = clientAdminStore.createAdvertisement(parsed, getActor(req));
    res.status(201).json({ item: created });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.patch('/advertisements/:id', requirePerm('ads.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = adUpdateSchema.parse(req.body);
    if (parsed.targetUrl && !isSafeHttpUrl(parsed.targetUrl)) {
      throw new ValidationError('Havola faqat http:// yoki https:// bilan boshlanishi kerak.');
    }
    const updated = clientAdminStore.updateAdvertisement(String(req.params.id), parsed, getActor(req));
    if (!updated) throw new NotFoundError('E’lon topilmadi.');
    res.json({ item: updated });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.patch(
  '/advertisements/:id/status',
  requirePerm('ads.manage'),
  async (req: ClientAdminRequest, res, next) => {
    try {
      const parsed = adStatusSchema.parse(req.body);
      const updated = clientAdminStore.updateAdvertisementStatus(
        String(req.params.id),
        parsed.status,
        getActor(req),
        parsed.reason,
        parsed.note,
      );
      if (!updated) throw new NotFoundError('E’lon topilmadi.');

      let notified = false;
      if (parsed.notifyCustomer) {
        const chatId = Number(updated.customerChatId ?? updated.authorChatId ?? 0);
        const bot = getCustomerBotClient();
        if (chatId > 0 && bot) {
          try {
            const title = escapeHtml(String(updated.title ?? 'E’lon'));
            const reasonLine = parsed.reason ? `\nSabab: ${escapeHtml(parsed.reason)}` : '';
            const noteLine = parsed.note ? `\nIzoh: ${escapeHtml(parsed.note)}` : '';
            await bot.sendMessage(
              chatId,
              `📢 E’lon holati yangilandi: <b>${title}</b>\nYangi holat: <b>${escapeHtml(parsed.status)}</b>${reasonLine}${noteLine}`,
            );
            notified = true;
          } catch {
            notified = false;
          }
        }
      }

      res.json({ item: updated, notified });
    } catch (err) {
      next(err);
    }
  },
);

clientAdminRoutes.post(
  '/advertisements/:id/extend',
  requirePerm('ads.manage'),
  (req: ClientAdminRequest, res, next) => {
    try {
      const parsed = z.object({ days: z.number().int().min(1).max(365) }).parse(req.body);
      const updated = clientAdminStore.extendAdvertisement(
        String(req.params.id),
        parsed.days,
        getActor(req),
      );
      if (!updated) throw new NotFoundError('E’lon topilmadi.');
      res.json({ item: updated });
    } catch (err) {
      next(err);
    }
  },
);

clientAdminRoutes.delete(
  '/advertisements/:id',
  requirePerm('ads.manage'),
  (req: ClientAdminRequest, res, next) => {
    try {
      const ok = clientAdminStore.deleteAdvertisement(String(req.params.id), getActor(req));
      if (!ok) throw new NotFoundError('E’lon topilmadi.');
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

// 3. Moderation Analysis & History
clientAdminRoutes.get(
  '/moderation/analyze/:id',
  requirePerm('moderation.manage'),
  (req, res, next) => {
    try {
      const analysis = clientAdminStore.analyzeAdForModeration(String(req.params.id));
      if (!analysis) throw new NotFoundError('E’lon topilmadi.');
      res.json(analysis);
    } catch (err) {
      next(err);
    }
  },
);

clientAdminRoutes.get('/moderation/history', requirePerm('moderation.manage'), (_req, res) => {
  res.json({ items: clientAdminStore.listCollection('moderation_history') });
});

// 4. Customers
clientAdminRoutes.get('/customers', requirePerm('customers.manage'), (_req, res) => {
  res.json({ items: clientAdminStore.listCustomersEnriched() });
});

clientAdminRoutes.get('/customers/:id', requirePerm('customers.manage'), (req, res, next) => {
  try {
    const detail = clientAdminStore.getCustomerDetail(String(req.params.id));
    if (!detail) throw new NotFoundError('Mijoz topilmadi.');
    res.json(detail);
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.patch(
  '/customers/:id/block',
  requirePerm('customers.manage'),
  (req: ClientAdminRequest, res, next) => {
    try {
      const parsed = z
        .object({
          blocked: z.boolean(),
          reason: z.string().trim().max(300).default(''),
        })
        .parse(req.body);
      const updated = clientAdminStore.setCustomerBlocked(
        String(req.params.id),
        parsed.blocked,
        parsed.reason,
        getActor(req),
      );
      if (!updated) throw new NotFoundError('Mijoz topilmadi.');
      res.json({ item: updated });
    } catch (err) {
      next(err);
    }
  },
);

clientAdminRoutes.post(
  '/customers/:id/notes',
  requirePerm('customers.manage'),
  (req: ClientAdminRequest, res, next) => {
    try {
      const parsed = z.object({ text: z.string().trim().min(1).max(1000) }).parse(req.body);
      const note = clientAdminStore.addCustomerNote(
        String(req.params.id),
        parsed.text,
        getActor(req),
      );
      if (!note) throw new NotFoundError('Mijoz topilmadi.');
      res.status(201).json({ item: note });
    } catch (err) {
      next(err);
    }
  },
);

clientAdminRoutes.post(
  '/customers/:id/message',
  requirePerm('customers.manage'),
  async (req: ClientAdminRequest, res, next) => {
    try {
      const parsed = z.object({ text: z.string().trim().min(1).max(2000) }).parse(req.body);
      const detail = clientAdminStore.getCustomerDetail(String(req.params.id));
      if (!detail) throw new NotFoundError('Mijoz topilmadi.');
      const chatId = Number(detail.user.telegramId ?? detail.user.chatId ?? 0);
      if (!chatId) throw new ValidationError('Mijozning Telegram Chat ID si topilmadi.');

      const bot = getCustomerBotClient();
      if (!bot) {
        throw new ValidationError('Telegram bot tokeni sozlanmagan. Super Adminga murojaat qiling.');
      }

      const sent = await bot.sendMessageWithResult(chatId, escapeHtml(parsed.text));
      clientAdminStore.logActivity({
        actorChatId: getActor(req).chatId,
        actorName: getActor(req).name,
        actorRole: getActor(req).role,
        action: 'customer.telegram_message',
        targetType: 'user',
        targetId: String(detail.user.id),
        result: 'success',
        summary: `Mijozga Telegram xabar yuborildi (message_id: ${sent.message_id})`,
      });
      res.json({ ok: true, messageId: sent.message_id });
    } catch (err) {
      next(err);
    }
  },
);

// 5. Finance (Hamyon API only)
clientAdminRoutes.get('/finance', requirePerm('finance.view'), (_req, res) => {
  res.json({
    ...clientAdminStore.getFinanceOverview(),
    hamyonConfigured: isHamyonConfigured(),
  });
});

clientAdminRoutes.post(
  '/finance/wallet-adjust',
  requirePerm('finance.manage'),
  (req: ClientAdminRequest, res, next) => {
    try {
      const parsed = z
        .object({
          userId: z.string().trim().min(1).max(120),
          chatId: z.number().int().positive().optional(),
          direction: z.enum(['credit', 'debit', 'refund']),
          amount: z.number().positive().max(1_000_000_000),
          currency: z.enum(['UZS', 'USD']).default('UZS'),
          reason: z.string().trim().min(3).max(300),
          walletTxId: z.string().trim().max(120).optional(),
        })
        .parse(req.body);
      const result = clientAdminStore.adjustWalletBalance(parsed, getActor(req));
      if ('error' in result) {
        throw new ValidationError(result.error ?? 'Balansni o‘zgartirib bo‘lmadi.');
      }
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);

// 6. Pricing Plans CRUD
const pricingPlanSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(600).default(''),
  price: z.number().nonnegative(),
  currency: z.enum(['UZS', 'USD']).default('UZS'),
  durationDays: z.number().int().min(1).max(365).default(7),
  postCount: z.number().int().min(1).max(100).default(1),
  channelIds: z.array(z.string().trim()).default([]),
  features: z.array(z.string().trim().min(1).max(120)).default([]),
  status: z.enum(['active', 'paused', 'archived']).default('active'),
  visibleToCustomers: z.boolean().default(true),
});

clientAdminRoutes.get('/pricing', requirePerm('pricing.manage'), (_req, res) => {
  res.json({ items: clientAdminStore.listCollection('pricing_plans') });
});

clientAdminRoutes.post('/pricing', requirePerm('pricing.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = pricingPlanSchema.parse(req.body);
    res.status(201).json({ item: clientAdminStore.createPricingPlan(parsed, getActor(req)) });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.patch('/pricing/:id', requirePerm('pricing.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = pricingPlanSchema.partial().parse(req.body);
    const updated = clientAdminStore.updatePricingPlan(String(req.params.id), parsed, getActor(req));
    if (!updated) throw new NotFoundError('Tarif topilmadi.');
    res.json({ item: updated });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.delete('/pricing/:id', requirePerm('pricing.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const ok = clientAdminStore.deletePricingPlan(String(req.params.id), getActor(req));
    if (!ok) throw new NotFoundError('Tarif topilmadi.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 7. Channels CRUD + real Telegram API health & admin rights check
const channelSchema = z.object({
  title: z.string().trim().min(2).max(140),
  telegramChannelId: z.string().trim().max(64).optional(),
  username: z.string().trim().max(64).optional(),
  inviteLink: z.string().trim().max(300).optional(),
  subscribers: z.number().nonnegative().default(0),
  priceAmount: z.number().nonnegative().default(0),
  currency: z.enum(['UZS', 'USD']).default('UZS'),
  status: z.enum(['active', 'inactive']).optional(),
});

clientAdminRoutes.post('/channels', requirePerm('channels.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = channelSchema.parse(req.body);
    if (parsed.inviteLink && !isSafeHttpUrl(parsed.inviteLink)) {
      throw new ValidationError('Kanal havolasi https:// yoki http:// bo‘lishi kerak.');
    }
    const channel = clientAdminStore.createChannel(parsed, getActor(req));
    res.status(201).json({ item: channel });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.patch('/channels/:id', requirePerm('channels.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = channelSchema.partial().parse(req.body);
    if (parsed.inviteLink && !isSafeHttpUrl(parsed.inviteLink)) {
      throw new ValidationError('Kanal havolasi https:// yoki http:// bo‘lishi kerak.');
    }
    const updated = clientAdminStore.updateChannel(String(req.params.id), parsed, getActor(req));
    if (!updated) throw new NotFoundError('Kanal topilmadi.');
    res.json({ item: updated });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.delete('/channels/:id', requirePerm('channels.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const deleted = clientAdminStore.deleteChannel(String(req.params.id), getActor(req));
    if (!deleted) throw new NotFoundError('Kanal topilmadi.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.post(
  '/channels/:id/check',
  requirePerm('channels.manage'),
  async (req: ClientAdminRequest, res, next) => {
    try {
      const channels = clientAdminStore.listCollection('channels');
      const channel = channels.find((c) => String(c.id) === String(req.params.id));
      if (!channel) throw new NotFoundError('Kanal topilmadi.');

      const target = String(channel.telegramChannelId || channel.username || '').trim();
      if (!target) {
        throw new ValidationError('Kanal ID yoki @username kiritilmagan.');
      }

      const bot = getPublishingBotClient();
      if (!bot) {
        throw new ValidationError('Telegram bot tokeni sozlanmagan. Super Adminga murojaat qiling.');
      }

      const me = await bot.getMe();
      const chat = await bot.getChat(target);
      const count = await bot.getChatMemberCount(target);
      const member = await bot.getChatMember(target, me.id);
      const isAdmin = member.status === 'administrator' || member.status === 'creator';
      const canPost = member.status === 'creator' || Boolean(member.can_post_messages);

      const updated = clientAdminStore.updateChannel(
        String(channel.id),
        {
          telegramChannelId: String(chat.id),
          title: chat.title ?? channel.title,
          username: chat.username ? `@${chat.username}` : channel.username,
          inviteLink: chat.invite_link ?? channel.inviteLink ?? '',
          subscribers: count,
          botAdminStatus: isAdmin ? 'administrator' : member.status,
          canPostMessages: canPost,
          lastCheckedAt: new Date().toISOString(),
        },
        getActor(req),
      );

      res.json({
        item: updated,
        check: { isAdmin, canPost, subscribers: count, status: member.status },
      });
    } catch (err) {
      next(err);
    }
  },
);

// 8. Media Library
clientAdminRoutes.get('/media-library', requirePerm('media.manage'), (_req, res) => {
  res.json({ items: clientAdminStore.listMediaWithUsage() });
});

clientAdminRoutes.post('/media', requirePerm('media.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const asset = req.body?.asset;
    if (!asset || typeof asset !== 'object') {
      throw new ValidationError('Media ma’lumotlari yuborilmadi.');
    }
    const saved = clientAdminStore.saveMediaAsset(asset as Record<string, unknown>, getActor(req));
    res.status(201).json({ item: saved });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.patch('/media/:id', requirePerm('media.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = z
      .object({
        title: z.string().trim().max(120).optional(),
        description: z.string().trim().max(400).optional(),
        folder: z.enum(['images', 'videos', 'advertisements']).optional(),
      })
      .parse(req.body);
    const updated = clientAdminStore.updateMediaAsset(String(req.params.id), parsed, getActor(req));
    if (!updated) throw new NotFoundError('Media fayl topilmadi.');
    res.json({ item: updated });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.delete('/media/:id', requirePerm('media.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const deleted = clientAdminStore.deleteMediaAsset(String(req.params.id), getActor(req));
    if (!deleted) throw new NotFoundError('Media fayl topilmadi.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 9. Publishing Jobs + Real Telegram Channel Publishing
clientAdminRoutes.get('/publishing', requirePerm('publishing.manage'), (_req, res) => {
  res.json({ items: clientAdminStore.listCollection('publishing_jobs') });
});

clientAdminRoutes.post('/publishing/publish', requirePerm('publishing.manage'), async (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = z
      .object({
        adId: z.string().trim().min(1),
        channelId: z.string().trim().min(1),
        scheduledAt: z.string().trim().optional(),
        allowDuplicate: z.boolean().optional(),
        templateId: z.string().trim().optional(),
      })
      .parse(req.body);

    const created = clientAdminStore.createPublishingJob(parsed, getActor(req));
    if ('error' in created) {
      throw new ValidationError(created.error ?? 'Nashr yaratib bo‘lmadi.');
    }

    const job = created.job;
    // Scheduled job stays in queue
    if (parsed.scheduledAt) {
      res.status(201).json({ item: job, scheduled: true });
      return;
    }

    // Immediate real publish attempt via Telegram Bot API
    const ad = clientAdminStore
      .listCollection('advertisements')
      .find((a) => String(a.id) === parsed.adId);
    const channel = clientAdminStore
      .listCollection('channels')
      .find((c) => String(c.id) === parsed.channelId);

    const target = String(channel?.telegramChannelId || channel?.username || '').trim();
    const bot = getPublishingBotClient();

    if (!target || !bot) {
      const updated = clientAdminStore.recordPublishingResult(
        job.id,
        {
          status: 'failed',
          errorMessage: !bot
            ? 'Telegram bot tokeni sozlanmagan.'
            : 'Kanal ID yoki @username kiritilmagan.',
        },
        getActor(req),
      );
      res.status(400).json({
        item: updated,
        error: !bot ? 'Telegram bot tokeni sozlanmagan.' : 'Kanal ID yoki @username kiritilmagan.',
      });
      return;
    }

    try {
      // Check bot admin rights before posting
      const me = await bot.getMe();
      const member = await bot.getChatMember(target, me.id);
      if (member.status !== 'creator' && !(member.status === 'administrator' && member.can_post_messages)) {
        throw new Error('Bot ushbu kanalda xabar joylash huquqiga ega emas.');
      }

      const tpl = parsed.templateId
        ? clientAdminStore.listCollection('ad_templates').find((t) => String(t.id) === parsed.templateId)
        : null;
      const bodyRaw = String(ad?.body ?? ad?.description ?? '');
      const titleRaw = String(ad?.title ?? '');
      const hashtags = tpl && Array.isArray(tpl.hashtags) ? `\n\n${tpl.hashtags.join(' ')}` : '';
      const contactLine = tpl && tpl.contactInfo ? `\n📞 ${String(tpl.contactInfo)}` : '';
      const text = `<b>${escapeHtml(titleRaw)}</b>\n\n${escapeHtml(bodyRaw)}${escapeHtml(contactLine)}${escapeHtml(hashtags)}`;

      const targetUrl = String(ad?.targetUrl ?? '');
      const buttonText = String(ad?.buttonText ?? 'Batafsil');
      const replyMarkup =
        targetUrl && isSafeHttpUrl(targetUrl)
          ? { inline_keyboard: [[{ text: buttonText, url: targetUrl }]] }
          : undefined;

      const mediaList = Array.isArray(ad?.mediaFileIds)
        ? ad.mediaFileIds.map(String).filter(Boolean)
        : ad?.mediaFileId
          ? [String(ad.mediaFileId)]
          : [];

      const sent =
        mediaList.length > 0
          ? await bot.sendPhotoByFileId(target, mediaList[0], text, replyMarkup)
          : await bot.sendMessageWithResult(target, text, replyMarkup);

      const cleanUsername = String(channel?.username ?? '').replace(/^@/, '');
      const publishedUrl = cleanUsername
        ? `https://t.me/${cleanUsername}/${sent.message_id}`
        : '';

      const updated = clientAdminStore.recordPublishingResult(
        job.id,
        {
          status: 'published',
          telegramMessageId: sent.message_id,
          publishedUrl,
        },
        getActor(req),
      );
      res.status(201).json({ item: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Telegram nashr xatoligi';
      const updated = clientAdminStore.recordPublishingResult(
        job.id,
        { status: 'failed', errorMessage: msg },
        getActor(req),
      );
      res.status(502).json({ item: updated, error: msg });
    }
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.post('/publishing/:id/cancel', requirePerm('publishing.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const updated = clientAdminStore.recordPublishingResult(
      String(req.params.id),
      { status: 'cancelled' },
      getActor(req),
    );
    if (!updated) throw new NotFoundError('Nashr vazifasi topilmadi.');
    res.json({ item: updated });
  } catch (err) {
    next(err);
  }
});

// 10. Client Ad Templates (isolated from Super Admin global bot templates)
const adTemplateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  kind: z.enum(['ad_post', 'channel_post']).default('ad_post'),
  content: z.string().trim().min(5).max(3000),
  hashtags: z.array(z.string().trim().max(40)).max(20).default([]),
  contactInfo: z.string().trim().max(200).default(''),
  includeBotButton: z.boolean().default(true),
  botButtonLabel: z.string().trim().max(60).default('E’lon berish'),
});

clientAdminRoutes.get('/templates', requirePerm('templates.manage'), (_req, res) => {
  res.json({ items: clientAdminStore.listCollection('ad_templates') });
});

clientAdminRoutes.post('/templates', requirePerm('templates.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = adTemplateSchema.parse(req.body);
    res.status(201).json({ item: clientAdminStore.createTemplate(parsed, getActor(req)) });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.patch('/templates/:id', requirePerm('templates.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = adTemplateSchema.partial().parse(req.body);
    const updated = clientAdminStore.updateTemplate(String(req.params.id), parsed, getActor(req));
    if (!updated) throw new NotFoundError('Shablon topilmadi.');
    res.json({ item: updated });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.delete('/templates/:id', requirePerm('templates.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const ok = clientAdminStore.deleteTemplate(String(req.params.id), getActor(req));
    if (!ok) throw new NotFoundError('Shablon topilmadi.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 11. Notifications
clientAdminRoutes.get('/notifications', requirePerm('notifications.manage'), (_req, res) => {
  res.json({ items: clientAdminStore.listCollection('notifications') });
});

clientAdminRoutes.patch('/notifications/:id/read', requirePerm('notifications.manage'), (req, res, next) => {
  try {
    const updated = clientAdminStore.markNotificationRead(String(req.params.id));
    if (!updated) throw new NotFoundError('Bildirishnoma topilmadi.');
    res.json({ item: updated });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.post('/notifications/read-all', requirePerm('notifications.manage'), (_req, res) => {
  clientAdminStore.markAllNotificationsRead();
  res.json({ ok: true });
});

clientAdminRoutes.delete('/notifications/:id', requirePerm('notifications.manage'), (req, res, next) => {
  try {
    const ok = clientAdminStore.deleteNotification(String(req.params.id));
    if (!ok) throw new NotFoundError('Bildirishnoma topilmadi.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 12. Support Tickets
clientAdminRoutes.get('/support', requirePerm('support.manage'), (_req, res) => {
  res.json({ items: clientAdminStore.listCollection('support_tickets') });
});

clientAdminRoutes.post('/support', requirePerm('support.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = z
      .object({
        subject: z.string().trim().min(2).max(160),
        message: z.string().trim().min(3).max(2000),
        customerChatId: z.number().int().positive().optional(),
        customerName: z.string().trim().max(120).optional(),
        adId: z.string().trim().max(80).optional(),
      })
      .parse(req.body);
    res.status(201).json({ item: clientAdminStore.createSupportTicket(parsed, getActor(req)) });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.post('/support/:id/reply', requirePerm('support.manage'), async (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = z
      .object({
        message: z.string().trim().min(1).max(2000),
        isInternal: z.boolean().default(false),
        sendToTelegram: z.boolean().default(false),
      })
      .parse(req.body);

    const existing = clientAdminStore
      .listCollection('support_tickets')
      .find((t) => String(t.id) === String(req.params.id));
    if (!existing) throw new NotFoundError('Murojaat topilmadi.');

    let sentToTelegram = false;
    if (!parsed.isInternal && parsed.sendToTelegram) {
      const chatId = Number(existing.customerChatId ?? 0);
      const bot = getCustomerBotClient();
      if (chatId > 0 && bot) {
        try {
          await bot.sendMessage(
            chatId,
            `💬 <b>Murojaatingizga javob (${escapeHtml(String(existing.subject ?? ''))}):</b>\n\n${escapeHtml(parsed.message)}`,
          );
          sentToTelegram = true;
        } catch {
          sentToTelegram = false;
        }
      }
    }

    const updated = clientAdminStore.replySupportTicket(
      String(req.params.id),
      { message: parsed.message, isInternal: parsed.isInternal, sentToTelegram },
      getActor(req),
    );
    res.json({ item: updated, sentToTelegram });
  } catch (err) {
    next(err);
  }
});

clientAdminRoutes.patch('/support/:id', requirePerm('support.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = z
      .object({
        status: z.enum(['new', 'pending', 'answered', 'closed']).optional(),
        assignedTo: z.string().trim().max(120).optional(),
      })
      .parse(req.body);
    const updated = clientAdminStore.updateSupportTicket(String(req.params.id), parsed, getActor(req));
    if (!updated) throw new NotFoundError('Murojaat topilmadi.');
    res.json({ item: updated });
  } catch (err) {
    next(err);
  }
});

// 13. Analytics + Safe CSV Export
clientAdminRoutes.get('/analytics', requirePerm('analytics.view'), (req, res) => {
  const rawPeriod = String(req.query.period ?? 'monthly');
  const period =
    rawPeriod === 'daily' || rawPeriod === 'weekly' || rawPeriod === 'yearly'
      ? rawPeriod
      : 'monthly';
  res.json(clientAdminStore.getAnalytics(period));
});

clientAdminRoutes.get('/analytics/export', requirePerm('analytics.view'), (req, res) => {
  const rawPeriod = String(req.query.period ?? 'monthly');
  const period =
    rawPeriod === 'daily' || rawPeriod === 'weekly' || rawPeriod === 'yearly'
      ? rawPeriod
      : 'monthly';
  const data = clientAdminStore.getAnalytics(period);
  const rows = [
    ['Davr', 'Sana/Oraliq', 'E’lonlar', 'Mijozlar', `Tushum (${data.summary.currency})`].map(csvSafeCell).join(','),
    ...data.timeline.map((t) =>
      [period, t.label, t.ads, t.users, t.revenue].map(csvSafeCell).join(','),
    ),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="ad-platform-hisobot-${period}.csv"`);
  res.send('\uFEFF' + rows.join('\n'));
});

// 14. Staff Management (RBAC-protected)
clientAdminRoutes.get('/staff', requirePerm('staff.manage'), (_req, res) => {
  res.json({
    items: clientAdminStore.listCollection('staff_members'),
    roleDefaults: ROLE_DEFAULT_PERMISSIONS,
  });
});

clientAdminRoutes.post('/staff', requirePerm('staff.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const parsed = z
      .object({
        chatId: z.number().int().positive(),
        name: z.string().trim().min(2).max(120),
        username: z.string().trim().max(64).optional(),
        role: z.enum(['client_admin', 'moderator', 'finance_admin']),
        status: z.enum(['active', 'inactive']).default('active'),
      })
      .parse(req.body);
    const item = clientAdminStore.upsertStaffMember(parsed, getActor(req));
    res.status(201).json({ item });
  } catch (err) {
    next(err);
  }
});

// 15. Activity Logs (READ-ONLY for Client Admin)
clientAdminRoutes.get('/activity', requirePerm('activity.view'), (_req, res) => {
  res.json({ items: clientAdminStore.listCollection('activity_logs') });
});

// 16. Client Settings (NO Super Admin secrets!)
clientAdminRoutes.get('/settings', requirePerm('settings.manage'), (_req, res) => {
  res.json({ settings: clientAdminStore.getSettings() });
});

clientAdminRoutes.patch('/settings', requirePerm('settings.manage'), (req: ClientAdminRequest, res, next) => {
  try {
    const settingsSchema = z.object({
      profile: z
        .object({
          displayName: z.string().trim().max(120).optional(),
          phone: z.string().trim().max(40).optional(),
          note: z.string().trim().max(400).optional(),
        })
        .optional(),
      interface: z
        .object({
          compactCards: z.boolean().optional(),
          defaultPageSize: z.number().int().min(5).max(50).optional(),
          defaultLanding: z.string().trim().max(40).optional(),
        })
        .optional(),
      notifications: z
        .object({
          newAd: z.boolean().optional(),
          newCustomer: z.boolean().optional(),
          newPayment: z.boolean().optional(),
          publishError: z.boolean().optional(),
          supportTicket: z.boolean().optional(),
        })
        .optional(),
      ads: z
        .object({
          defaultCurrency: z.enum(['UZS', 'USD']).optional(),
          defaultDurationDays: z.number().int().min(1).max(365).optional(),
          requireMedia: z.boolean().optional(),
          allowLinks: z.boolean().optional(),
        })
        .optional(),
      moderation: z
        .object({
          autoSpamCheck: z.boolean().optional(),
          checkDuplicates: z.boolean().optional(),
          maxLinksPerAd: z.number().int().min(0).max(20).optional(),
          blockedWords: z.array(z.string().trim().max(60)).max(200).optional(),
        })
        .optional(),
      publishing: z
        .object({
          preventDuplicatePublish: z.boolean().optional(),
          autoRetryFailed: z.boolean().optional(),
          defaultButtonLabel: z.string().trim().max(40).optional(),
        })
        .optional(),
      locale: z
        .object({
          currency: z.enum(['UZS', 'USD']).optional(),
          timezone: z.string().trim().max(60).optional(),
          dateFormat: z.enum(['dd.MM.yyyy', 'yyyy-MM-dd', 'dd/MM/yyyy']).optional(),
          timeFormat: z.enum(['24h', '12h']).optional(),
        })
        .optional(),
    });
    const parsed = settingsSchema.parse(req.body);
    const updated = clientAdminStore.updateSettings(parsed as Parameters<typeof clientAdminStore.updateSettings>[0], getActor(req));
    res.json({ settings: updated });
  } catch (err) {
    next(err);
  }
});

// Generic collection getter (backwards compatibility, placed last!)
const VALID_COLLECTIONS = new Set<ClientAdminCollection>([
  'advertisements',
  'channels',
  'users',
  'wallets',
  'transactions',
  'payments',
  'media_assets',
  'pricing_plans',
  'publishing_jobs',
  'ad_templates',
  'notifications',
  'support_tickets',
  'staff_members',
  'activity_logs',
  'moderation_history',
  'customer_notes',
]);

clientAdminRoutes.get('/:collection', (req: ClientAdminRequest, res, next) => {
  try {
    const col = String(req.params.collection) as ClientAdminCollection;
    if (!VALID_COLLECTIONS.has(col)) {
      throw new ValidationError('Noto‘g‘ri bo‘lim nomi.');
    }
    res.json({ items: clientAdminStore.listCollection(col) });
  } catch (err) {
    next(err);
  }
});
