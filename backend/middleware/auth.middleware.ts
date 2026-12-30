import type { NextFunction, Request, Response } from 'express';
import { GoogleDriveService, type DriveAboutResponse } from '../services/google-drive.service.ts';
import { envService } from '../services/env.service.ts';
import { verifyTelegramInitData, type VerifiedTelegramUser } from '../services/telegram-auth.service.ts';
import {
  getSessionFromRequest,
  isValidCsrfRequest,
} from '../services/session.service.ts';
import { ForbiddenError, UnauthorizedError } from '../repositories/errors.ts';

export interface AuthenticatedRequest extends Request {
  driveAccessToken?: string;
  driveService?: GoogleDriveService;
  googleUser?: {
    email: string;
    displayName: string;
    photoLink?: string;
    storageQuota?: DriveAboutResponse['storageQuota'];
  };
  telegramUser?: VerifiedTelegramUser;
  telegramChatId?: number;
  requestedChatId?: number;
  authViaCookie?: boolean;
  adminContext?: {
    adminId: string;
    email: string;
    roleCode: string;
    isOwner: boolean;
    permissions: string[];
  };
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export function parseNumericChatId(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw !== 0) {
    return raw;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^-?\d{5,20}$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isSafeInteger(n) && n !== 0) return n;
    }
  }
  return undefined;
}

export function attachRequestedChatId(req: AuthenticatedRequest): void {
  const fromHeader = parseNumericChatId(req.headers['x-telegram-chat-id']);
  const fromQuery = parseNumericChatId(req.query.chatId ?? req.query.chat_id);
  req.requestedChatId = fromHeader ?? fromQuery;
}

export async function requireGoogleDriveAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    attachRequestedChatId(req);
    const bearer = extractBearerToken(req);

    if (bearer) {
      const drive = new GoogleDriveService(bearer);
      const about = await drive.getAbout();
      const email = about.user?.emailAddress?.trim().toLowerCase();
      if (!email) {
        throw new UnauthorizedError('Unable to verify Google account email from Drive API.');
      }

      req.driveAccessToken = bearer;
      req.driveService = drive;
      req.googleUser = {
        email,
        displayName: about.user?.displayName || email.split('@')[0],
        photoLink: about.user?.photoLink,
        storageQuota: about.storageQuota,
      };

      const existingSess = getSessionFromRequest(req);
      if (existingSess?.telegramUser) {
        req.telegramUser = existingSess.telegramUser;
        req.telegramChatId = existingSess.telegramChatId;
      }
      next();
      return;
    }

    // Fallback to verified HttpOnly server session cookie (persists across page refresh!)
    const session = getSessionFromRequest(req);
    if (session?.driveAccessToken && session.googleUser) {
      if (!isValidCsrfRequest(req)) {
        throw new ForbiddenError('CSRF verification failed for cookie-authenticated request.');
      }
      req.authViaCookie = true;
      req.driveAccessToken = session.driveAccessToken;
      req.driveService = new GoogleDriveService(session.driveAccessToken);
      req.googleUser = session.googleUser;
      req.telegramUser = session.telegramUser;
      req.telegramChatId = session.telegramChatId;
      next();
      return;
    }

    throw new UnauthorizedError('Google Drive authentication is required.');
  } catch (err) {
    next(err);
  }
}

export async function requireTelegramCustomerAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    attachRequestedChatId(req);
    const initData = req.headers['x-telegram-init-data'];
    const botToken = envService.getCustomerBotToken();

    if (typeof initData === 'string' && initData.trim().length > 0) {
      if (!botToken) {
        throw new UnauthorizedError('CUSTOMER_BOT_TOKEN is not configured to verify initData.');
      }
      const verified = verifyTelegramInitData(initData, botToken);
      req.telegramUser = verified.user;
      req.telegramChatId = verified.user.id;

      // Attach server Drive session if present
      const session = getSessionFromRequest(req);
      if (session?.driveAccessToken && session.googleUser) {
        req.driveAccessToken = session.driveAccessToken;
        req.driveService = new GoogleDriveService(session.driveAccessToken);
        req.googleUser = session.googleUser;
      }
      next();
      return;
    }

    // Check Bearer token (Google Sign-In)
    const bearer = extractBearerToken(req);
    if (bearer) {
      const drive = new GoogleDriveService(bearer);
      const about = await drive.getAbout();
      const email = about.user?.emailAddress?.trim().toLowerCase();
      if (!email) {
        throw new UnauthorizedError('Unable to verify caller identity.');
      }
      req.driveAccessToken = bearer;
      req.driveService = drive;
      req.googleUser = {
        email,
        displayName: about.user?.displayName || email.split('@')[0],
        photoLink: about.user?.photoLink,
        storageQuota: about.storageQuota,
      };
      const sess = getSessionFromRequest(req);
      if (sess?.telegramChatId) {
        req.telegramChatId = sess.telegramChatId;
        req.telegramUser = sess.telegramUser;
      }
      next();
      return;
    }

    // Check HttpOnly session cookie (supports refresh for Google, Telegram initData, and chatId-only Customer WebApp!)
    const session = getSessionFromRequest(req);
    if (session && (session.driveAccessToken || session.telegramUser || session.telegramChatId)) {
      if (!isValidCsrfRequest(req)) {
        throw new ForbiddenError('CSRF verification failed for cookie-authenticated request.');
      }
      req.authViaCookie = true;
      if (session.driveAccessToken && session.googleUser) {
        req.driveAccessToken = session.driveAccessToken;
        req.driveService = new GoogleDriveService(session.driveAccessToken);
        req.googleUser = session.googleUser;
      }
      if (session.telegramUser) {
        req.telegramUser = session.telegramUser;
        req.telegramChatId = session.telegramUser.id;
      } else if (session.telegramChatId) {
        req.telegramChatId = session.telegramChatId;
      }
      next();
      return;
    }

    // Allow read-only Customer WebApp workspace lookup by URL/header chatId without Google login
    if (req.method === 'GET' && req.requestedChatId) {
      next();
      return;
    }

    throw new UnauthorizedError('Telegram Chat ID yoki initData talab qilinadi.');
  } catch (err) {
    next(err);
  }
}
