import crypto from 'node:crypto';
import { UnauthorizedError } from '../../backend/repositories/errors.ts';

export function verifyWebhookSecretHeader(
  receivedHeader: string | undefined,
  expectedSecret: string | null,
): void {
  if (!expectedSecret) {
    throw new UnauthorizedError(
      'Telegram webhook secret token is not configured on the server.',
    );
  }
  if (!receivedHeader) {
    throw new UnauthorizedError('Missing X-Telegram-Bot-Api-Secret-Token header.');
  }

  const a = Buffer.from(receivedHeader, 'utf8');
  const b = Buffer.from(expectedSecret, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new UnauthorizedError('Invalid Telegram webhook secret token.');
  }
}
