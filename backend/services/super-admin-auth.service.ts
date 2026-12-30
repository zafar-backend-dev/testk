import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, TooManyRequestsError, UnauthorizedError, ValidationError } from '../repositories/errors.ts';
import { envService } from './env.service.ts';
import {
  buildPublicOriginFromUrls,
  TelegramApiClient,
} from '../../telegram-bots/shared/telegram-api.ts';

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_COOLDOWN_MS = 30 * 1000; // 30 seconds between requests
const OTP_MAX_ATTEMPTS = 5;
const SUPER_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

interface PendingOneTimeKey {
  uid: string;
  email: string;
  keyHashHex: string;
  expiresAt: number;
  attempts: number;
}

interface SuperAdminSession {
  tokenHashHex: string;
  uid: string;
  email: string;
  createdAt: number;
  expiresAt: number;
}

const pendingKeys = new Map<string, PendingOneTimeKey>();
const lastRequestAt = new Map<string, number>();
const activeSessions = new Map<string, SuperAdminSession>();

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateReadableOneTimeKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(12);
  let out = '';
  for (let i = 0; i < 12; i++) {
    if (i > 0 && i % 4 === 0) out += '-';
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `SA-${out}`;
}

function pruneExpired(): void {
  const now = Date.now();
  for (const [uid, entry] of pendingKeys.entries()) {
    if (entry.expiresAt <= now) pendingKeys.delete(uid);
  }
  for (const [hash, sess] of activeSessions.entries()) {
    if (sess.expiresAt <= now) activeSessions.delete(hash);
  }
}

export function getSuperAdminDeliveryStatus(): {
  telegramBotReady: boolean;
  superAdminChatIdConfigured: boolean;
  adminTelegramIdsCount: number;
  deliveryMode: 'telegram' | 'preview_fallback';
} {
  const token = envService.getSuperAdminBotToken();
  const chatId = envService.getSuperAdminChatId();
  const ready = Boolean(token && chatId);
  return {
    telegramBotReady: Boolean(token),
    superAdminChatIdConfigured: Boolean(chatId),
    adminTelegramIdsCount: chatId ? 1 : 0,
    deliveryMode: ready ? 'telegram' : 'preview_fallback',
  };
}

export async function issueOneTimeKey(
  uid: string,
  email: string,
): Promise<{
  deliveredVia: 'telegram' | 'inline_setup';
  expiresInSeconds: number;
  previewKey?: string;
  sentToCount?: number;
}> {
  pruneExpired();
  const now = Date.now();
  const prev = lastRequestAt.get(uid) ?? 0;
  const elapsed = now - prev;
  if (elapsed < OTP_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000);
    throw new TooManyRequestsError(
      `Yangi bir martalik kalit so‘rash uchun ${waitSec} soniya kuting.`,
    );
  }

  // Optional static env check: if SUPER_ADMIN_API_KEY is explicitly set, we still issue a fresh one-time key
  const plainKey = generateReadableOneTimeKey();
  const keyHashHex = sha256Hex(plainKey);

  pendingKeys.set(uid, {
    uid,
    email,
    keyHashHex,
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
  });
  lastRequestAt.set(uid, now);

  const botToken = envService.getSuperAdminBotToken();
  const superAdminChatId = envService.getSuperAdminChatId();

  if (botToken && superAdminChatId) {
    const client = new TelegramApiClient(botToken);
    const msg = [
      '<b>Super Admin — Bir martalik kalit</b>',
      '',
      `Kalit: <code>${plainKey}</code>`,
      `Hisob: <code>${email}</code>`,
      'Amal qilish muddati: <b>5 daqiqa</b> (faqat 1 marta ishlaydi).',
      '',
      '<i>Agar bu so‘rovni siz yubormagan bo‘lsangiz, kalitni hech kimga bermang.</i>',
    ].join('\n');

    const publicOrigin = buildPublicOriginFromUrls(
      envService.getAdminWebAppUrl(),
      envService.getCustomerWebAppUrl(),
    );
    const superAdminReplyMarkup = publicOrigin
      ? {
          inline_keyboard: [
            [
              {
                text: 'Super Admin panelni ochish',
                web_app: { url: `${publicOrigin}/super-admin` },
              },
            ],
          ],
        }
      : undefined;

    try {
      if (publicOrigin) {
        await client
          .setChatMenuButton(`${publicOrigin}/super-admin`, 'Super Admin', Number(superAdminChatId))
          .catch(() => {});
      }
      await client.sendMessage(superAdminChatId, msg, superAdminReplyMarkup);
    } catch (err) {
      pendingKeys.delete(uid);
      lastRequestAt.delete(uid);
      const detail = err instanceof Error ? err.message : '';
      throw new ValidationError(
        detail.toLowerCase().includes('chat not found') || detail.toLowerCase().includes('blocked')
          ? 'Super Admin botiga xabar yuborilmadi. Avval Telegramda Super Admin botingizni ochib /start bosing va qayta urinib ko‘ring.'
          : `Super Admin botiga bir martalik kalit yuborishda xatolik: ${detail || 'Telegram API xatosi'}`,
      );
    }

    return {
      deliveredVia: 'telegram',
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      sentToCount: 1,
    };
  }

  // First-time setup fallback ONLY when the 3rd Super Admin Bot is not configured yet
  return {
    deliveredVia: 'inline_setup',
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    previewKey: plainKey,
  };
}

export function verifyOneTimeKey(
  uid: string,
  email: string,
  rawKey: string,
): { sessionToken: string; expiresAt: string } {
  pruneExpired();
  const record = pendingKeys.get(uid);
  if (!record || record.email !== email) {
    throw new UnauthorizedError(
      'Faol bir martalik kalit topilmadi. Avval yangi kalit so‘rang.',
    );
  }
  if (record.expiresAt <= Date.now()) {
    pendingKeys.delete(uid);
    throw new UnauthorizedError('Bir martalik kalit muddati tugagan. Yangi kalit so‘rang.');
  }

  const normalized = rawKey.trim().toUpperCase();
  if (!normalized || normalized.length < 8 || normalized.length > 64) {
    throw new ValidationError('Kalit formati noto‘g‘ri.');
  }

  const candidateHash = sha256Hex(normalized);
  if (!safeEqualHex(candidateHash, record.keyHashHex)) {
    record.attempts += 1;
    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      pendingKeys.delete(uid);
      throw new ForbiddenError(
        'Ko‘p noto‘g‘ri urinish sababli kalit bekor qilindi. Yangi kalit so‘rang.',
      );
    }
    throw new UnauthorizedError(
      `Bir martalik kalit noto‘g‘ri (${OTP_MAX_ATTEMPTS - record.attempts} ta urinish qoldi).`,
    );
  }

  // Single-use: burn key immediately upon valid match
  pendingKeys.delete(uid);

  const sessionToken = crypto.randomBytes(32).toString('base64url');
  const tokenHashHex = sha256Hex(sessionToken);
  const now = Date.now();
  const expiresAt = now + SUPER_SESSION_TTL_MS;

  activeSessions.set(tokenHashHex, {
    tokenHashHex,
    uid,
    email,
    createdAt: now,
    expiresAt,
  });

  return {
    sessionToken,
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

export function validateSuperAdminToken(
  token: string | undefined | null,
  expectedUid?: string,
): SuperAdminSession | null {
  pruneExpired();
  if (!token || token.trim().length < 20) return null;
  const hash = sha256Hex(token.trim());
  const session = activeSessions.get(hash);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    activeSessions.delete(hash);
    return null;
  }
  if (expectedUid && session.uid !== expectedUid) {
    return null;
  }
  return session;
}

export function revokeSuperAdminToken(token: string | undefined | null): void {
  if (!token) return;
  const hash = sha256Hex(token.trim());
  activeSessions.delete(hash);
}

export function requireSuperAdminSession(
  req: Request & { firebaseUser?: { uid: string } },
  _res: Response,
  next: NextFunction,
): void {
  const raw = req.headers['x-super-admin-key'];
  const token = typeof raw === 'string' ? raw : null;
  const sess = validateSuperAdminToken(token, req.firebaseUser?.uid);
  if (!sess) {
    next(
      new ForbiddenError(
        'Super Admin bir martalik kalit sessiyasi talab qilinadi. /super-admin orqali tasdiqlang.',
      ),
    );
    return;
  }
  next();
}
