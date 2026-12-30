import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireGoogleDriveAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.ts';
import { requireAdminPermission } from '../../middleware/rbac.middleware.ts';
import { DatabaseRepository } from '../../repositories/database.repository.ts';
import {
  envService,
  MANAGED_SETTINGS_SCHEMA,
  type ManagedSettingKey,
} from '../../services/env.service.ts';
import { customerDirectory } from '../../services/customer-directory.service.ts';
import { ValidationError } from '../../repositories/errors.ts';
import { customerBotModule } from '../../../telegram-bots/customer-bot/index.ts';
import { adminBotModule } from '../../../telegram-bots/admin-bot/index.ts';
import { TelegramApiClient } from '../../../telegram-bots/shared/telegram-api.ts';
import type { SystemSettingRecord } from '../../types/database.types.ts';
import { requireFirebaseAdmin } from '../../services/firebase-token.service.ts';
import { requireSuperAdminSession } from '../../services/super-admin-auth.service.ts';
import { verifyTelegramInitData } from '../../services/telegram-auth.service.ts';
import {
  fetchTelegramAvatarBuffer,
  fetchTelegramUserDetails,
  getAllowedAdminChatIds,
  isChatIdAllowedAdmin,
  verifyAvatarSignature,
} from '../../services/telegram-profile.service.ts';
import {
  deleteCustomEnvVar,
  extractBearerToken,
  getRuntimeConfigMeta,
  listCustomEnvVarsView,
  persistRuntimeUpdates,
  syncRuntimeConfigWithFirestore,
  upsertCustomEnvVar,
} from '../../services/runtime-config-store.service.ts';
import {
  botTemplatesService,
  BOT_TEMPLATE_DEFINITIONS,
  type BotTemplateKey,
} from '../../services/bot-templates.service.ts';
import { clientAdminRoutes } from './client-admin.routes.ts';
import { ForbiddenError, NotFoundError } from '../../repositories/errors.ts';

export const adminRoutes = Router();

const patchSettingsSchema = z.object({
  updates: z.record(z.string(), z.union([z.string(), z.null()])),
});

function validateSettingValue(key: ManagedSettingKey, rawValue: string): string {
  const value = rawValue.trim();
  if (!value) return '';

  if (
    key === 'telegram.customerWebAppUrl' ||
    key === 'telegram.adminWebAppUrl' ||
    key === 'telegram.customerWebhookUrl' ||
    key === 'telegram.adminWebhookUrl'
  ) {
    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      throw new ValidationError(`Noto‘g‘ri URL formati: ${key}`);
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new ValidationError('URL faqat https:// yoki http:// bilan boshlanishi kerak.');
    }
    return parsed.toString().replace(/\/$/, '');
  }

  if (key === 'telegram.adminAllowedTelegramIds') {
    const parts = value.split(',').map((p) => p.trim()).filter(Boolean);
    for (const part of parts) {
      if (!/^\d{5,20}$/.test(part)) {
        throw new ValidationError(`Telegram ID raqam bo‘lishi kerak: '${part}'`);
      }
    }
    return parts.join(',');
  }

  if (key === 'security.adminAllowedEmails') {
    const parts = value.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean);
    for (const part of parts) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(part)) {
        throw new ValidationError(`Email formati noto‘g‘ri: '${part}'`);
      }
    }
    return parts.join(',');
  }

  if (key === 'drive.rootFolderName') {
    if (!/^[a-zA-Z0-9._-]{2,64}$/.test(value)) {
      throw new ValidationError('Google Drive papka nomi faqat harf, raqam, _, - va nuqtadan iborat bo‘lishi kerak.');
    }
    return value;
  }

  if (key === 'telegram.customerWebhookSecret' || key === 'telegram.adminWebhookSecret') {
    if (!/^[A-Za-z0-9_-]{8,256}$/.test(value)) {
      throw new ValidationError('Webhook secret 8–256 ta harf, raqam, _ yoki - belgisidan iborat bo‘lishi kerak.');
    }
    return value;
  }

  if (
    key === 'telegram.customerBotToken' ||
    key === 'telegram.adminBotToken' ||
    key === 'telegram.superAdminBotToken'
  ) {
    if (!/^\d{6,16}:[A-Za-z0-9_-]{25,80}$/.test(value)) {
      throw new ValidationError('Bot token formati noto‘g‘ri. @BotFather bergan to‘liq tokenni kiriting.');
    }
    return value;
  }

  if (key === 'telegram.superAdminChatId') {
    if (!/^\d{5,20}$/.test(value)) {
      throw new ValidationError('Super Admin Chat ID faqat raqamlardan iborat bo‘lishi kerak.');
    }
    return value;
  }

  if (key === 'telegram.storageChannelId') {
    if (!/^-?\d{5,20}$/.test(value) && !/^@[a-zA-Z0-9_]{4,64}$/.test(value)) {
      throw new ValidationError(
        'Storage Channel ID formati noto‘g‘ri. Masalan: -1001234567890 yoki @kanal_nomi',
      );
    }
    return value;
  }

  return value;
}

adminRoutes.get(
  '/overview',
  requireGoogleDriveAuth,
  requireAdminPermission('dashboard.view'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const repo = new DatabaseRepository(req.driveService!);
      const { doc, file, sha256 } = await repo.readDatabase();
      envService.applyRuntimeSettings(doc.system_settings);
      customerDirectory.syncDatabaseSnapshot(doc);

      res.json({
        admin: req.adminContext,
        database: {
          revision: doc._meta.revision,
          schemaVersion: doc._meta.schemaVersion,
          updatedAt: doc._meta.updatedAt,
          lastBackupAt: doc._meta.lastBackupAt ?? null,
          fileSizeBytes: Number(file.size ?? 0),
          sha256,
          concurrencyNote: doc._meta.concurrencyNote,
        },
        metrics: {
          users: doc.users.length,
          admins: doc.admins.length,
          advertisements: doc.advertisements.length,
          pendingAds: doc.advertisements.filter((a) => a.status === 'pending').length,
          channels: doc.channels.length,
          mediaAssets: doc._meta.mediaIndex.length,
          auditLogs: doc.audit_logs.length,
          transactions: doc.transactions.length,
        },
        recentAuditLogs: doc.audit_logs.slice(0, 8),
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.get(
  '/settings',
  requireGoogleDriveAuth,
  requireAdminPermission('admins.manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const repo = new DatabaseRepository(req.driveService!);
      const { doc } = await repo.readDatabase();
      envService.applyRuntimeSettings(doc.system_settings);

      res.json({
        ...envService.getAdminSettingsView(),
        revision: doc._meta.revision,
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.patch(
  '/settings',
  requireGoogleDriveAuth,
  requireAdminPermission('admins.manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = patchSettingsSchema.parse(req.body);
      const schemaByKey = new Map(MANAGED_SETTINGS_SCHEMA.map((s) => [s.key, s]));
      const changedKeys: string[] = [];

      const validatedEntries: Array<{ key: ManagedSettingKey; value: string | null }> = [];
      for (const [rawKey, rawVal] of Object.entries(parsed.updates)) {
        const meta = schemaByKey.get(rawKey as ManagedSettingKey);
        if (!meta) {
          throw new ValidationError(`Ruxsat etilmagan sozlama kaliti: '${rawKey}'`);
        }
        if (rawVal === null || rawVal.trim() === '') {
          validatedEntries.push({ key: meta.key, value: null });
          changedKeys.push(meta.key);
        } else {
          const cleanValue = validateSettingValue(meta.key, rawVal);
          validatedEntries.push({ key: meta.key, value: cleanValue });
          changedKeys.push(meta.key);
        }
      }

      if (validatedEntries.length === 0) {
        throw new ValidationError('Saqlash uchun hech qanday o‘zgarish yuborilmadi.');
      }

      const repo = new DatabaseRepository(req.driveService!);
      const result = await repo.mutateDatabase((doc) => {
        const now = new Date().toISOString();

        for (const entry of validatedEntries) {
          const meta = schemaByKey.get(entry.key)!;
          const existingIdx = doc.system_settings.findIndex((s) => s.key === entry.key);

          if (entry.value === null) {
            if (existingIdx !== -1) {
              doc.system_settings.splice(existingIdx, 1);
            }
          } else if (existingIdx !== -1) {
            const existing = doc.system_settings[existingIdx];
            doc.system_settings[existingIdx] = {
              ...existing,
              value: entry.value,
              updatedAt: now,
              status: 'active',
              isSecret: meta.isSecret,
              group: meta.group,
              description: meta.description,
            };
          } else {
            const record: SystemSettingRecord = {
              id: `set_${entry.key.replace(/\./g, '_')}`,
              createdAt: now,
              updatedAt: now,
              status: 'active',
              key: entry.key,
              value: entry.value,
              group: meta.group,
              description: meta.description,
              isSecret: meta.isSecret,
            };
            doc.system_settings.push(record);
          }
        }

        // Audit only key names, NEVER secret values
        doc.audit_logs.unshift({
          id: `audit_${crypto.randomUUID().slice(0, 12)}`,
          createdAt: now,
          updatedAt: now,
          status: 'completed',
          actorType: 'admin',
          actorId: req.adminContext?.adminId ?? req.googleUser!.email,
          actorEmail: req.googleUser!.email,
          action: 'settings.updated',
          resourceType: 'system_settings',
          details: { changedKeys },
        });

        return { doc, result: doc.system_settings };
      });

      envService.applyRuntimeSettings(result.doc.system_settings);

      res.json({
        ...envService.getAdminSettingsView(),
        revision: result.doc._meta.revision,
        changedKeys,
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.post(
  '/settings/generate-webhook-secret',
  requireGoogleDriveAuth,
  requireAdminPermission('admins.manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const target = req.body?.bot === 'admin' ? 'admin' : 'customer';
      const key: ManagedSettingKey =
        target === 'admin'
          ? 'telegram.adminWebhookSecret'
          : 'telegram.customerWebhookSecret';
      const generated = crypto.randomBytes(24).toString('base64url');
      const repo = new DatabaseRepository(req.driveService!);

      const result = await repo.mutateDatabase((doc) => {
        const now = new Date().toISOString();
        const existingIdx = doc.system_settings.findIndex((s) => s.key === key);
        if (existingIdx !== -1) {
          doc.system_settings[existingIdx] = {
            ...doc.system_settings[existingIdx],
            value: generated,
            updatedAt: now,
            status: 'active',
            isSecret: true,
          };
        } else {
          doc.system_settings.push({
            id: `set_${key.replace(/\./g, '_')}`,
            createdAt: now,
            updatedAt: now,
            status: 'active',
            key,
            value: generated,
            group: 'telegram',
            description: `${target} bot webhook secret token`,
            isSecret: true,
          });
        }

        doc.audit_logs.unshift({
          id: `audit_${crypto.randomUUID().slice(0, 12)}`,
          createdAt: now,
          updatedAt: now,
          status: 'completed',
          actorType: 'admin',
          actorId: req.adminContext?.adminId ?? req.googleUser!.email,
          actorEmail: req.googleUser!.email,
          action: `settings.webhook_secret_generated.${target}`,
          resourceType: 'system_settings',
          details: { key },
        });
        return { doc, result: key };
      });

      envService.applyRuntimeSettings(result.doc.system_settings);
      res.json({
        ...envService.getAdminSettingsView(),
        revision: result.doc._meta.revision,
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.post(
  '/settings/test-bot',
  requireGoogleDriveAuth,
  requireAdminPermission('admins.manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const target = req.body?.bot === 'admin' ? 'admin' : 'customer';
      const repo = new DatabaseRepository(req.driveService!);
      const { doc } = await repo.readDatabase();
      envService.applyRuntimeSettings(doc.system_settings);

      const status =
        target === 'admin'
          ? await adminBotModule.getStatus()
          : await customerBotModule.getStatus();
      res.json({ bot: status });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.post(
  '/settings/set-webhook',
  requireGoogleDriveAuth,
  requireAdminPermission('admins.manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const target = req.body?.bot === 'admin' ? 'admin' : 'customer';
      const repo = new DatabaseRepository(req.driveService!);
      const { doc } = await repo.readDatabase();
      envService.applyRuntimeSettings(doc.system_settings);

      const token =
        target === 'admin'
          ? envService.getAdminBotToken()
          : envService.getCustomerBotToken();
      const secret =
        target === 'admin'
          ? envService.getAdminWebhookSecret()
          : envService.getCustomerWebhookSecret();

      if (!token) {
        throw new ValidationError(
          `Avval ${target === 'admin' ? 'Admin' : 'Customer'} Bot tokenini saqlang.`,
        );
      }
      if (!secret) {
        throw new ValidationError(
          `Avval ${target === 'admin' ? 'Admin' : 'Customer'} Bot Webhook Secret kalitini yarating yoki saqlang.`,
        );
      }

      const explicitWebhookUrl =
        typeof req.body?.webhookUrl === 'string' && req.body.webhookUrl.trim().length > 0
          ? req.body.webhookUrl.trim().replace(/\/$/, '')
          : null;

      const savedWebhookUrl =
        target === 'admin'
          ? envService.getAdminWebhookUrl()
          : envService.getCustomerWebhookUrl();

      const fallbackBase =
        typeof req.body?.baseUrl === 'string' && req.body.baseUrl.trim().length > 0
          ? `${req.body.baseUrl.trim().replace(/\/$/, '')}/api/webhooks/${target}-bot`
          : null;

      const webhookUrl = explicitWebhookUrl ?? savedWebhookUrl ?? fallbackBase;

      if (!webhookUrl || !webhookUrl.startsWith('https://')) {
        throw new ValidationError(
          'Ommaviy HTTPS Webhook URL kiriting (masalan, https://botir-akam-boti.ai.studio/api/webhooks/customer-bot).',
        );
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(webhookUrl);
      } catch {
        throw new ValidationError('Webhook URL formati noto‘g‘ri.');
      }
      if (
        parsedUrl.protocol !== 'https:' ||
        parsedUrl.hostname === 'localhost' ||
        parsedUrl.hostname === '127.0.0.1' ||
        parsedUrl.hostname.startsWith('ais-dev-') ||
        parsedUrl.hostname.startsWith('ais-pre-')
      ) {
        throw new ValidationError(
          `Telegram serveri '${parsedUrl.hostname}' manziliga ulana olmaydi. Ommaviy published domeningizdan (masalan, https://botir-akam-boti.ai.studio) foydalaning.`,
        );
      }

      const explicitWebAppUrl =
        typeof req.body?.webAppUrl === 'string' && req.body.webAppUrl.trim().length > 0
          ? req.body.webAppUrl.trim().replace(/\/$/, '')
          : null;
      const savedWebAppUrl =
        target === 'admin'
          ? envService.getAdminWebAppUrl()
          : envService.getCustomerWebAppUrl();
      const defaultWebAppUrl = `${parsedUrl.origin}${target === 'admin' ? '/admin' : '/customer'}`;

      const isSafePublicHttps = (raw: string | null) => {
        if (!raw) return false;
        try {
          const u = new URL(raw);
          return (
            u.protocol === 'https:' &&
            u.hostname !== 'localhost' &&
            u.hostname !== '127.0.0.1' &&
            !u.hostname.startsWith('ais-dev-') &&
            !u.hostname.startsWith('ais-pre-')
          );
        } catch {
          return false;
        }
      };

      const webAppUrl = isSafePublicHttps(explicitWebAppUrl)
        ? explicitWebAppUrl!
        : isSafePublicHttps(savedWebAppUrl)
          ? savedWebAppUrl!
          : defaultWebAppUrl;

      const client = new TelegramApiClient(token);
      await client.setWebhook(parsedUrl.toString(), secret);

      try {
        await client.setChatMenuButton(
          webAppUrl,
          target === 'admin' ? 'Admin panel' : 'Reklama kabineti',
        );
      } catch {
        // Non-fatal: webhook registration already succeeded
      }

      // Persist both URLs in db.json so Admin Panel reflects the active public values
      const webhookKey: ManagedSettingKey =
        target === 'admin'
          ? 'telegram.adminWebhookUrl'
          : 'telegram.customerWebhookUrl';
      const webAppKey: ManagedSettingKey =
        target === 'admin'
          ? 'telegram.adminWebAppUrl'
          : 'telegram.customerWebAppUrl';

      await repo.mutateDatabase((nextDoc) => {
        const now = new Date().toISOString();
        const upsert = (key: ManagedSettingKey, value: string, description: string) => {
          const idx = nextDoc.system_settings.findIndex((s) => s.key === key);
          if (idx !== -1) {
            nextDoc.system_settings[idx] = {
              ...nextDoc.system_settings[idx],
              value,
              updatedAt: now,
              status: 'active',
              group: 'telegram',
              isSecret: false,
            };
          } else {
            nextDoc.system_settings.push({
              id: `set_${key.replace(/\./g, '_')}`,
              createdAt: now,
              updatedAt: now,
              status: 'active',
              key,
              value,
              group: 'telegram',
              description,
              isSecret: false,
            });
          }
        };
        upsert(webhookKey, parsedUrl.toString(), `${target} bot webhook URL`);
        upsert(webAppKey, webAppUrl, `${target} bot WebApp URL`);
        return { doc: nextDoc, result: true };
      });
      envService.setRuntimeValue(webhookKey, parsedUrl.toString());
      envService.setRuntimeValue(webAppKey, webAppUrl);

      const webhookInfo = await client.getWebhookInfo();

      res.json({
        ok: true,
        webhookUrl: parsedUrl.toString(),
        webAppUrl,
        webhookInfo,
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.post(
  '/settings/delete-webhook',
  requireGoogleDriveAuth,
  requireAdminPermission('admins.manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const target = req.body?.bot === 'admin' ? 'admin' : 'customer';
      const repo = new DatabaseRepository(req.driveService!);
      const { doc } = await repo.readDatabase();
      envService.applyRuntimeSettings(doc.system_settings);

      const token =
        target === 'admin'
          ? envService.getAdminBotToken()
          : envService.getCustomerBotToken();

      if (!token) {
        throw new ValidationError(
          `Avval ${target === 'admin' ? 'Admin' : 'Customer'} Bot tokenini saqlang.`,
        );
      }

      const resTg = await fetch(`https://api.telegram.org/bot${token}/deleteWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ drop_pending_updates: false }),
      });
      const json = (await resTg.json()) as { ok: boolean; description?: string };
      if (!resTg.ok || !json.ok) {
        throw new ValidationError(json.description || 'Webhook o‘chirishda xatolik.');
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

// ------------------------------------------------------------------
// Drive-free Firebase-authenticated runtime settings endpoints
// ------------------------------------------------------------------
adminRoutes.get(
  '/runtime-settings',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res) => {
    const syncResult = await syncRuntimeConfigWithFirestore(
      extractBearerToken(req.headers.authorization),
    );
    const meta = getRuntimeConfigMeta();
    res.json({
      ...envService.getAdminSettingsView(),
      customFields: listCustomEnvVarsView(),
      revision: meta.revision,
      storage: {
        mode: meta.storageMode,
        syncedToFirestore: syncResult.synced,
        lastFirestoreSyncAt: meta.lastFirestoreSyncAt,
        syncError: syncResult.error ?? null,
        envDisabled: true,
      },
    });
  },
);

adminRoutes.patch(
  '/runtime-settings',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res, next) => {
    try {
      const parsed = patchSettingsSchema.parse(req.body);
      const schemaByKey = new Map(MANAGED_SETTINGS_SCHEMA.map((s) => [s.key, s]));
      const dbUpdates: Partial<Record<ManagedSettingKey, string | null>> = {};
      const changedKeys: string[] = [];

      for (const [rawKey, rawVal] of Object.entries(parsed.updates)) {
        const meta = schemaByKey.get(rawKey as ManagedSettingKey);
        if (!meta) {
          throw new ValidationError(`Ruxsat etilmagan sozlama kaliti: '${rawKey}'`);
        }
        if (rawVal === null || rawVal.trim() === '') {
          dbUpdates[meta.key] = null;
        } else {
          const clean = validateSettingValue(meta.key, rawVal);
          dbUpdates[meta.key] = clean;
        }
        changedKeys.push(meta.key);
      }

      if (changedKeys.length === 0) {
        throw new ValidationError('Saqlash uchun hech qanday o‘zgarish yuborilmadi.');
      }

      const persisted = await persistRuntimeUpdates(
        dbUpdates,
        extractBearerToken(req.headers.authorization),
      );
      const meta = getRuntimeConfigMeta();

      res.json({
        ...envService.getAdminSettingsView(),
        revision: persisted.revision,
        changedKeys,
        storage: {
          mode: meta.storageMode,
          syncedToFirestore: persisted.syncedToFirestore,
          lastFirestoreSyncAt: meta.lastFirestoreSyncAt,
          syncError: persisted.firestoreError ?? null,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.post(
  '/runtime-settings/generate-webhook-secret',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res, next) => {
    try {
      const target = req.body?.bot === 'admin' ? 'admin' : 'customer';
      const key: ManagedSettingKey =
        target === 'admin'
          ? 'telegram.adminWebhookSecret'
          : 'telegram.customerWebhookSecret';
      const generated = crypto.randomBytes(24).toString('base64url');
      const persisted = await persistRuntimeUpdates(
        { [key]: generated },
        extractBearerToken(req.headers.authorization),
      );
      const meta = getRuntimeConfigMeta();
      res.json({
        ...envService.getAdminSettingsView(),
        revision: persisted.revision,
        storage: {
          mode: meta.storageMode,
          syncedToFirestore: persisted.syncedToFirestore,
          lastFirestoreSyncAt: meta.lastFirestoreSyncAt,
          syncError: persisted.firestoreError ?? null,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

async function getSuperAdminBotDiagnostic() {
  const token = envService.getSuperAdminBotToken();
  const chatId = envService.getSuperAdminChatId();
  if (!token) {
    return {
      name: 'super-admin-bot',
      configured: false,
      webhookSecretConfigured: false,
      webAppUrl: chatId ? `Chat ID: ${chatId}` : null,
      botInfo: null,
      webhookInfo: null,
      error: 'SUPER_ADMIN_BOT_TOKEN kiritilmagan.',
    };
  }
  try {
    const client = new TelegramApiClient(token);
    const botInfo = await client.getMe();
    return {
      name: 'super-admin-bot',
      configured: true,
      webhookSecretConfigured: Boolean(chatId),
      webAppUrl: chatId ? `Chat ID: ${chatId}` : 'Chat ID kiritilmagan',
      botInfo,
      webhookInfo: null,
      error: null,
    };
  } catch (err) {
    return {
      name: 'super-admin-bot',
      configured: true,
      webhookSecretConfigured: Boolean(chatId),
      webAppUrl: chatId ? `Chat ID: ${chatId}` : null,
      botInfo: null,
      webhookInfo: null,
      error: err instanceof Error ? err.message : 'Telegram API xatosi',
    };
  }
}

adminRoutes.post(
  '/runtime-settings/test-bot',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res, next) => {
    try {
      const rawBot = req.body?.bot;
      const status =
        rawBot === 'super_admin'
          ? await getSuperAdminBotDiagnostic()
          : rawBot === 'admin'
            ? await adminBotModule.getStatus()
            : await customerBotModule.getStatus();
      res.json({ bot: status });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.post(
  '/runtime-settings/set-webhook',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res, next) => {
    try {
      const target = req.body?.bot === 'admin' ? 'admin' : 'customer';
      const token =
        target === 'admin'
          ? envService.getAdminBotToken()
          : envService.getCustomerBotToken();
      const secret =
        target === 'admin'
          ? envService.getAdminWebhookSecret()
          : envService.getCustomerWebhookSecret();

      if (!token) {
        throw new ValidationError(
          `Avval ${target === 'admin' ? 'Admin' : 'Customer'} Bot tokenini saqlang.`,
        );
      }
      if (!secret) {
        throw new ValidationError(
          `Avval ${target === 'admin' ? 'Admin' : 'Customer'} Bot Webhook Secret kalitini yarating yoki saqlang.`,
        );
      }

      const explicitWebhookUrl =
        typeof req.body?.webhookUrl === 'string' && req.body.webhookUrl.trim().length > 0
          ? req.body.webhookUrl.trim().replace(/\/$/, '')
          : null;
      const savedWebhookUrl =
        target === 'admin'
          ? envService.getAdminWebhookUrl()
          : envService.getCustomerWebhookUrl();
      const fallbackBase =
        typeof req.body?.baseUrl === 'string' && req.body.baseUrl.trim().length > 0
          ? `${req.body.baseUrl.trim().replace(/\/$/, '')}/api/webhooks/${target}-bot`
          : null;
      const webhookUrl = explicitWebhookUrl ?? savedWebhookUrl ?? fallbackBase;

      if (!webhookUrl || !webhookUrl.startsWith('https://')) {
        throw new ValidationError(
          'Ommaviy HTTPS Webhook URL kiriting (masalan, https://botir-akam-boti.ai.studio/api/webhooks/customer-bot).',
        );
      }
      const parsedUrl = new URL(webhookUrl);
      if (
        parsedUrl.protocol !== 'https:' ||
        parsedUrl.hostname === 'localhost' ||
        parsedUrl.hostname === '127.0.0.1' ||
        parsedUrl.hostname.startsWith('ais-dev-') ||
        parsedUrl.hostname.startsWith('ais-pre-')
      ) {
        throw new ValidationError(
          `Telegram serveri '${parsedUrl.hostname}' manziliga ulana olmaydi. Ommaviy published domeningizdan foydalaning.`,
        );
      }

      const explicitWebAppUrl =
        typeof req.body?.webAppUrl === 'string' && req.body.webAppUrl.trim().length > 0
          ? req.body.webAppUrl.trim().replace(/\/$/, '')
          : null;
      const savedWebAppUrl =
        target === 'admin'
          ? envService.getAdminWebAppUrl()
          : envService.getCustomerWebAppUrl();
      const webAppUrl =
        explicitWebAppUrl ||
        savedWebAppUrl ||
        `${parsedUrl.origin}${target === 'admin' ? '/admin' : '/customer'}`;

      const client = new TelegramApiClient(token);
      await client.setWebhook(parsedUrl.toString(), secret);
      try {
        await client.setChatMenuButton(
          webAppUrl,
          target === 'admin' ? 'Admin panel' : 'Reklama kabineti',
        );
      } catch {
        // Non-fatal
      }

      await persistRuntimeUpdates(
        {
          [target === 'admin' ? 'telegram.adminWebhookUrl' : 'telegram.customerWebhookUrl']:
            parsedUrl.toString(),
          [target === 'admin' ? 'telegram.adminWebAppUrl' : 'telegram.customerWebAppUrl']:
            webAppUrl,
        } as Partial<Record<ManagedSettingKey, string | null>>,
        extractBearerToken(req.headers.authorization),
      );

      const webhookInfo = await client.getWebhookInfo();
      res.json({
        ok: true,
        webhookUrl: parsedUrl.toString(),
        webAppUrl,
        webhookInfo,
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.post(
  '/runtime-settings/delete-webhook',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res, next) => {
    try {
      const target = req.body?.bot === 'admin' ? 'admin' : 'customer';
      const token =
        target === 'admin'
          ? envService.getAdminBotToken()
          : envService.getCustomerBotToken();
      if (!token) {
        throw new ValidationError(
          `Avval ${target === 'admin' ? 'Admin' : 'Customer'} Bot tokenini saqlang.`,
        );
      }
      const resTg = await fetch(`https://api.telegram.org/bot${token}/deleteWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ drop_pending_updates: false }),
      });
      const json = (await resTg.json()) as { ok: boolean; description?: string };
      if (!resTg.ok || !json.ok) {
        throw new ValidationError(json.description || 'Webhook o‘chirishda xatolik.');
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.get(
  '/bots-status',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (_req, res, next) => {
    try {
      const [customer, admin, superAdmin] = await Promise.all([
        customerBotModule.getStatus(),
        adminBotModule.getStatus(),
        getSuperAdminBotDiagnostic(),
      ]);
      res.json({
        env: envService.getSafeStatus(),
        bots: { customer, admin, superAdmin },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ------------------------------------------------------------------
// Admin Chat ID allowlist gate (/admin/{chatId}) & user lookup APIs
// ------------------------------------------------------------------
const chatIdCheckSchema = z.object({
  chatId: z.union([z.number().int().positive(), z.string().regex(/^\d{5,20}$/)]),
  initData: z.string().optional(),
});

adminRoutes.post('/access/check-chat-id', async (req, res, next) => {
  try {
    const parsed = chatIdCheckSchema.parse(req.body);
    const chatId = Number(parsed.chatId);
    if (!Number.isSafeInteger(chatId) || chatId <= 0) {
      throw new ValidationError('Telegram Chat ID noto‘g‘ri formatda.');
    }

    const headerInitData =
      typeof req.headers['x-telegram-init-data'] === 'string'
        ? req.headers['x-telegram-init-data'].trim()
        : '';
    const rawInitData = (parsed.initData ?? headerInitData).trim();
    let initDataVerified = false;

    if (rawInitData) {
      const adminToken = envService.getAdminBotToken();
      if (!adminToken) {
        throw new ForbiddenError('Admin bot tokeni serverda sozlanmagan.');
      }
      const verified = verifyTelegramInitData(rawInitData, adminToken);
      if (verified.user.id !== chatId) {
        throw new ForbiddenError('Telegram initData foydalanuvchisi va URL Chat ID mos emas.');
      }
      initDataVerified = true;
    }

    const access = isChatIdAllowedAdmin(chatId);
    if (!access.allowed || !access.role) {
      throw new ForbiddenError(
        'Bu Chat ID uchun admin panelga kirish ruxsati berilmagan.',
      );
    }

    const profile = await fetchTelegramUserDetails(chatId);
    res.json({
      allowed: true,
      chatId,
      role: access.role,
      initDataVerified,
      profile,
    });
  } catch (err) {
    next(err);
  }
});

adminRoutes.get('/access/avatar/:chatId', async (req, res, next) => {
  try {
    const rawId = String(req.params.chatId ?? '').trim();
    if (!/^\d{5,20}$/.test(rawId)) {
      throw new ValidationError('Noto‘g‘ri Chat ID formati.');
    }
    const chatId = Number(rawId);
    const expRaw = typeof req.query.exp === 'string' ? req.query.exp : undefined;
    const sigRaw = typeof req.query.sig === 'string' ? req.query.sig : undefined;

    if (!verifyAvatarSignature(chatId, expRaw, sigRaw)) {
      throw new ForbiddenError('Rasm havolasi muddati tugagan yoki yaroqsiz.');
    }

    const avatar = await fetchTelegramAvatarBuffer(chatId);
    if (!avatar) {
      throw new NotFoundError('Profil rasmi topilmadi.');
    }
    res.setHeader('Content-Type', avatar.contentType);
    res.setHeader('Cache-Control', 'private, max-age=600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(avatar.buffer);
  } catch (err) {
    next(err);
  }
});

adminRoutes.get(
  '/allowed-chat-ids',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (_req, res, next) => {
    try {
      const { adminIds, superAdminId, allAllowed } = getAllowedAdminChatIds();
      const entries = await Promise.all(
        allAllowed.map(async (item) => ({
          chatId: item.chatId,
          role: item.role,
          profile: await fetchTelegramUserDetails(item.chatId),
        })),
      );
      res.json({
        superAdminId,
        adminIds,
        entries,
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.get(
  '/telegram-user/:chatId',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res, next) => {
    try {
      const rawId = String(req.params.chatId ?? '').trim();
      if (!/^\d{5,20}$/.test(rawId)) {
        throw new ValidationError('Chat ID faqat 5–20 ta raqamdan iborat bo‘lishi kerak.');
      }
      const chatId = Number(rawId);
      const access = isChatIdAllowedAdmin(chatId);
      const profile = await fetchTelegramUserDetails(chatId);
      res.json({
        chatId,
        allowed: access.allowed,
        role: access.role,
        profile,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ------------------------------------------------------------------
// Client Admin Panel API (/api/admin/panel/*) — Zero Google Sign-In
// Authorized via Super Admin allowed x-admin-chat-id or Firebase admin
// ------------------------------------------------------------------
adminRoutes.use('/panel', clientAdminRoutes);

// ------------------------------------------------------------------
// Custom Environment Variables Full CRUD (DB + Firestore only)
// ------------------------------------------------------------------
const customEnvSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[A-Za-z0-9._-]+$/, 'Kalit faqat lotin harf, raqam, ., _, - dan iborat bo‘lsin.'),
  label: z.string().trim().max(120).optional(),
  group: z.enum(['telegram', 'drive', 'security']).default('telegram'),
  isSecret: z.boolean().default(false),
  description: z.string().trim().max(300).optional(),
  value: z.string().min(1).max(2000),
});

adminRoutes.post(
  '/runtime-settings/custom',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res, next) => {
    try {
      const parsed = customEnvSchema.parse(req.body);
      const saved = await upsertCustomEnvVar(
        parsed,
        extractBearerToken(req.headers.authorization),
      );
      res.status(201).json({
        ok: true,
        item: saved.item,
        customFields: listCustomEnvVarsView(),
        revision: saved.revision,
        syncedToFirestore: saved.syncedToFirestore,
        syncError: saved.firestoreError ?? null,
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.delete(
  '/runtime-settings/custom/:key',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res, next) => {
    try {
      const key = decodeURIComponent(String(req.params.key ?? ''));
      const result = await deleteCustomEnvVar(
        key,
        extractBearerToken(req.headers.authorization),
      );
      if (!result.deleted) {
        throw new NotFoundError('O‘zgaruvchi topilmadi.');
      }
      res.json({
        ok: true,
        customFields: listCustomEnvVarsView(),
        revision: result.revision,
        syncedToFirestore: result.syncedToFirestore,
        syncError: result.firestoreError ?? null,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ------------------------------------------------------------------
// Customizable Telegram Bot Messages CRUD ({f}, {l}, {fl})
// ------------------------------------------------------------------
const VALID_TEMPLATE_KEYS = new Set<string>(BOT_TEMPLATE_DEFINITIONS.map((d) => d.key));
const templateUpdateSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

adminRoutes.get(
  '/bot-templates',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res) => {
    await botTemplatesService.syncWithFirestore(extractBearerToken(req.headers.authorization));
    res.json({
      items: botTemplatesService.listAll(),
    });
  },
);

adminRoutes.put(
  '/bot-templates/:key',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res, next) => {
    try {
      const key = decodeURIComponent(String(req.params.key ?? ''));
      if (!VALID_TEMPLATE_KEYS.has(key)) {
        throw new ValidationError('Noto‘g‘ri xabar shabloni kaliti.');
      }
      const parsed = templateUpdateSchema.parse(req.body);
      const saved = await botTemplatesService.saveTemplate(
        key as BotTemplateKey,
        parsed.body,
        extractBearerToken(req.headers.authorization),
      );
      res.json({
        ok: true,
        syncedToFirestore: saved.syncedToFirestore,
        error: saved.error ?? null,
        items: botTemplatesService.listAll(),
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRoutes.delete(
  '/bot-templates/:key',
  requireFirebaseAdmin,
  requireSuperAdminSession,
  async (req, res, next) => {
    try {
      const key = decodeURIComponent(String(req.params.key ?? ''));
      if (!VALID_TEMPLATE_KEYS.has(key)) {
        throw new ValidationError('Noto‘g‘ri xabar shabloni kaliti.');
      }
      const result = await botTemplatesService.resetTemplate(
        key as BotTemplateKey,
        extractBearerToken(req.headers.authorization),
      );
      res.json({
        ok: true,
        syncedToFirestore: result.syncedToFirestore,
        items: botTemplatesService.listAll(),
      });
    } catch (err) {
      next(err);
    }
  },
);
