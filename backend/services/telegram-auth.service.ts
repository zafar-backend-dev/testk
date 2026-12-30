import crypto from 'node:crypto';
import { UnauthorizedError } from '../repositories/errors.ts';

export interface VerifiedTelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

export interface VerifiedInitData {
  user: VerifiedTelegramUser;
  authDate: number;
  queryId?: string;
  startParam?: string;
}

const DEFAULT_MAX_AGE_SECONDS = 86400; // 24 hours

/**
 * Verifies Telegram Mini App `window.Telegram.WebApp.initData` using HMAC-SHA256
 * strictly per https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = DEFAULT_MAX_AGE_SECONDS,
): VerifiedInitData {
  if (!initData || !initData.trim()) {
    throw new UnauthorizedError('Telegram initData is missing');
  }
  if (!botToken || !botToken.trim()) {
    throw new UnauthorizedError('Bot token is not configured on the server');
  }

  const params = new URLSearchParams(initData);
  const receivedHash = params.get('hash');
  if (!receivedHash || !/^[a-fA-F0-9]{64}$/.test(receivedHash)) {
    throw new UnauthorizedError('Telegram initData hash is missing or malformed');
  }

  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const expectedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  const a = Buffer.from(receivedHash.toLowerCase(), 'hex');
  const b = Buffer.from(expectedHash.toLowerCase(), 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new UnauthorizedError('Telegram initData signature verification failed');
  }

  const authDateRaw = Number(params.get('auth_date'));
  if (!Number.isFinite(authDateRaw) || authDateRaw <= 0) {
    throw new UnauthorizedError('Telegram initData auth_date is invalid');
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (nowSeconds - authDateRaw > maxAgeSeconds) {
    throw new UnauthorizedError('Telegram initData has expired');
  }
  if (authDateRaw > nowSeconds + 300) {
    throw new UnauthorizedError('Telegram initData auth_date is in the future');
  }

  const userJson = params.get('user');
  if (!userJson) {
    throw new UnauthorizedError('Telegram initData user payload is missing');
  }

  let user: VerifiedTelegramUser;
  try {
    user = JSON.parse(userJson) as VerifiedTelegramUser;
  } catch {
    throw new UnauthorizedError('Telegram initData user JSON is malformed');
  }

  if (typeof user.id !== 'number' || !Number.isSafeInteger(user.id) || user.id <= 0) {
    throw new UnauthorizedError('Telegram initData user id is invalid');
  }

  return {
    user,
    authDate: authDateRaw,
    queryId: params.get('query_id') ?? undefined,
    startParam: params.get('start_param') ?? undefined,
  };
}
