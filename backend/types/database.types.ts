export type RecordStatus =
  | 'active'
  | 'inactive'
  | 'pending'
  | 'draft'
  | 'approved'
  | 'rejected'
  | 'published'
  | 'paused'
  | 'archived'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | 'suspended'
  | 'unread'
  | 'read'
  | 'open'
  | 'resolved';

export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: RecordStatus;
}

export interface UserRecord extends BaseRecord {
  telegramId?: number;
  googleEmail?: string;
  username?: string;
  firstName: string;
  lastName?: string;
  languageCode: string;
  phoneNumber?: string;
  isBlocked: boolean;
  lastSeenAt?: string;
}

export interface AdminRecord extends BaseRecord {
  email: string;
  telegramId?: number;
  displayName: string;
  roleId: string;
  isOwner: boolean;
  lastLoginAt?: string;
}

export interface RoleRecord extends BaseRecord {
  code: 'super_admin' | 'moderator' | 'finance_admin' | 'support_agent';
  name: string;
  description: string;
  permissionCodes: string[];
}

export interface PermissionRecord extends BaseRecord {
  code: string;
  module: string;
  description: string;
}

export interface MediaAssetRef {
  driveFileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  folder: 'images' | 'videos' | 'advertisements';
  webViewLink?: string;
  uploadedAt: string;
}

export interface AdvertisementRecord extends BaseRecord {
  userId: string;
  categoryId?: string;
  templateId?: string;
  title: string;
  bodyText: string;
  targetUrl?: string;
  ctaLabel?: string;
  channelIds: string[];
  pricingPlanId?: string;
  budgetAmount: number;
  currency: string;
  media: MediaAssetRef[];
  scheduledAt?: string;
  publishedAt?: string;
  rejectionReason?: string;
}

export interface AdvertisementCategoryRecord extends BaseRecord {
  slug: string;
  name: string;
  description?: string;
  sortOrder: number;
}

export interface AdvertisementTemplateRecord extends BaseRecord {
  name: string;
  categoryId?: string;
  bodyTemplate: string;
  defaultCtaLabel?: string;
  suggestedMediaType: 'none' | 'image' | 'video';
}

export interface ChannelRecord extends BaseRecord {
  telegramChatId: string;
  username?: string;
  title: string;
  categoryId?: string;
  subscribersCount: number;
  pricePerPost: number;
  currency: string;
  isVerified: boolean;
}

export interface WalletRecord extends BaseRecord {
  userId: string;
  currency: string;
  balance: number;
  lockedBalance: number;
}

export interface TransactionRecord extends BaseRecord {
  walletId: string;
  userId: string;
  type: 'deposit' | 'withdrawal' | 'ad_hold' | 'ad_charge' | 'refund' | 'adjustment';
  amount: number;
  currency: string;
  balanceBefore: number;
  balanceAfter: number;
  referenceId?: string;
  description: string;
}

export interface PaymentRecord extends BaseRecord {
  userId: string;
  walletId: string;
  provider: string;
  amount: number;
  currency: string;
  externalRef?: string;
  paidAt?: string;
}

export interface PaymentAttemptRecord extends BaseRecord {
  paymentId: string;
  provider: string;
  attemptNumber: number;
  errorCode?: string;
  errorMessage?: string;
  idempotencyKey?: string;
}

export interface PricingPlanRecord extends BaseRecord {
  name: string;
  description: string;
  durationHours: number;
  priceAmount: number;
  currency: string;
  isPinned: boolean;
  maxChannels: number;
}

export interface NotificationRecord extends BaseRecord {
  recipientType: 'user' | 'admin';
  recipientId: string;
  title: string;
  message: string;
  channel: 'in_app' | 'telegram' | 'both';
  relatedEntityType?: string;
  relatedEntityId?: string;
}

export interface SupportMessageRecord extends BaseRecord {
  userId: string;
  assignedAdminId?: string;
  senderRole: 'customer' | 'admin';
  subject: string;
  body: string;
  threadId: string;
}

export interface AuditLogRecord extends BaseRecord {
  actorType: 'admin' | 'customer' | 'system' | 'bot';
  actorId: string;
  actorEmail?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  ipAddress?: string;
  details: Record<string, unknown>;
}

export interface SystemSettingRecord extends BaseRecord {
  key: string;
  value: string | number | boolean | Record<string, unknown>;
  group: 'general' | 'drive' | 'telegram' | 'payments' | 'backup' | 'security';
  description: string;
  isSecret: boolean;
}

export interface IdempotencyEntry {
  key: string;
  method: string;
  path: string;
  statusCode: number;
  responseBody: Record<string, unknown>;
  createdAt: string;
}

export interface DatabaseMeta {
  schemaVersion: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  lastBackupAt?: string;
  lastBackupFileId?: string;
  driveRootFolderId?: string;
  driveDbFileId?: string;
  driveChecksum?: string;
  idempotencyKeys: IdempotencyEntry[];
  mediaIndex: MediaAssetRef[];
  concurrencyNote: string;
}

export interface DatabaseCollections {
  users: UserRecord[];
  admins: AdminRecord[];
  roles: RoleRecord[];
  permissions: PermissionRecord[];
  advertisements: AdvertisementRecord[];
  advertisement_categories: AdvertisementCategoryRecord[];
  advertisement_templates: AdvertisementTemplateRecord[];
  channels: ChannelRecord[];
  wallets: WalletRecord[];
  transactions: TransactionRecord[];
  payments: PaymentRecord[];
  payment_attempts: PaymentAttemptRecord[];
  pricing_plans: PricingPlanRecord[];
  notifications: NotificationRecord[];
  support_messages: SupportMessageRecord[];
  audit_logs: AuditLogRecord[];
  system_settings: SystemSettingRecord[];
}

export type CollectionName = keyof DatabaseCollections;

export interface DatabaseDocument extends DatabaseCollections {
  _meta: DatabaseMeta;
}

export const ALL_COLLECTIONS: readonly CollectionName[] = [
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

export const DRIVE_FOLDER_PATHS = [
  'frontend',
  'frontend/customer',
  'frontend/admin',
  'backend',
  'backend/api',
  'backend/services',
  'backend/middleware',
  'backend/repositories',
  'telegram-bots',
  'telegram-bots/customer-bot',
  'telegram-bots/admin-bot',
  'database',
  'uploads',
  'uploads/images',
  'uploads/videos',
  'uploads/advertisements',
  'backups',
  'backups/daily',
  'backups/weekly',
  'documentation',
  'logs',
] as const;

export type DriveFolderPath = (typeof DRIVE_FOLDER_PATHS)[number];
