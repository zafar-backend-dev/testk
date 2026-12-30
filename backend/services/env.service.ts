import crypto from 'node:crypto';
import type { SystemSettingRecord } from '../types/database.types.ts';

const ephemeralSessionSecret = crypto.randomBytes(32).toString('hex');

export type SettingSource = 'db' | 'env' | 'admin_panel' | 'default' | 'unset';

export interface EnvConfigStatus {
  customerBotConfigured: boolean;
  adminBotConfigured: boolean;
  superAdminBotConfigured: boolean;
  superAdminChatIdConfigured: boolean;
  customerWebhookSecretConfigured: boolean;
  adminWebhookSecretConfigured: boolean;
  adminTelegramIdsCount: number;
  customerWebAppUrlConfigured: boolean;
  adminWebAppUrlConfigured: boolean;
  storageChannelConfigured: boolean;
  driveRootFolderName: string;
  adminAllowedEmailsCount: number;
  appUrl: string | null;
}

export interface SettingKeysMap {
  'telegram.customerBotToken': string;
  'telegram.adminBotToken': string;
  'telegram.superAdminBotToken': string;
  'telegram.superAdminChatId': string;
  'telegram.customerWebhookSecret': string;
  'telegram.adminWebhookSecret': string;
  'telegram.customerWebhookUrl': string;
  'telegram.adminWebhookUrl': string;
  'telegram.adminAllowedTelegramIds': string;
  'telegram.customerWebAppUrl': string;
  'telegram.adminWebAppUrl': string;
  'telegram.storageChannelId': string;
  'drive.rootFolderName': string;
  'security.adminAllowedEmails': string;
}

export type ManagedSettingKey = keyof SettingKeysMap;

export interface SettingFieldMetadata {
  key: ManagedSettingKey;
  envName: string;
  label: string;
  group: 'telegram' | 'drive' | 'security';
  isSecret: boolean;
  description: string;
}

export const MANAGED_SETTINGS_SCHEMA: readonly SettingFieldMetadata[] = [
  {
    key: 'telegram.customerBotToken',
    envName: 'CUSTOMER_BOT_TOKEN',
    label: 'Customer Bot Token',
    group: 'telegram',
    isSecret: true,
    description: '@BotFather dan mijozlar boti uchun olingan token.',
  },
  {
    key: 'telegram.customerWebhookSecret',
    envName: 'CUSTOMER_BOT_WEBHOOK_SECRET',
    label: 'Customer Bot Webhook Secret',
    group: 'telegram',
    isSecret: true,
    description: 'Telegram webhook so‘rovlarini tekshirish uchun maxfiy kalit.',
  },
  {
    key: 'telegram.customerWebhookUrl',
    envName: 'CUSTOMER_WEBHOOK_URL',
    label: 'Customer Bot Webhook URL',
    group: 'telegram',
    isSecret: false,
    description: 'Telegram yangilanishlari yuboriladigan to‘liq HTTPS manzil (/api/webhooks/customer-bot).',
  },
  {
    key: 'telegram.customerWebAppUrl',
    envName: 'CUSTOMER_WEBAPP_URL',
    label: 'Customer WebApp URL',
    group: 'telegram',
    isSecret: false,
    description: 'Mijozlar botidagi tugma ochadigan HTTPS manzil (/customer).',
  },
  {
    key: 'telegram.adminBotToken',
    envName: 'ADMIN_BOT_TOKEN',
    label: 'Admin Bot Token',
    group: 'telegram',
    isSecret: true,
    description: '@BotFather dan admin boti uchun olingan token.',
  },
  {
    key: 'telegram.adminWebhookSecret',
    envName: 'ADMIN_BOT_WEBHOOK_SECRET',
    label: 'Admin Bot Webhook Secret',
    group: 'telegram',
    isSecret: true,
    description: 'Admin bot webhook so‘rovlarini tekshirish uchun maxfiy kalit.',
  },
  {
    key: 'telegram.adminWebhookUrl',
    envName: 'ADMIN_WEBHOOK_URL',
    label: 'Admin Bot Webhook URL',
    group: 'telegram',
    isSecret: false,
    description: 'Admin bot yangilanishlari yuboriladigan to‘liq HTTPS manzil (/api/webhooks/admin-bot).',
  },
  {
    key: 'telegram.adminAllowedTelegramIds',
    envName: 'ADMIN_ALLOWED_TELEGRAM_IDS',
    label: 'Ruxsat etilgan Admin Telegram IDlar',
    group: 'telegram',
    isSecret: false,
    description: 'Vergul bilan ajratilgan raqamli Telegram IDlar (masalan: 123456789,987654321).',
  },
  {
    key: 'telegram.adminWebAppUrl',
    envName: 'ADMIN_WEBAPP_URL',
    label: 'Admin WebApp URL',
    group: 'telegram',
    isSecret: false,
    description: 'Admin botidagi tugma ochadigan HTTPS manzil (/admin).',
  },
  {
    key: 'telegram.superAdminBotToken',
    envName: 'SUPER_ADMIN_BOT_TOKEN',
    label: 'Super Admin Bot Token (3-bot)',
    group: 'telegram',
    isSecret: true,
    description: 'Faqat Super Admin bir martalik kirish kalitlarini yuborish uchun alohida 3-bot tokeni.',
  },
  {
    key: 'telegram.superAdminChatId',
    envName: 'SUPER_ADMIN_CHAT_ID',
    label: 'Super Admin Telegram Chat ID',
    group: 'telegram',
    isSecret: false,
    description: 'Super Admin bir martalik kaliti yuboriladigan shaxsiy Telegram Chat ID.',
  },
  {
    key: 'telegram.storageChannelId',
    envName: 'TELEGRAM_STORAGE_CHANNEL_ID',
    label: 'Media Storage Channel ID',
    group: 'telegram',
    isSecret: false,
    description: 'WebApp dan yuklangan rasm/videolarni Telegram file_id sifatida saqlaydigan yopiq kanal ID (masalan: -1001234567890). Botni kanalga admin qiling.',
  },
  {
    key: 'drive.rootFolderName',
    envName: 'GOOGLE_DRIVE_ROOT_FOLDER_NAME',
    label: 'Google Drive asosiy papka nomi',
    group: 'drive',
    isSecret: false,
    description: 'Google Drive’dagi markaziy papka nomi (standart: AD_PLATFORM).',
  },
  {
    key: 'security.adminAllowedEmails',
    envName: 'ADMIN_ALLOWED_EMAILS',
    label: 'Ruxsat etilgan Admin emaillar',
    group: 'security',
    isSecret: false,
    description: 'Vergul bilan ajratilgan qo‘shimcha admin Google emaillar.',
  },
] as const;

// In-memory runtime overrides hydrated from persistent DB (database/runtime-settings.json + Firestore)
const runtimeOverrides = new Map<string, string>();
const dbBackedKeys = new Set<string>();

function maskSecret(val: string | null): string {
  if (!val) return '';
  if (val.length <= 8) return '••••••';
  return `••••••${val.slice(-4)}`;
}

function resolveSetting(key: ManagedSettingKey, _envName: string): {
  value: string | null;
  source: SettingSource;
} {
  // Strictly DB-backed (database/runtime-settings.json + Firestore). Never reads .env or process.env.
  const fromDb = runtimeOverrides.get(key)?.trim();
  if (fromDb) {
    return { value: fromDb, source: dbBackedKeys.has(key) ? 'db' : 'admin_panel' };
  }
  return { value: null, source: 'unset' };
}

export const envService = {
  applyRuntimeSettings(settings: SystemSettingRecord[]): void {
    runtimeOverrides.clear();
    const validKeys = new Set<string>(MANAGED_SETTINGS_SCHEMA.map((s) => s.key));
    const envRootFolder = process.env.GOOGLE_DRIVE_ROOT_FOLDER_NAME?.trim();
    for (const item of settings) {
      if (item.status !== 'active') continue;
      if (!validKeys.has(item.key)) continue;
      if (typeof item.value !== 'string' || item.value.trim().length === 0) continue;
      const val = item.value.trim();
      // Do not let an untouched seeded default 'AD_PLATFORM' lock the server out of a custom env root folder
      if (
        item.key === 'drive.rootFolderName' &&
        envRootFolder &&
        envRootFolder !== 'AD_PLATFORM' &&
        val === 'AD_PLATFORM' &&
        item.createdAt === item.updatedAt
      ) {
        continue;
      }
      runtimeOverrides.set(item.key, val);
    }
  },

  setRuntimeValue(key: ManagedSettingKey, value: string | null, persistedInDb = false): void {
    if (value && value.trim().length > 0) {
      runtimeOverrides.set(key, value.trim());
      if (persistedInDb) {
        dbBackedKeys.add(key);
      }
    } else {
      runtimeOverrides.delete(key);
      dbBackedKeys.delete(key);
    }
  },

  hydrateFromDbMap(values: Record<string, string>): void {
    const validKeys = new Set<string>(MANAGED_SETTINGS_SCHEMA.map((s) => s.key));
    for (const [rawKey, rawVal] of Object.entries(values)) {
      if (!validKeys.has(rawKey)) continue;
      const trimmed = typeof rawVal === 'string' ? rawVal.trim() : '';
      if (trimmed.length > 0) {
        runtimeOverrides.set(rawKey, trimmed);
        dbBackedKeys.add(rawKey);
      }
    }
  },

  markKeysAsDbBacked(keys: string[]): void {
    for (const k of keys) {
      if (runtimeOverrides.has(k)) {
        dbBackedKeys.add(k);
      }
    }
  },

  getAllRuntimeValues(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of runtimeOverrides.entries()) {
      if (v && v.trim().length > 0) {
        out[k] = v.trim();
      }
    }
    return out;
  },

  clearAllRuntimeValues(): void {
    runtimeOverrides.clear();
    dbBackedKeys.clear();
  },

  getCustomerBotToken(): string | null {
    return resolveSetting('telegram.customerBotToken', 'CUSTOMER_BOT_TOKEN').value;
  },

  getAdminBotToken(): string | null {
    return resolveSetting('telegram.adminBotToken', 'ADMIN_BOT_TOKEN').value;
  },

  getSuperAdminBotToken(): string | null {
    return resolveSetting('telegram.superAdminBotToken', 'SUPER_ADMIN_BOT_TOKEN').value;
  },

  getSuperAdminChatId(): number | null {
    const raw = resolveSetting('telegram.superAdminChatId', 'SUPER_ADMIN_CHAT_ID').value;
    if (!raw) return null;
    const n = Number(raw.trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  },

  getCustomerWebhookSecret(): string | null {
    return resolveSetting('telegram.customerWebhookSecret', 'CUSTOMER_BOT_WEBHOOK_SECRET').value;
  },

  getAdminWebhookSecret(): string | null {
    return resolveSetting('telegram.adminWebhookSecret', 'ADMIN_BOT_WEBHOOK_SECRET').value;
  },

  getAdminAllowedTelegramIds(): number[] {
    const raw = resolveSetting('telegram.adminAllowedTelegramIds', 'ADMIN_ALLOWED_TELEGRAM_IDS').value;
    if (!raw) return [];
    return raw
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
  },

  getAdminAllowedEmails(): string[] {
    const raw = resolveSetting('security.adminAllowedEmails', 'ADMIN_ALLOWED_EMAILS').value;
    if (!raw) return [];
    return raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.includes('@'));
  },

  getDriveRootFolderName(): string {
    const resolved = resolveSetting('drive.rootFolderName', 'GOOGLE_DRIVE_ROOT_FOLDER_NAME').value;
    return resolved && resolved.length > 0 ? resolved : 'AD_PLATFORM';
  },

  getCustomerWebAppUrl(): string | null {
    const resolved = resolveSetting('telegram.customerWebAppUrl', 'CUSTOMER_WEBAPP_URL').value;
    if (resolved) return resolved;
    const appUrl = process.env.APP_URL?.trim();
    return appUrl ? `${appUrl.replace(/\/$/, '')}/customer` : null;
  },

  getAdminWebAppUrl(): string | null {
    const resolved = resolveSetting('telegram.adminWebAppUrl', 'ADMIN_WEBAPP_URL').value;
    if (resolved) return resolved;
    const appUrl = process.env.APP_URL?.trim();
    return appUrl ? `${appUrl.replace(/\/$/, '')}/admin` : null;
  },

  getCustomerWebhookUrl(): string | null {
    const resolved = resolveSetting('telegram.customerWebhookUrl', 'CUSTOMER_WEBHOOK_URL').value;
    if (resolved) return resolved;
    const base = this.getPublicBaseUrl();
    return base ? `${base}/api/webhooks/customer-bot` : null;
  },

  getAdminWebhookUrl(): string | null {
    const resolved = resolveSetting('telegram.adminWebhookUrl', 'ADMIN_WEBHOOK_URL').value;
    if (resolved) return resolved;
    const base = this.getPublicBaseUrl();
    return base ? `${base}/api/webhooks/admin-bot` : null;
  },

  getStorageChannelId(): string | null {
    return resolveSetting('telegram.storageChannelId', 'TELEGRAM_STORAGE_CHANNEL_ID').value;
  },

  getSessionSecret(): string {
    const val = process.env.APP_SESSION_SECRET?.trim();
    return val && val.length >= 16 ? val : ephemeralSessionSecret;
  },

  getPublicBaseUrl(): string | null {
    const appUrl = process.env.APP_URL?.trim();
    return appUrl ? appUrl.replace(/\/$/, '') : null;
  },

  getAdminSettingsView() {
    const fields = MANAGED_SETTINGS_SCHEMA.map((meta) => {
      const resolved = resolveSetting(meta.key, meta.envName);
      let source: SettingSource = resolved.source;
      let displayValue = '';
      let maskedHint = '';

      if (meta.isSecret) {
        maskedHint = maskSecret(resolved.value);
      } else {
        displayValue = resolved.value ?? '';
        if (!resolved.value && meta.key === 'drive.rootFolderName') {
          displayValue = 'AD_PLATFORM';
          source = 'default';
        }
        if (!resolved.value && meta.key === 'telegram.customerWebAppUrl' && this.getPublicBaseUrl()) {
          maskedHint = `${this.getPublicBaseUrl()}/customer`;
          source = 'default';
        }
        if (!resolved.value && meta.key === 'telegram.adminWebAppUrl' && this.getPublicBaseUrl()) {
          maskedHint = `${this.getPublicBaseUrl()}/admin`;
          source = 'default';
        }
        if (!resolved.value && meta.key === 'telegram.customerWebhookUrl' && this.getPublicBaseUrl()) {
          maskedHint = `${this.getPublicBaseUrl()}/api/webhooks/customer-bot`;
          source = 'default';
        }
        if (!resolved.value && meta.key === 'telegram.adminWebhookUrl' && this.getPublicBaseUrl()) {
          maskedHint = `${this.getPublicBaseUrl()}/api/webhooks/admin-bot`;
          source = 'default';
        }
      }

      return {
        key: meta.key,
        envName: meta.envName,
        label: meta.label,
        group: meta.group,
        isSecret: meta.isSecret,
        description: meta.description,
        configured: Boolean(resolved.value),
        source,
        value: meta.isSecret ? '' : displayValue,
        maskedHint,
      };
    });

    return {
      fields,
      managedByHost: {
        appUrl: this.getPublicBaseUrl(),
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      },
    };
  },

  getSafeStatus(): EnvConfigStatus {
    return {
      customerBotConfigured: Boolean(this.getCustomerBotToken()),
      adminBotConfigured: Boolean(this.getAdminBotToken()),
      superAdminBotConfigured: Boolean(this.getSuperAdminBotToken()),
      superAdminChatIdConfigured: Boolean(this.getSuperAdminChatId()),
      customerWebhookSecretConfigured: Boolean(this.getCustomerWebhookSecret()),
      adminWebhookSecretConfigured: Boolean(this.getAdminWebhookSecret()),
      adminTelegramIdsCount: this.getAdminAllowedTelegramIds().length,
      customerWebAppUrlConfigured: Boolean(this.getCustomerWebAppUrl()),
      adminWebAppUrlConfigured: Boolean(this.getAdminWebAppUrl()),
      storageChannelConfigured: Boolean(this.getStorageChannelId()),
      driveRootFolderName: this.getDriveRootFolderName(),
      adminAllowedEmailsCount: this.getAdminAllowedEmails().length,
      appUrl: this.getPublicBaseUrl(),
    };
  },
};
