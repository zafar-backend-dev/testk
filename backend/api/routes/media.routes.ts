import { Router } from 'express';
import { envService } from '../../services/env.service.ts';
import { TelegramApiClient } from '../../../telegram-bots/shared/telegram-api.ts';
import { NotFoundError, ValidationError } from '../../repositories/errors.ts';

export const mediaRoutes = Router();

const SAFE_FILE_ID_REGEX = /^[A-Za-z0-9_-]{10,300}$/;

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  pdf: 'application/pdf',
};

function guessMimeType(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
  return EXT_TO_MIME[ext] ?? 'application/octet-stream';
}

mediaRoutes.get('/:fileId', async (req, res, next) => {
  try {
    const fileId = String(req.params.fileId ?? '').trim();
    if (!SAFE_FILE_ID_REGEX.test(fileId)) {
      throw new ValidationError('Noto‘g‘ri Telegram file_id formati.');
    }

    const token = envService.getCustomerBotToken() ?? envService.getAdminBotToken();
    if (!token) {
      throw new NotFoundError('Telegram bot tokeni sozlanmagan.');
    }

    const client = new TelegramApiClient(token);
    const info = await client.getFileInfo(fileId);
    if (!info.file_path) {
      throw new NotFoundError('Telegram fayl manzili topilmadi.');
    }

    const fileUrl = `https://api.telegram.org/file/bot${token}/${info.file_path}`;
    const upstream = await fetch(fileUrl);
    if (!upstream.ok) {
      throw new NotFoundError('Telegram serveridan faylni olib bo‘lmadi.');
    }

    const contentType =
      upstream.headers.get('content-type') || guessMimeType(info.file_path);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const arrayBuffer = await upstream.arrayBuffer();
    res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    next(err);
  }
});
