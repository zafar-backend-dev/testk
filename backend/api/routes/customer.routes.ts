import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  requireTelegramCustomerAuth,
  type AuthenticatedRequest,
} from '../../middleware/auth.middleware.ts';
import { DatabaseRepository } from '../../repositories/database.repository.ts';
import { customerDirectory } from '../../services/customer-directory.service.ts';
import { createOrUpdateSession } from '../../services/session.service.ts';
import { ValidationError } from '../../repositories/errors.ts';
import type { AdvertisementRecord, WalletRecord } from '../../types/database.types.ts';

export const customerRoutes = Router();

const createAdSchema = z.object({
  title: z.string().min(3).max(120),
  bodyText: z.string().min(3).max(2000),
  targetUrl: z.string().url().optional().or(z.literal('')),
  ctaLabel: z.string().max(48).optional(),
  categoryId: z.string().optional(),
  budgetAmount: z.number().nonnegative().max(1_000_000_000).default(0),
  currency: z.string().min(3).max(6).default('UZS'),
  mediaDriveIds: z.array(z.string()).max(5).optional(),
});

const linkChatIdSchema = z.object({
  chatId: z.union([z.number().int().positive(), z.string().regex(/^\d{5,20}$/)]),
});

function resolveCustomerIdentity(req: AuthenticatedRequest): {
  userId: string;
  firstName: string;
  googleEmail?: string;
  telegramId?: number;
  chatId?: number;
  chatIdVerified: boolean;
  username?: string;
} {
  // 1. Authoritative HMAC-verified Telegram Mini App user
  if (req.telegramUser) {
    return {
      userId: `tg_${req.telegramUser.id}`,
      firstName: req.telegramUser.first_name,
      googleEmail: req.googleUser?.email,
      telegramId: req.telegramUser.id,
      chatId: req.telegramUser.id,
      chatIdVerified: true,
      username: req.telegramUser.username,
    };
  }

  // 2. Customer identified directly by Telegram chatId (URL /customer/{chatId} or session)
  const effectiveChatId = req.requestedChatId ?? req.telegramChatId;
  if (effectiveChatId && !req.googleUser) {
    const profile = customerDirectory.getProfile(effectiveChatId);
    return {
      userId: `tg_${effectiveChatId}`,
      firstName: profile?.firstName ?? `Mijoz ${effectiveChatId}`,
      telegramId: effectiveChatId,
      chatId: effectiveChatId,
      chatIdVerified: false,
      username: profile?.username,
    };
  }

  // 3. Signed-in Google user (with optional requestedChatId from URL /customer/{chatId} or ?chatId=)
  if (req.googleUser) {
    const email = req.googleUser.email.toLowerCase();
    const hash = crypto.createHash('sha256').update(email).digest('hex').slice(0, 12);
    const chatId = req.requestedChatId ?? req.telegramChatId;
    return {
      userId: chatId ? `tg_${chatId}` : `usr_${hash}`,
      firstName: req.googleUser.displayName,
      googleEmail: email,
      telegramId: chatId,
      chatId,
      chatIdVerified: Boolean(req.telegramChatId && req.telegramChatId === chatId),
    };
  }

  throw new ValidationError('Telegram Chat ID topilmadi.');
}

function validateSafeUrl(url: string | undefined): string | undefined {
  if (!url || !url.trim()) return undefined;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new ValidationError('Target URL must use http:// or https://');
    }
    return parsed.toString();
  } catch {
    throw new ValidationError('Target URL is invalid.');
  }
}

customerRoutes.get(
  '/workspace',
  requireTelegramCustomerAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const identity = resolveCustomerIdentity(req);

      if (!req.driveService) {
        const chatId = identity.chatId ?? identity.telegramId;
        if (chatId) {
          const projected = customerDirectory.getWorkspaceForChatId(chatId);
          res.json({
            identity: {
              ...identity,
              userId: projected.identity.userId,
              firstName:
                identity.chatIdVerified && identity.firstName
                  ? identity.firstName
                  : projected.identity.firstName,
              username: identity.username ?? projected.identity.username,
              chatId,
              telegramId: chatId,
            },
            driveConnected: false,
            driveInitialized: projected.hasSnapshot,
            revision: projected.revision,
            advertisements: projected.advertisements,
            channels: projected.channels,
            categories: projected.categories,
            pricingPlans: projected.pricingPlans,
            wallet: projected.wallet,
            transactions: projected.transactions,
            notifications: projected.notifications,
          });
          return;
        }
        res.json({
          identity,
          driveConnected: false,
          driveInitialized: false,
          advertisements: [],
          channels: [],
          categories: [],
          pricingPlans: [],
          wallet: null,
          transactions: [],
          notifications: [],
        });
        return;
      }

      const structure = await req.driveService.inspectPlatformStructure();
      if (!structure.dbFile) {
        res.json({
          identity,
          driveConnected: true,
          driveInitialized: false,
          advertisements: [],
          channels: [],
          categories: [],
          pricingPlans: [],
          wallet: null,
          transactions: [],
          notifications: [],
        });
        return;
      }

      const repo = new DatabaseRepository(req.driveService);
      const { doc } = await repo.readDatabase();
      customerDirectory.syncDatabaseSnapshot(doc);

      // Match user strictly by chatId/telegramId first, then userId, then googleEmail
      const matchedUser = doc.users.find(
        (u) =>
          (identity.chatId && u.telegramId === identity.chatId) ||
          u.id === identity.userId ||
          (identity.googleEmail && u.googleEmail?.toLowerCase() === identity.googleEmail),
      );

      const resolvedUserId = matchedUser?.id ?? identity.userId;
      const resolvedChatId =
        identity.chatId ?? matchedUser?.telegramId ?? req.requestedChatId;
      const botProfile = resolvedChatId
        ? customerDirectory.getProfile(resolvedChatId)
        : null;

      const wallet = doc.wallets.find((w) => w.userId === resolvedUserId) ?? null;

      res.json({
        identity: {
          ...identity,
          userId: resolvedUserId,
          firstName: matchedUser?.firstName || botProfile?.firstName || identity.firstName,
          username: matchedUser?.username || botProfile?.username || identity.username,
          chatId: resolvedChatId,
          telegramId: resolvedChatId,
        },
        driveConnected: true,
        driveInitialized: true,
        revision: doc._meta.revision,
        advertisements: doc.advertisements.filter((a) => a.userId === resolvedUserId),
        channels: doc.channels.filter((c) => c.status === 'active'),
        categories: doc.advertisement_categories.filter((c) => c.status === 'active'),
        pricingPlans: doc.pricing_plans.filter((p) => p.status === 'active'),
        wallet,
        transactions: doc.transactions.filter((t) => t.userId === resolvedUserId),
        notifications: doc.notifications.filter(
          (n) => n.recipientType === 'user' && n.recipientId === resolvedUserId,
        ),
      });
    } catch (err) {
      next(err);
    }
  },
);

customerRoutes.post(
  '/link-chat-id',
  requireTelegramCustomerAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = linkChatIdSchema.parse(req.body);
      const chatId = Number(parsed.chatId);
      createOrUpdateSession(req, res, { telegramChatId: chatId });

      if (!req.driveService) {
        res.json({ ok: true, chatId });
        return;
      }
      const identity = resolveCustomerIdentity(req);
      const repo = new DatabaseRepository(req.driveService);

      const result = await repo.mutateDatabase((doc) => {
        const now = new Date().toISOString();
        const existingIdx = doc.users.findIndex(
          (u) =>
            u.id === identity.userId ||
            (identity.googleEmail && u.googleEmail?.toLowerCase() === identity.googleEmail),
        );

        if (existingIdx !== -1) {
          doc.users[existingIdx] = {
            ...doc.users[existingIdx],
            telegramId: chatId,
            updatedAt: now,
            lastSeenAt: now,
          };
        } else {
          doc.users.unshift({
            id: identity.userId,
            createdAt: now,
            updatedAt: now,
            status: 'active',
            firstName: identity.firstName,
            googleEmail: identity.googleEmail,
            telegramId: chatId,
            username: identity.username,
            languageCode: 'uz',
            isBlocked: false,
            lastSeenAt: now,
          });
        }

        return { doc, result: chatId };
      });

      res.json({ ok: true, chatId: result.result, revision: result.doc._meta.revision });
    } catch (err) {
      next(err);
    }
  },
);

customerRoutes.post(
  '/advertisements',
  requireTelegramCustomerAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.driveService) {
        throw new ValidationError(
          'Google Drive session required to save advertisements in db.json.',
        );
      }

      const parsed = createAdSchema.parse(req.body);
      const safeUrl = validateSafeUrl(parsed.targetUrl);
      const identity = resolveCustomerIdentity(req);
      const repo = new DatabaseRepository(req.driveService);

      const result = await repo.mutateDatabase((doc) => {
        const now = new Date().toISOString();

        // Ensure customer user record exists with telegramId (chatId) when available
        const existingUser = doc.users.find(
          (u) =>
            u.id === identity.userId ||
            (identity.googleEmail && u.googleEmail?.toLowerCase() === identity.googleEmail),
        );
        const ownerUserId = existingUser?.id ?? identity.userId;

        if (!existingUser) {
          doc.users.unshift({
            id: ownerUserId,
            createdAt: now,
            updatedAt: now,
            status: 'active',
            firstName: identity.firstName,
            googleEmail: identity.googleEmail,
            telegramId: identity.chatId,
            username: identity.username,
            languageCode: 'uz',
            isBlocked: false,
            lastSeenAt: now,
          });
        } else if (!existingUser.telegramId && identity.chatId) {
          existingUser.telegramId = identity.chatId;
          existingUser.updatedAt = now;
        }

        // Ensure wallet exists
        if (!doc.wallets.some((w) => w.userId === ownerUserId)) {
          const newWallet: WalletRecord = {
            id: `wal_${crypto.randomUUID().slice(0, 12)}`,
            createdAt: now,
            updatedAt: now,
            status: 'active',
            userId: ownerUserId,
            currency: parsed.currency,
            balance: 0,
            lockedBalance: 0,
          };
          doc.wallets.unshift(newWallet);
        }

        const attachedMedia = (parsed.mediaDriveIds ?? [])
          .map((id) => doc._meta.mediaIndex.find((m) => m.driveFileId === id))
          .filter((m): m is NonNullable<typeof m> => Boolean(m));

        const ad: AdvertisementRecord = {
          id: `ad_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
          createdAt: now,
          updatedAt: now,
          status: 'draft',
          userId: ownerUserId,
          categoryId: parsed.categoryId || undefined,
          title: parsed.title.trim(),
          bodyText: parsed.bodyText.trim(),
          targetUrl: safeUrl,
          ctaLabel: parsed.ctaLabel?.trim() || undefined,
          channelIds: [],
          budgetAmount: parsed.budgetAmount,
          currency: parsed.currency,
          media: attachedMedia,
        };

        doc.advertisements.unshift(ad);
        doc.audit_logs.unshift({
          id: `audit_${crypto.randomUUID().slice(0, 12)}`,
          createdAt: now,
          updatedAt: now,
          status: 'completed',
          actorType: 'customer',
          actorId: ownerUserId,
          actorEmail: identity.googleEmail,
          action: 'advertisement.draft_created',
          resourceType: 'advertisements',
          resourceId: ad.id,
          details: { title: ad.title, currency: ad.currency, chatId: identity.chatId ?? null },
        });

        return { doc, result: ad };
      });

      res.status(201).json({
        advertisement: result.result,
        revision: result.doc._meta.revision,
      });
    } catch (err) {
      next(err);
    }
  },
);
