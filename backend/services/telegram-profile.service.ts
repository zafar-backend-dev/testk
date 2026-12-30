import crypto from 'node:crypto';
import { envService } from './env.service.ts';
import { customerDirectory } from './customer-directory.service.ts';
import { TelegramApiClient } from '../../telegram-bots/shared/telegram-api.ts';

export type AdminChatRole = 'super_admin' | 'admin';

export function createAvatarSignature(chatId: number): { exp: number; sig: string } {
  const exp = Math.floor(Date.now() / 1000) + 600; // 10 min
  const payload = `${chatId}.${exp}`;
  const sig = crypto
    .createHmac('sha256', envService.getSessionSecret())
    .update(payload)
    .digest('base64url');
  return { exp, sig };
}

export function verifyAvatarSignature(
  chatId: number,
  expRaw: string | undefined,
  sigRaw: string | undefined,
): boolean {
  if (!expRaw || !sigRaw) return false;
  const exp = Number(expRaw);
  if (!Number.isSafeInteger(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = crypto
    .createHmac('sha256', envService.getSessionSecret())
    .update(`${chatId}.${exp}`)
    .digest('base64url');
  const bufA = Buffer.from(sigRaw, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface TelegramUserDetails {
  chatId: number;
  foundOnTelegram: boolean;
  botSource: 'super_admin' | 'admin' | 'customer' | null;
  type: string;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  title: string | null;
  bio: string | null;
  languageCode: string | null;
  lastSeenAt: string | null;
  hasPhoto: boolean;
  avatarUrl: string | null;
  error: string | null;
}

export function getAllowedAdminChatIds(): {
  adminIds: number[];
  superAdminId: number | null;
  allAllowed: Array<{ chatId: number; role: AdminChatRole }>;
} {
  const superAdminId = envService.getSuperAdminChatId();
  const adminIds = Array.from(
    new Set(envService.getAdminAllowedTelegramIds().filter((id) => Number.isSafeInteger(id) && id > 0)),
  );

  const seen = new Set<number>();
  const allAllowed: Array<{ chatId: number; role: AdminChatRole }> = [];

  if (superAdminId && Number.isSafeInteger(superAdminId) && superAdminId > 0) {
    seen.add(superAdminId);
    allAllowed.push({ chatId: superAdminId, role: 'super_admin' });
  }
  for (const id of adminIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    allAllowed.push({ chatId: id, role: 'admin' });
  }

  return { adminIds, superAdminId, allAllowed };
}

export function isChatIdAllowedAdmin(chatId: number): {
  allowed: boolean;
  role: AdminChatRole | null;
} {
  if (!Number.isSafeInteger(chatId) || chatId <= 0) {
    return { allowed: false, role: null };
  }
  const { superAdminId, adminIds } = getAllowedAdminChatIds();
  if (superAdminId && chatId === superAdminId) {
    return { allowed: true, role: 'super_admin' };
  }
  if (adminIds.includes(chatId)) {
    return { allowed: true, role: 'admin' };
  }
  return { allowed: false, role: null };
}

function getConfiguredBotClients(): Array<{
  source: 'super_admin' | 'admin' | 'customer';
  token: string;
}> {
  const list: Array<{ source: 'super_admin' | 'admin' | 'customer'; token: string }> = [];
  const sa = envService.getSuperAdminBotToken();
  const ad = envService.getAdminBotToken();
  const cu = envService.getCustomerBotToken();
  if (sa) list.push({ source: 'super_admin', token: sa });
  if (ad) list.push({ source: 'admin', token: ad });
  if (cu) list.push({ source: 'customer', token: cu });
  return list;
}

export async function fetchTelegramUserDetails(chatId: number): Promise<TelegramUserDetails> {
  const local = customerDirectory.getProfile(chatId);
  const bots = getConfiguredBotClients();

  let lastError: string | null = null;
  for (const bot of bots) {
    try {
      const client = new TelegramApiClient(bot.token);
      const chat = await client.getChat(chatId);
      let hasPhoto = Boolean(chat.photo?.big_file_id || chat.photo?.small_file_id);
      if (!hasPhoto) {
        try {
          const photos = await client.getUserProfilePhotos(chatId, 1);
          hasPhoto = photos.total_count > 0;
        } catch {
          // Optional photo check
        }
      }
      const signed = hasPhoto ? createAvatarSignature(chatId) : null;
      return {
        chatId,
        foundOnTelegram: true,
        botSource: bot.source,
        type: chat.type || 'private',
        firstName: chat.first_name ?? local?.firstName ?? null,
        lastName: chat.last_name ?? local?.lastName ?? null,
        username: chat.username ?? local?.username ?? null,
        title: chat.title ?? null,
        bio: chat.bio ?? chat.description ?? null,
        languageCode: local?.languageCode ?? null,
        lastSeenAt: local?.lastSeenAt ?? null,
        hasPhoto,
        avatarUrl:
          hasPhoto && signed
            ? `/api/admin/access/avatar/${chatId}?exp=${signed.exp}&sig=${encodeURIComponent(signed.sig)}`
            : null,
        error: null,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Telegram API xatosi';
    }
  }

  return {
    chatId,
    foundOnTelegram: false,
    botSource: null,
    type: 'private',
    firstName: local?.firstName ?? null,
    lastName: local?.lastName ?? null,
    username: local?.username ?? null,
    title: null,
    bio: null,
    languageCode: local?.languageCode ?? null,
    lastSeenAt: local?.lastSeenAt ?? null,
    hasPhoto: false,
    avatarUrl: null,
    error: bots.length === 0 ? 'Hech qaysi Telegram bot tokeni sozlanmagan.' : lastError,
  };
}

export async function fetchTelegramAvatarBuffer(
  chatId: number,
): Promise<{ buffer: Buffer; contentType: string } | null> {
  const bots = getConfiguredBotClients();
  for (const bot of bots) {
    try {
      const client = new TelegramApiClient(bot.token);
      let fileId: string | null = null;
      try {
        const chat = await client.getChat(chatId);
        fileId = chat.photo?.big_file_id ?? chat.photo?.small_file_id ?? null;
      } catch {
        // Try photos fallback below
      }
      if (!fileId) {
        const photos = await client.getUserProfilePhotos(chatId, 1);
        const sizes = photos.photos?.[0];
        if (sizes && sizes.length > 0) {
          fileId = sizes[sizes.length - 1].file_id;
        }
      }
      if (!fileId) continue;

      const info = await client.getFileInfo(fileId);
      if (!info.file_path) continue;
      const upstream = await fetch(`https://api.telegram.org/file/bot${bot.token}/${info.file_path}`);
      if (!upstream.ok) continue;
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      const arr = await upstream.arrayBuffer();
      return { buffer: Buffer.from(arr), contentType };
    } catch {
      // Try next configured bot token
    }
  }
  return null;
}
