import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { envService } from '../../services/env.service.ts';
import { verifyFirebaseIdToken } from '../../services/firebase-token.service.ts';
import { getSessionFromRequest, isValidCsrfRequest } from '../../services/session.service.ts';
import { verifyTelegramInitData } from '../../services/telegram-auth.service.ts';
import { TelegramApiClient } from '../../../telegram-bots/shared/telegram-api.ts';
import { ForbiddenError, UnauthorizedError, ValidationError } from '../../repositories/errors.ts';
import { isChatIdAllowedAdmin } from '../../services/telegram-profile.service.ts';
import type { MediaAssetRef } from '../../types/database.types.ts';

export const uploadRoutes = Router();

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'application/pdf',
]);

// Telegram Bot API getFile download limit is 20 MB
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new ValidationError(`Qo‘llab-quvvatlanmaydigan fayl turi: ${file.mimetype}`));
      return;
    }
    cb(null, true);
  },
});

function sanitizeFileName(raw: string): string {
  const base = raw.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.+/g, '.').slice(0, 100);
  return base || `asset_${Date.now()}`;
}

async function requireUploadCaller(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      await verifyFirebaseIdToken(token);
      next();
      return;
    }

    const initData = req.headers['x-telegram-init-data'];
    const botToken = envService.getCustomerBotToken();
    if (typeof initData === 'string' && initData.trim().length > 0 && botToken) {
      verifyTelegramInitData(initData, botToken);
      next();
      return;
    }

    const session = getSessionFromRequest(req);
    if (session && (session.telegramChatId || session.telegramUser || session.googleUser)) {
      if (!isValidCsrfRequest(req)) {
        throw new ForbiddenError('CSRF tekshiruvi muvaffaqiyatsiz tugadi.');
      }
      next();
      return;
    }

    const adminChatIdRaw = req.headers['x-admin-chat-id'];
    if (typeof adminChatIdRaw === 'string' && /^\d{5,20}$/.test(adminChatIdRaw.trim())) {
      const access = isChatIdAllowedAdmin(Number(adminChatIdRaw.trim()));
      if (access.allowed) {
        next();
        return;
      }
    }

    throw new UnauthorizedError('Fayl yuklash uchun tizimga kiring.');
  } catch (err) {
    next(err);
  }
}

uploadRoutes.post(
  '/',
  requireUploadCaller,
  upload.single('file'),
  async (req, res, next) => {
    try {
      const file = req.file;
      if (!file) {
        throw new ValidationError('Multipart "file" maydoni talab qilinadi.');
      }

      const rawFolder = typeof req.body?.folder === 'string' ? req.body.folder : 'images';
      const folder: MediaAssetRef['folder'] =
        rawFolder === 'videos'
          ? 'videos'
          : rawFolder === 'advertisements'
            ? 'advertisements'
            : 'images';

      const botToken = envService.getCustomerBotToken() ?? envService.getAdminBotToken();
      if (!botToken) {
        throw new ValidationError(
          'Telegram bot tokeni sozlanmagan. Admin Panel → Sozlamalar bo‘limida Customer yoki Admin Bot tokenini kiriting.',
        );
      }

      const storageChannelId = envService.getStorageChannelId();
      if (!storageChannelId) {
        throw new ValidationError(
          'Media Storage Channel ID sozlanmagan. Yopiq Telegram kanal oching, botni admin qiling va Admin Panel → Sozlamalar bo‘limida kanal ID sini (-100...) saqlang.',
        );
      }

      const safeName = `${Date.now()}_${sanitizeFileName(file.originalname)}`;
      const client = new TelegramApiClient(botToken);
      const uploaded = await client.uploadMediaToChannel({
        chatId: storageChannelId,
        buffer: file.buffer,
        fileName: safeName,
        mimeType: file.mimetype,
        caption: `[AD Platform] ${folder}/${safeName}`,
      });

      const mediaUrl = `/api/media/${encodeURIComponent(uploaded.fileId)}`;

      res.status(201).json({
        asset: {
          telegramFileId: uploaded.fileId,
          telegramMessageId: uploaded.messageId,
          mediaUrl,
          fileName: safeName,
          mimeType: file.mimetype,
          sizeBytes: uploaded.fileSize,
          folder,
          uploadedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);
