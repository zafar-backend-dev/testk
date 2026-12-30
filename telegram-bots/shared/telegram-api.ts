export interface TelegramInlineButton {
  text: string;
  url?: string;
  callback_data?: string;
  web_app?: { url: string };
}

export interface TelegramReplyButton {
  text: string;
  request_contact?: boolean;
  request_location?: boolean;
  web_app?: { url: string };
}

export interface TelegramReplyKeyboardMarkup {
  keyboard: TelegramReplyButton[][];
  resize_keyboard?: boolean;
  one_time_keyboard?: boolean;
  is_persistent?: boolean;
  input_field_placeholder?: string;
}

export interface TelegramRemoveKeyboardMarkup {
  remove_keyboard: true;
}

export type TelegramReplyMarkup =
  | TelegramReplyKeyboardMarkup
  | TelegramRemoveKeyboardMarkup
  | { inline_keyboard: TelegramInlineButton[][] };

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from?: {
      id: number;
      is_bot?: boolean;
      first_name: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    };
    chat: {
      id: number;
      type: 'private' | 'group' | 'supergroup' | 'channel';
    };
    text?: string;
    date: number;
  };
  callback_query?: {
    id: string;
    from: {
      id: number;
      first_name: string;
      username?: string;
    };
    data?: string;
    message?: {
      chat: { id: number };
      message_id: number;
    };
  };
}

export function isPrivateOrLocalUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return true;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-')
    );
  } catch {
    return true;
  }
}

export function resolvePublicWebAppUrl(
  configuredUrl: string | null,
  publicOrigin: string | null | undefined,
  pathSuffix: string,
): string | null {
  if (configuredUrl && !isPrivateOrLocalUrl(configuredUrl)) {
    return configuredUrl.replace(/\/$/, '');
  }
  if (publicOrigin && !isPrivateOrLocalUrl(publicOrigin)) {
    return `${publicOrigin.replace(/\/$/, '')}${pathSuffix}`;
  }
  return configuredUrl;
}

export function buildWebAppUrlWithChatId(
  baseUrl: string | null,
  chatId: number,
  format: 'query' | 'path' = 'query',
  options?: {
    pathSuffix?: string;
    queryParams?: Record<string, string>;
  },
): string | null {
  if (!baseUrl || !baseUrl.startsWith('https://')) return null;
  try {
    const url = new URL(baseUrl);
    if (format === 'path') {
      const cleanedPath = url.pathname.replace(/\/+$/, '').replace(/\/-?\d{5,20}(?:\/.*)?$/, '');
      const extraSuffix = options?.pathSuffix
        ? `/${options.pathSuffix.replace(/^\/+/, '').replace(/\/+$/, '')}`
        : '';
      url.pathname = `${cleanedPath}/${chatId}${extraSuffix}`;
      url.searchParams.delete('chatId');
    } else {
      url.searchParams.set('chatId', String(chatId));
    }
    if (options?.queryParams) {
      for (const [k, v] of Object.entries(options.queryParams)) {
        if (k !== 'tgWebAppData' && k !== 'initData') {
          url.searchParams.set(k, v);
        }
      }
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function buildPublicOriginFromUrls(...candidates: Array<string | null | undefined>): string | null {
  for (const raw of candidates) {
    if (!raw || isPrivateOrLocalUrl(raw)) continue;
    try {
      return new URL(raw).origin;
    } catch {
      // Skip invalid URL
    }
  }
  return null;
}

export class TelegramApiClient {
  private readonly baseUrl: string;

  constructor(token: string) {
    this.baseUrl = `https://api.telegram.org/bot${token}`;
  }

  private async call<T>(method: string, payload?: Record<string, unknown>): Promise<T> {
    const res = await fetch(`${this.baseUrl}/${method}`, {
      method: payload ? 'POST' : 'GET',
      headers: payload ? { 'Content-Type': 'application/json' } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
    if (!res.ok || !data.ok) {
      throw new Error(data.description || `Telegram API ${method} failed (${res.status})`);
    }
    return data.result as T;
  }

  async getMe(): Promise<{ id: number; username?: string; first_name: string }> {
    return this.call('getMe');
  }

  async getWebhookInfo(): Promise<{
    url: string;
    has_custom_certificate: boolean;
    pending_update_count: number;
    last_error_message?: string;
  }> {
    return this.call('getWebhookInfo');
  }

  async setWebhook(url: string, secretToken: string): Promise<boolean> {
    return this.call('setWebhook', {
      url,
      secret_token: secretToken,
      allowed_updates: ['message', 'callback_query'],
    });
  }

  async setChatMenuButton(
    webAppUrl: string,
    text: string,
    chatId?: number,
  ): Promise<boolean> {
    return this.call('setChatMenuButton', {
      ...(chatId !== undefined ? { chat_id: chatId } : {}),
      menu_button: {
        type: 'web_app',
        text,
        web_app: { url: webAppUrl },
      },
    });
  }

  async sendMessage(
    chatId: number,
    text: string,
    replyMarkup?: TelegramReplyMarkup,
  ): Promise<void> {
    await this.call('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: replyMarkup,
    });
  }

  async answerCallbackQuery(callbackQueryId: string, text?: string): Promise<void> {
    await this.call('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text,
    });
  }

  async getFileInfo(fileId: string): Promise<{
    file_id: string;
    file_unique_id?: string;
    file_size?: number;
    file_path?: string;
  }> {
    return this.call('getFile', { file_id: fileId });
  }

  async sendMessageWithResult(
    chatId: number | string,
    text: string,
    replyMarkup?: TelegramReplyMarkup,
  ): Promise<{ message_id: number }> {
    return this.call('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: replyMarkup,
    });
  }

  async sendPhotoByFileId(
    chatId: number | string,
    fileId: string,
    caption?: string,
    replyMarkup?: TelegramReplyMarkup,
  ): Promise<{ message_id: number }> {
    return this.call('sendPhoto', {
      chat_id: chatId,
      photo: fileId,
      ...(caption ? { caption: caption.slice(0, 1024), parse_mode: 'HTML' } : {}),
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  async sendVideoByFileId(
    chatId: number | string,
    fileId: string,
    caption?: string,
    replyMarkup?: TelegramReplyMarkup,
  ): Promise<{ message_id: number }> {
    return this.call('sendVideo', {
      chat_id: chatId,
      video: fileId,
      ...(caption ? { caption: caption.slice(0, 1024), parse_mode: 'HTML' } : {}),
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  async sendDocumentByFileId(
    chatId: number | string,
    fileId: string,
    caption?: string,
    replyMarkup?: TelegramReplyMarkup,
  ): Promise<{ message_id: number }> {
    return this.call('sendDocument', {
      chat_id: chatId,
      document: fileId,
      ...(caption ? { caption: caption.slice(0, 1024), parse_mode: 'HTML' } : {}),
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  async getChatMemberCount(chatId: number | string): Promise<number> {
    return this.call('getChatMemberCount', { chat_id: chatId });
  }

  async getChatMember(
    chatId: number | string,
    userId: number,
  ): Promise<{
    status: string;
    can_post_messages?: boolean;
    can_edit_messages?: boolean;
    can_delete_messages?: boolean;
    can_manage_chat?: boolean;
  }> {
    return this.call('getChatMember', { chat_id: chatId, user_id: userId });
  }

  async getChat(chatId: number | string): Promise<{
    id: number;
    type: string;
    first_name?: string;
    last_name?: string;
    username?: string;
    title?: string;
    bio?: string;
    description?: string;
    invite_link?: string;
    has_private_forwards?: boolean;
    photo?: {
      small_file_id: string;
      big_file_id: string;
    };
  }> {
    return this.call('getChat', { chat_id: chatId });
  }

  async getUserProfilePhotos(
    userId: number,
    limit = 1,
  ): Promise<{
    total_count: number;
    photos: Array<Array<{ file_id: string; width: number; height: number; file_size?: number }>>;
  }> {
    return this.call('getUserProfilePhotos', { user_id: userId, limit });
  }

  async uploadMediaToChannel(params: {
    chatId: string;
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    caption?: string;
  }): Promise<{ fileId: string; messageId: number; fileSize: number }> {
    const isPhoto =
      (params.mimeType === 'image/jpeg' ||
        params.mimeType === 'image/png' ||
        params.mimeType === 'image/webp') &&
      params.buffer.byteLength <= 10 * 1024 * 1024;
    const isVideo =
      (params.mimeType === 'video/mp4' || params.mimeType === 'video/webm') &&
      params.buffer.byteLength <= 50 * 1024 * 1024;

    const method = isPhoto ? 'sendPhoto' : isVideo ? 'sendVideo' : 'sendDocument';
    const fieldName = isPhoto ? 'photo' : isVideo ? 'video' : 'document';

    const form = new FormData();
    form.append('chat_id', params.chatId);
    if (params.caption) {
      form.append('caption', params.caption.slice(0, 900));
    }
    const blob = new Blob([new Uint8Array(params.buffer)], { type: params.mimeType });
    form.append(fieldName, blob, params.fileName);

    const res = await fetch(`${this.baseUrl}/${method}`, {
      method: 'POST',
      body: form,
    });
    const data = (await res.json()) as {
      ok: boolean;
      description?: string;
      result?: {
        message_id: number;
        photo?: Array<{ file_id: string; file_size?: number }>;
        video?: { file_id: string; file_size?: number };
        document?: { file_id: string; file_size?: number };
        animation?: { file_id: string; file_size?: number };
      };
    };

    if (!res.ok || !data.ok || !data.result) {
      throw new Error(data.description || `Telegram ${method} failed (${res.status})`);
    }

    const msg = data.result;
    let fileId = '';
    let fileSize = params.buffer.byteLength;

    if (msg.photo && msg.photo.length > 0) {
      const largest = msg.photo[msg.photo.length - 1];
      fileId = largest.file_id;
      fileSize = largest.file_size ?? fileSize;
    } else if (msg.video?.file_id) {
      fileId = msg.video.file_id;
      fileSize = msg.video.file_size ?? fileSize;
    } else if (msg.animation?.file_id) {
      fileId = msg.animation.file_id;
      fileSize = msg.animation.file_size ?? fileSize;
    } else if (msg.document?.file_id) {
      fileId = msg.document.file_id;
      fileSize = msg.document.file_size ?? fileSize;
    }

    if (!fileId) {
      throw new Error('Telegram API file_id qaytarmadi.');
    }

    return {
      fileId,
      messageId: msg.message_id,
      fileSize,
    };
  }
}
