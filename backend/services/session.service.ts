import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { DriveAboutResponse } from './google-drive.service.ts';
import type { VerifiedTelegramUser } from './telegram-auth.service.ts';

export const SESSION_COOKIE_NAME = 'adp_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface ServerSession {
  id: string;
  driveAccessToken?: string;
  googleUser?: {
    email: string;
    displayName: string;
    photoLink?: string;
    storageQuota?: DriveAboutResponse['storageQuota'];
  };
  telegramUser?: VerifiedTelegramUser;
  telegramChatId?: number;
  createdAt: number;
  expiresAt: number;
}

const sessions = new Map<string, ServerSession>();

function pruneExpired(): void {
  const now = Date.now();
  for (const [id, sess] of sessions.entries()) {
    if (sess.expiresAt <= now) {
      sessions.delete(id);
    }
  }
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] ?? '').toLowerCase();
  return req.secure || proto.includes('https');
}

export function setSessionCookie(req: Request, res: Response, sessionId: string): void {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAge}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function getSessionFromRequest(req: Request): ServerSession | null {
  pruneExpired();
  const cookies = parseCookies(req);
  const sid = cookies[SESSION_COOKIE_NAME];
  if (!sid) return null;
  const session = sessions.get(sid);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(sid);
    return null;
  }
  // Sliding expiration refresh
  session.expiresAt = Date.now() + SESSION_TTL_MS;
  return session;
}

export function createOrUpdateSession(
  req: Request,
  res: Response,
  patch: Omit<ServerSession, 'id' | 'createdAt' | 'expiresAt'>,
): ServerSession {
  pruneExpired();
  const existing = getSessionFromRequest(req);
  const now = Date.now();

  if (existing) {
    if (patch.driveAccessToken !== undefined) {
      existing.driveAccessToken = patch.driveAccessToken;
    }
    if (patch.googleUser !== undefined) {
      existing.googleUser = patch.googleUser;
    }
    if (patch.telegramUser !== undefined) {
      existing.telegramUser = patch.telegramUser;
    }
    if (patch.telegramChatId !== undefined) {
      existing.telegramChatId = patch.telegramChatId;
    }
    existing.expiresAt = now + SESSION_TTL_MS;
    setSessionCookie(req, res, existing.id);
    return existing;
  }

  const id = crypto.randomBytes(32).toString('base64url');
  const session: ServerSession = {
    id,
    ...patch,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(id, session);
  setSessionCookie(req, res, id);
  return session;
}

export function destroySession(req: Request, res: Response): void {
  const cookies = parseCookies(req);
  const sid = cookies[SESSION_COOKIE_NAME];
  if (sid) {
    sessions.delete(sid);
  }
  clearSessionCookie(req, res);
}

/**
 * CSRF protection for cookie-authenticated state-changing requests.
 */
export function isValidCsrfRequest(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  const requestedWith = req.headers['x-requested-with'];
  if (typeof requestedWith === 'string' && requestedWith === 'ADPlatform') {
    return true;
  }
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
    .split(',')[0]
    .trim();
  if (typeof origin === 'string' && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}
