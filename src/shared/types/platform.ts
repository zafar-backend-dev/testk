export const ALL_COLLECTIONS = [
  'users',
  'admins',
  'roles',
  'permissions',
  'advertisements',
  'advertisement_categories',
  'advertisement_templates',
  'channels',
  'wallets',
  'transactions',
  'payments',
  'payment_attempts',
  'pricing_plans',
  'notifications',
  'support_messages',
  'audit_logs',
  'system_settings',
] as const;

export type CollectionName = (typeof ALL_COLLECTIONS)[number];

export interface DriveFileMetadata {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  version?: string;
  md5Checksum?: string;
  modifiedTime?: string;
  createdTime?: string;
  parents?: string[];
  webViewLink?: string;
}

export interface DriveStructureSummary {
  rootFolderName: string;
  initialized: boolean;
  rootFolderId: string | null;
  folders: Record<string, string>;
  missingFolders: string[];
  dbFile: DriveFileMetadata | null;
  schemaFile: DriveFileMetadata | null;
}

export interface SessionInfo {
  user: {
    email: string;
    displayName: string;
    photoLink?: string;
    storageQuota?: {
      limit?: string;
      usage?: string;
      usageInDrive?: string;
    };
  };
  telegramChatId?: number | null;
  drive: {
    rootFolderName: string;
    initialized: boolean;
    rootFolderId: string | null;
    hasDbFile: boolean;
    dbFileId: string | null;
    missingFoldersCount: number;
  };
  admin: {
    isAdmin: boolean;
    roleCode: string | null;
    permissions: string[];
  };
  dbRevision: number | null;
}

export interface AdminOverviewData {
  admin: {
    adminId: string;
    email: string;
    roleCode: string;
    isOwner: boolean;
    permissions: string[];
  };
  database: {
    revision: number;
    schemaVersion: string;
    updatedAt: string;
    lastBackupAt: string | null;
    fileSizeBytes: number;
    sha256: string;
    concurrencyNote: string;
  };
  metrics: {
    users: number;
    admins: number;
    advertisements: number;
    pendingAds: number;
    channels: number;
    mediaAssets: number;
    auditLogs: number;
    transactions: number;
  };
  recentAuditLogs: Array<Record<string, unknown>>;
}

export interface BackupEntry {
  id: string;
  name: string;
  tier: 'daily' | 'weekly';
  sizeBytes: number;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
  md5Checksum?: string;
}

export interface MediaAssetRef {
  id?: string;
  telegramFileId?: string;
  telegramMessageId?: number;
  mediaUrl?: string;
  driveFileId?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  folder: 'images' | 'videos' | 'advertisements';
  webViewLink?: string;
  uploadedAt: string;
}

export interface BotDiagnostic {
  name: string;
  configured: boolean;
  webhookSecretConfigured: boolean;
  allowedIdsCount?: number;
  webAppUrl: string | null;
  botInfo: { id: number; username?: string; first_name: string } | null;
  webhookInfo: {
    url: string;
    pending_update_count: number;
    last_error_message?: string;
  } | null;
  error: string | null;
}

export interface SystemConfigResponse {
  env: {
    customerBotConfigured: boolean;
    adminBotConfigured: boolean;
    customerWebhookSecretConfigured: boolean;
    adminWebhookSecretConfigured: boolean;
    adminTelegramIdsCount: number;
    customerWebAppUrlConfigured: boolean;
    adminWebAppUrlConfigured: boolean;
    driveRootFolderName: string;
    adminAllowedEmailsCount: number;
    appUrl: string | null;
  };
  accountEmail: string | null;
  bots: {
    customer: BotDiagnostic;
    admin: BotDiagnostic;
  };
}

export interface CustomerWorkspaceData {
  identity: {
    userId: string;
    firstName: string;
    googleEmail?: string;
    telegramId?: number;
    chatId?: number;
    chatIdVerified?: boolean;
    username?: string;
  };
  driveConnected: boolean;
  driveInitialized?: boolean;
  revision?: number;
  advertisements: Array<{
    id: string;
    title: string;
    bodyText: string;
    targetUrl?: string;
    ctaLabel?: string;
    budgetAmount: number;
    currency: string;
    status: string;
    createdAt: string;
    media?: MediaAssetRef[];
  }>;
  channels: Array<Record<string, unknown>>;
  categories: Array<{ id: string; name: string; slug: string }>;
  pricingPlans: Array<{
    id: string;
    name: string;
    description: string;
    durationHours: number;
    priceAmount: number;
    currency: string;
  }>;
  wallet: {
    id: string;
    currency: string;
    balance: number;
    lockedBalance: number;
  } | null;
  transactions: Array<{
    id: string;
    type: string;
    amount: number;
    currency: string;
    description: string;
    status: string;
    createdAt: string;
  }>;
  notifications: Array<{
    id: string;
    title: string;
    message: string;
    status: string;
    createdAt: string;
  }>;
}

export interface AdminSettingsField {
  key: string;
  envName: string;
  label: string;
  group: 'telegram' | 'drive' | 'security';
  isSecret: boolean;
  description: string;
  configured: boolean;
  source: 'db' | 'env' | 'admin_panel' | 'default' | 'unset';
  value: string;
  maskedHint: string;
  isCustom?: boolean;
  updatedAt?: string;
}

export interface AdminSettingsResponse {
  fields: AdminSettingsField[];
  customFields?: AdminSettingsField[];
  managedByHost: {
    appUrl: string | null;
    geminiConfigured: boolean;
  };
  revision: number;
  storage?: {
    mode: 'db_and_firestore';
    syncedToFirestore: boolean;
    lastFirestoreSyncAt: string | null;
    syncError: string | null;
    envDisabled?: boolean;
  };
}
