import { Router } from 'express';
import {
  parseNumericChatId,
  requireGoogleDriveAuth,
  type AuthenticatedRequest,
} from '../../middleware/auth.middleware.ts';
import { DatabaseRepository } from '../../repositories/database.repository.ts';
import { envService } from '../../services/env.service.ts';
import { customerDirectory } from '../../services/customer-directory.service.ts';
import { isChatIdAllowedAdmin } from '../../services/telegram-profile.service.ts';
import { verifyTelegramInitData } from '../../services/telegram-auth.service.ts';
import {
  createOrUpdateSession,
  destroySession,
  getSessionFromRequest,
} from '../../services/session.service.ts';
import { ForbiddenError, ValidationError } from '../../repositories/errors.ts';

export const authRoutes = Router();

authRoutes.get('/session', requireGoogleDriveAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const drive = req.driveService!;
    const googleUser = req.googleUser!;
    const token = req.driveAccessToken!;
    const structure = await drive.inspectPlatformStructure();

    let isAdmin = false;
    let adminRole: string | null = null;
    let permissions: string[] = [];
    let dbRevision: number | null = null;
    let matchedUserChatId: number | null = req.telegramChatId ?? null;

    if (structure.dbFile) {
      try {
        const repo = new DatabaseRepository(drive);
        const { doc } = await repo.readDatabase();
        envService.applyRuntimeSettings(doc.system_settings);
        customerDirectory.syncDatabaseSnapshot(doc);
        dbRevision = doc._meta.revision;
        const email = googleUser.email.toLowerCase();
        const admin = doc.admins.find(
          (a) => a.email.toLowerCase() === email && a.status === 'active',
        );
        const allowlist = envService.getAdminAllowedEmails();
        if (admin) {
          isAdmin = true;
          const role = doc.roles.find((r) => r.id === admin.roleId);
          adminRole = role?.code ?? 'super_admin';
          permissions = role?.permissionCodes ?? [];
          if (!matchedUserChatId && admin.telegramId) {
            matchedUserChatId = admin.telegramId;
          }
        } else if (allowlist.includes(email)) {
          isAdmin = true;
          adminRole = 'super_admin';
          const superRole = doc.roles.find((r) => r.code === 'super_admin');
          permissions = superRole?.permissionCodes ?? [];
        }

        // Recognize linked Telegram chatId from user record
        if (!matchedUserChatId) {
          const matchedUser = doc.users.find(
            (u) => u.googleEmail?.toLowerCase() === email && u.telegramId,
          );
          if (matchedUser?.telegramId) {
            matchedUserChatId = matchedUser.telegramId;
          }
        }
      } catch {
        // db.json might be corrupt; expose via drive/db status endpoints
      }
    }

    // Persist/refresh HttpOnly server session cookie so page refresh keeps user signed in!
    createOrUpdateSession(req, res, {
      driveAccessToken: token,
      googleUser,
      telegramChatId: matchedUserChatId ?? undefined,
    });

    res.json({
      user: googleUser,
      telegramChatId: matchedUserChatId ?? req.requestedChatId ?? null,
      drive: {
        rootFolderName: structure.rootFolderName,
        initialized: structure.initialized,
        rootFolderId: structure.rootFolderId,
        hasDbFile: Boolean(structure.dbFile),
        dbFileId: structure.dbFile?.id ?? null,
        missingFoldersCount: structure.missingFolders.length,
      },
      admin: {
        isAdmin,
        roleCode: adminRole,
        permissions,
      },
      dbRevision,
    });
  } catch (err) {
    next(err);
  }
});

authRoutes.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

authRoutes.post('/telegram/verify', (req, res, next) => {
  try {
    const rawInitData =
      typeof req.body?.initData === 'string' && req.body.initData.trim()
        ? req.body.initData
        : typeof req.headers['x-telegram-init-data'] === 'string'
          ? req.headers['x-telegram-init-data']
          : '';
    const rawBot = req.body?.bot;
    if (rawBot !== undefined && rawBot !== 'customer' && rawBot !== 'admin') {
      throw new ValidationError('bot turi noto‘g‘ri (faqat customer yoki admin).');
    }
    const botType: 'customer' | 'admin' = rawBot === 'admin' ? 'admin' : 'customer';
    const botToken =
      botType === 'admin'
        ? envService.getAdminBotToken()
        : envService.getCustomerBotToken();

    if (!rawInitData) {
      throw new ValidationError('initData is required');
    }
    if (!botToken) {
      res.status(503).json({
        verified: false,
        error: {
          code: 'BOT_TOKEN_NOT_CONFIGURED',
          message: `${botType === 'admin' ? 'ADMIN_BOT_TOKEN' : 'CUSTOMER_BOT_TOKEN'} is not configured on the server.`,
        },
      });
      return;
    }

    const verified = verifyTelegramInitData(rawInitData, botToken);

    if (req.body?.expectedChatId !== undefined && req.body?.expectedChatId !== null && req.body?.expectedChatId !== '') {
      const expectedChatId = parseNumericChatId(req.body.expectedChatId);
      if (!expectedChatId) {
        throw new ValidationError('expectedChatId formati noto‘g‘ri.');
      }
      if (verified.user.id !== expectedChatId) {
        throw new ForbiddenError('Telegram initData foydalanuvchisi va URL Chat ID mos emas.');
      }
    }

    customerDirectory.recordTelegramUser(verified.user);
    createOrUpdateSession(req, res, {
      telegramUser: verified.user,
      telegramChatId: verified.user.id,
    });

    const isAllowedAdmin =
      botType === 'admin'
        ? isChatIdAllowedAdmin(verified.user.id).allowed
        : false;

    res.json({
      verified: true,
      chatId: verified.user.id,
      user: verified.user,
      authDate: verified.authDate,
      isAllowedAdmin,
    });
  } catch (err) {
    next(err);
  }
});

authRoutes.post('/telegram/chat-session', (req, res, next) => {
  try {
    const chatId = parseNumericChatId(req.body?.chatId);
    if (!chatId) {
      throw new ValidationError('To‘g‘ri Telegram Chat ID kiriting (5–20 ta raqam).');
    }

    createOrUpdateSession(req, res, {
      telegramChatId: chatId,
    });

    const knownProfile = customerDirectory.getProfile(chatId);
    res.json({
      ok: true,
      chatId,
      profile: knownProfile,
    });
  } catch (err) {
    next(err);
  }
});

authRoutes.get('/telegram/me', (req, res) => {
  const sess = getSessionFromRequest(req);
  if (!sess?.telegramUser && !sess?.telegramChatId) {
    res.json({ authenticated: false, chatId: null, user: null });
    return;
  }
  const chatId = sess.telegramChatId ?? sess.telegramUser?.id ?? null;
  res.json({
    authenticated: true,
    chatId,
    user: sess.telegramUser ?? null,
    profile: chatId ? customerDirectory.getProfile(chatId) : null,
  });
});
