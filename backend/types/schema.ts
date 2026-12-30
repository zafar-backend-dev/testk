import { z } from 'zod';
import {
  ALL_COLLECTIONS,
  type DatabaseDocument,
  type PermissionRecord,
  type RoleRecord,
  type SystemSettingRecord,
} from './database.types.ts';

export const SCHEMA_VERSION = '1.0.0';

const recordStatusSchema = z.enum([
  'active',
  'inactive',
  'pending',
  'draft',
  'approved',
  'rejected',
  'published',
  'paused',
  'archived',
  'completed',
  'failed',
  'cancelled',
  'refunded',
  'suspended',
  'unread',
  'read',
  'open',
  'resolved',
]);

const baseRecordSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  status: recordStatusSchema,
}).passthrough();

const idempotencyEntrySchema = z.object({
  key: z.string().min(1),
  method: z.string().min(1),
  path: z.string().min(1),
  statusCode: z.number().int(),
  responseBody: z.record(z.string(), z.unknown()),
  createdAt: z.string().min(1),
});

const mediaAssetRefSchema = z.object({
  driveFileId: z.string().min(1),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().nonnegative(),
  folder: z.enum(['images', 'videos', 'advertisements']),
  webViewLink: z.string().optional(),
  uploadedAt: z.string().min(1),
});

export const databaseMetaSchema = z.object({
  schemaVersion: z.string().min(1),
  revision: z.number().int().nonnegative(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  lastBackupAt: z.string().optional(),
  lastBackupFileId: z.string().optional(),
  driveRootFolderId: z.string().optional(),
  driveDbFileId: z.string().optional(),
  driveChecksum: z.string().optional(),
  idempotencyKeys: z.array(idempotencyEntrySchema),
  mediaIndex: z.array(mediaAssetRefSchema),
  concurrencyNote: z.string(),
});

export const databaseDocumentSchema = z.object({
  _meta: databaseMetaSchema,
  users: z.array(baseRecordSchema),
  admins: z.array(baseRecordSchema),
  roles: z.array(baseRecordSchema),
  permissions: z.array(baseRecordSchema),
  advertisements: z.array(baseRecordSchema),
  advertisement_categories: z.array(baseRecordSchema),
  advertisement_templates: z.array(baseRecordSchema),
  channels: z.array(baseRecordSchema),
  wallets: z.array(baseRecordSchema),
  transactions: z.array(baseRecordSchema),
  payments: z.array(baseRecordSchema),
  payment_attempts: z.array(baseRecordSchema),
  pricing_plans: z.array(baseRecordSchema),
  notifications: z.array(baseRecordSchema),
  support_messages: z.array(baseRecordSchema),
  audit_logs: z.array(baseRecordSchema),
  system_settings: z.array(baseRecordSchema),
});

export const collectionNameSchema = z.enum(ALL_COLLECTIONS as unknown as [string, ...string[]]);

export function createInitialPermissions(now: string): PermissionRecord[] {
  const specs: Array<{ code: string; module: string; description: string }> = [
    { code: 'dashboard.view', module: 'dashboard', description: 'View admin overview metrics' },
    { code: 'drive.manage', module: 'drive', description: 'Initialize folders and sync files to Google Drive' },
    { code: 'database.read', module: 'database', description: 'Read collections from database/db.json' },
    { code: 'database.write', module: 'database', description: 'Create and update records in database/db.json' },
    { code: 'backups.manage', module: 'backups', description: 'Create and restore database backups' },
    { code: 'media.upload', module: 'media', description: 'Upload images, videos, and ad assets to Drive' },
    { code: 'ads.moderate', module: 'advertisements', description: 'Approve, reject, and publish advertisements' },
    { code: 'channels.manage', module: 'channels', description: 'Manage Telegram channels and pricing' },
    { code: 'finance.manage', module: 'finance', description: 'Manage wallets, transactions, and payments' },
    { code: 'support.reply', module: 'support', description: 'Reply to customer support threads' },
    { code: 'audit.view', module: 'security', description: 'Inspect system audit logs' },
    { code: 'admins.manage', module: 'security', description: 'Manage admin accounts, roles, and settings' },
  ];

  return specs.map((spec) => ({
    id: `perm_${spec.code.replace(/\./g, '_')}`,
    createdAt: now,
    updatedAt: now,
    status: 'active',
    ...spec,
  }));
}

export function createInitialRoles(now: string): RoleRecord[] {
  return [
    {
      id: 'role_super_admin',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      code: 'super_admin',
      name: 'Super Admin',
      description: 'Full administrative access across Google Drive, database, bots, and security.',
      permissionCodes: [
        'dashboard.view',
        'drive.manage',
        'database.read',
        'database.write',
        'backups.manage',
        'media.upload',
        'ads.moderate',
        'channels.manage',
        'finance.manage',
        'support.reply',
        'audit.view',
        'admins.manage',
      ],
    },
    {
      id: 'role_moderator',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      code: 'moderator',
      name: 'Moderator',
      description: 'Review advertisements, manage templates, and inspect channels.',
      permissionCodes: ['dashboard.view', 'database.read', 'ads.moderate', 'media.upload'],
    },
    {
      id: 'role_finance_admin',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      code: 'finance_admin',
      name: 'Finance Admin',
      description: 'Manage wallets, transactions, pricing plans, and payment logs.',
      permissionCodes: ['dashboard.view', 'database.read', 'finance.manage', 'audit.view'],
    },
    {
      id: 'role_support_agent',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      code: 'support_agent',
      name: 'Support Agent',
      description: 'Handle customer support threads and notifications.',
      permissionCodes: ['dashboard.view', 'database.read', 'support.reply'],
    },
  ];
}

export function createInitialSystemSettings(
  now: string,
  rootFolderName = 'AD_PLATFORM',
): SystemSettingRecord[] {
  return [
    {
      id: 'set_platform_name',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      key: 'platform.name',
      value: 'AD Platform',
      group: 'general',
      description: 'Display name of the Telegram advertising platform',
      isSecret: false,
    },
    {
      id: 'set_drive_root',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      key: 'drive.rootFolderName',
      value: rootFolderName,
      group: 'drive',
      description: 'Root Google Drive folder containing all platform modules and db.json',
      isSecret: false,
    },
    {
      id: 'set_backup_retention',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      key: 'backup.retentionDays',
      value: 30,
      group: 'backup',
      description: 'Number of days to retain automated daily backups in Drive',
      isSecret: false,
    },
    {
      id: 'set_default_currency',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      key: 'payments.defaultCurrency',
      value: 'UZS',
      group: 'payments',
      description: 'Default currency for pricing plans, wallets, and transactions',
      isSecret: false,
    },
  ];
}

export function createInitialDatabaseDocument(
  ownerEmail: string,
  ownerName: string,
  driveRootFolderId?: string,
  driveDbFileId?: string,
  rootFolderName = 'AD_PLATFORM',
): DatabaseDocument {
  const now = new Date().toISOString();
  const normalizedEmail = ownerEmail.trim().toLowerCase();

  return {
    _meta: {
      schemaVersion: SCHEMA_VERSION,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      driveRootFolderId,
      driveDbFileId,
      idempotencyKeys: [],
      mediaIndex: [],
      concurrencyNote:
        'Google Drive is object storage without ACID transactions. Writes are serialized per server process and guarded with optimistic revision and modifiedTime checks.',
    },
    users: [],
    admins: [
      {
        id: 'admin_owner',
        createdAt: now,
        updatedAt: now,
        status: 'active',
        email: normalizedEmail,
        displayName: ownerName || normalizedEmail.split('@')[0],
        roleId: 'role_super_admin',
        isOwner: true,
        lastLoginAt: now,
      },
    ],
    roles: createInitialRoles(now),
    permissions: createInitialPermissions(now),
    advertisements: [],
    advertisement_categories: [],
    advertisement_templates: [],
    channels: [],
    wallets: [],
    transactions: [],
    payments: [],
    payment_attempts: [],
    pricing_plans: [],
    notifications: [],
    support_messages: [],
    audit_logs: [
      {
        id: `audit_${Date.now()}`,
        createdAt: now,
        updatedAt: now,
        status: 'completed',
        actorType: 'system',
        actorId: 'bootstrap',
        actorEmail: normalizedEmail,
        action: 'database.initialized',
        resourceType: 'database',
        resourceId: driveDbFileId ?? 'db.json',
        details: {
          schemaVersion: SCHEMA_VERSION,
          ownerEmail: normalizedEmail,
        },
      },
    ],
    system_settings: createInitialSystemSettings(now, rootFolderName),
  };
}
