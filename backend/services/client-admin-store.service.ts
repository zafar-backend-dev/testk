import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { customerDirectory } from './customer-directory.service.ts';

const DB_DIR = path.resolve(process.cwd(), 'database');
const DATA_FILE = path.join(DB_DIR, 'client-admin-data.json');

export type ClientAdminCollection =
  | 'advertisements'
  | 'channels'
  | 'users'
  | 'wallets'
  | 'transactions'
  | 'payments'
  | 'media_assets'
  | 'pricing_plans'
  | 'publishing_jobs'
  | 'ad_templates'
  | 'notifications'
  | 'support_tickets'
  | 'staff_members'
  | 'activity_logs'
  | 'moderation_history'
  | 'customer_notes';

export type StaffRole = 'client_admin' | 'moderator' | 'finance_admin';

export type StaffPermission =
  | 'dashboard.view'
  | 'ads.manage'
  | 'moderation.manage'
  | 'customers.manage'
  | 'finance.view'
  | 'finance.manage'
  | 'pricing.manage'
  | 'channels.manage'
  | 'media.manage'
  | 'publishing.manage'
  | 'templates.manage'
  | 'notifications.manage'
  | 'support.manage'
  | 'analytics.view'
  | 'staff.manage'
  | 'activity.view'
  | 'settings.manage';

export const ROLE_DEFAULT_PERMISSIONS: Record<StaffRole, StaffPermission[]> = {
  client_admin: [
    'dashboard.view',
    'ads.manage',
    'moderation.manage',
    'customers.manage',
    'finance.view',
    'finance.manage',
    'pricing.manage',
    'channels.manage',
    'media.manage',
    'publishing.manage',
    'templates.manage',
    'notifications.manage',
    'support.manage',
    'analytics.view',
    'staff.manage',
    'activity.view',
    'settings.manage',
  ],
  moderator: [
    'dashboard.view',
    'ads.manage',
    'moderation.manage',
    'customers.manage',
    'media.manage',
    'publishing.manage',
    'templates.manage',
    'notifications.manage',
    'support.manage',
    'activity.view',
  ],
  finance_admin: [
    'dashboard.view',
    'customers.manage',
    'finance.view',
    'finance.manage',
    'pricing.manage',
    'analytics.view',
    'notifications.manage',
    'activity.view',
  ],
};

export interface ClientAdminSettings {
  profile: {
    displayName: string;
    phone: string;
    note: string;
  };
  interface: {
    compactCards: boolean;
    defaultPageSize: number;
    defaultLanding: string;
  };
  notifications: {
    newAd: boolean;
    newCustomer: boolean;
    newPayment: boolean;
    publishError: boolean;
    supportTicket: boolean;
  };
  ads: {
    defaultCurrency: 'UZS' | 'USD';
    defaultDurationDays: number;
    requireMedia: boolean;
    allowLinks: boolean;
  };
  moderation: {
    autoSpamCheck: boolean;
    checkDuplicates: boolean;
    maxLinksPerAd: number;
    blockedWords: string[];
  };
  publishing: {
    preventDuplicatePublish: boolean;
    autoRetryFailed: boolean;
    defaultButtonLabel: string;
  };
  locale: {
    currency: 'UZS' | 'USD';
    timezone: string;
    dateFormat: 'dd.MM.yyyy' | 'yyyy-MM-dd' | 'dd/MM/yyyy';
    timeFormat: '24h' | '12h';
  };
}

interface ClientAdminStoreDoc {
  version: number;
  updatedAt: string;
  advertisements: Array<Record<string, unknown>>;
  channels: Array<Record<string, unknown>>;
  users: Array<Record<string, unknown>>;
  wallets: Array<Record<string, unknown>>;
  transactions: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  media_assets: Array<Record<string, unknown>>;
  pricing_plans: Array<Record<string, unknown>>;
  publishing_jobs: Array<Record<string, unknown>>;
  ad_templates: Array<Record<string, unknown>>;
  notifications: Array<Record<string, unknown>>;
  support_tickets: Array<Record<string, unknown>>;
  staff_members: Array<Record<string, unknown>>;
  activity_logs: Array<Record<string, unknown>>;
  moderation_history: Array<Record<string, unknown>>;
  customer_notes: Array<Record<string, unknown>>;
  client_settings: ClientAdminSettings;
}

export function defaultClientSettings(): ClientAdminSettings {
  return {
    profile: {
      displayName: '',
      phone: '',
      note: '',
    },
    interface: {
      compactCards: false,
      defaultPageSize: 15,
      defaultLanding: 'dashboard',
    },
    notifications: {
      newAd: true,
      newCustomer: true,
      newPayment: true,
      publishError: true,
      supportTicket: true,
    },
    ads: {
      defaultCurrency: 'UZS',
      defaultDurationDays: 7,
      requireMedia: false,
      allowLinks: true,
    },
    moderation: {
      autoSpamCheck: true,
      checkDuplicates: true,
      maxLinksPerAd: 2,
      blockedWords: ['kazino', '1xbet', 'stavka', 'piramida'],
    },
    publishing: {
      preventDuplicatePublish: true,
      autoRetryFailed: false,
      defaultButtonLabel: 'Batafsil',
    },
    locale: {
      currency: 'UZS',
      timezone: 'Asia/Tashkent',
      dateFormat: 'dd.MM.yyyy',
      timeFormat: '24h',
    },
  };
}

function mergeSettings(raw?: Partial<ClientAdminSettings>): ClientAdminSettings {
  const base = defaultClientSettings();
  if (!raw || typeof raw !== 'object') return base;
  return {
    profile: { ...base.profile, ...(raw.profile ?? {}) },
    interface: { ...base.interface, ...(raw.interface ?? {}) },
    notifications: { ...base.notifications, ...(raw.notifications ?? {}) },
    ads: { ...base.ads, ...(raw.ads ?? {}) },
    moderation: {
      ...base.moderation,
      ...(raw.moderation ?? {}),
      blockedWords: Array.isArray(raw.moderation?.blockedWords)
        ? raw.moderation.blockedWords.map((w) => String(w).trim()).filter(Boolean)
        : base.moderation.blockedWords,
    },
    publishing: { ...base.publishing, ...(raw.publishing ?? {}) },
    locale: { ...base.locale, ...(raw.locale ?? {}) },
  };
}

function emptyStore(): ClientAdminStoreDoc {
  return {
    version: 2,
    updatedAt: new Date().toISOString(),
    advertisements: [],
    channels: [],
    users: [],
    wallets: [],
    transactions: [],
    payments: [],
    media_assets: [],
    pricing_plans: [],
    publishing_jobs: [],
    ad_templates: [],
    notifications: [],
    support_tickets: [],
    staff_members: [],
    activity_logs: [],
    moderation_history: [],
    customer_notes: [],
    client_settings: defaultClientSettings(),
  };
}

function readStore(): ClientAdminStoreDoc {
  try {
    if (!fs.existsSync(DATA_FILE)) return emptyStore();
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ClientAdminStoreDoc>;
    const base = emptyStore();
    return {
      version: 2,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : base.updatedAt,
      advertisements: Array.isArray(parsed.advertisements) ? parsed.advertisements : [],
      channels: Array.isArray(parsed.channels) ? parsed.channels : [],
      users: Array.isArray(parsed.users) ? parsed.users : [],
      wallets: Array.isArray(parsed.wallets) ? parsed.wallets : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      media_assets: Array.isArray(parsed.media_assets) ? parsed.media_assets : [],
      pricing_plans: Array.isArray(parsed.pricing_plans) ? parsed.pricing_plans : [],
      publishing_jobs: Array.isArray(parsed.publishing_jobs) ? parsed.publishing_jobs : [],
      ad_templates: Array.isArray(parsed.ad_templates) ? parsed.ad_templates : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      support_tickets: Array.isArray(parsed.support_tickets) ? parsed.support_tickets : [],
      staff_members: Array.isArray(parsed.staff_members) ? parsed.staff_members : [],
      activity_logs: Array.isArray(parsed.activity_logs) ? parsed.activity_logs : [],
      moderation_history: Array.isArray(parsed.moderation_history) ? parsed.moderation_history : [],
      customer_notes: Array.isArray(parsed.customer_notes) ? parsed.customer_notes : [],
      client_settings: mergeSettings(parsed.client_settings),
    };
  } catch {
    return emptyStore();
  }
}

function writeStore(doc: ClientAdminStoreDoc): void {
  fs.mkdirSync(DB_DIR, { recursive: true });
  doc.updatedAt = new Date().toISOString();
  const tmpFile = `${DATA_FILE}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(doc, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function isSameDay(iso: unknown, dayKey: string): boolean {
  if (typeof iso !== 'string' || !iso) return false;
  return iso.slice(0, 10) === dayKey;
}

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi);
  return matches ? [...new Set(matches)] : [];
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function appendActivity(
  doc: ClientAdminStoreDoc,
  input: {
    actorChatId?: number | string;
    actorName?: string;
    actorRole?: string;
    action: string;
    targetType: string;
    targetId?: string;
    result: 'success' | 'failed';
    summary: string;
    metadata?: Record<string, unknown>;
  },
): void {
  const now = new Date().toISOString();
  doc.activity_logs.unshift({
    id: makeId('act'),
    actorChatId: input.actorChatId ?? null,
    actorName: input.actorName ?? 'Client Admin',
    actorRole: input.actorRole ?? 'client_admin',
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId ?? '',
    result: input.result,
    summary: input.summary,
    metadata: input.metadata ?? {},
    createdAt: now,
  });
  if (doc.activity_logs.length > 500) {
    doc.activity_logs = doc.activity_logs.slice(0, 500);
  }
}

function appendNotification(
  doc: ClientAdminStoreDoc,
  input: {
    type:
      | 'new_ad'
      | 'new_customer'
      | 'new_payment'
      | 'payment_error'
      | 'moderation'
      | 'publish_error'
      | 'system'
      | 'support';
    title: string;
    message: string;
    targetType?: string;
    targetId?: string;
  },
): void {
  const now = new Date().toISOString();
  doc.notifications.unshift({
    id: makeId('ntf'),
    type: input.type,
    title: input.title,
    message: input.message,
    targetType: input.targetType ?? '',
    targetId: input.targetId ?? '',
    isRead: false,
    createdAt: now,
  });
  if (doc.notifications.length > 300) {
    doc.notifications = doc.notifications.slice(0, 300);
  }
}

export interface ActorInfo {
  chatId: number;
  name: string;
  role: string;
  ip?: string;
}

export const clientAdminStore = {
  // ------------------------------------------------------------------
  // Permissions & Staff resolution
  // ------------------------------------------------------------------
  getStaffRecord(chatId: number): Record<string, unknown> | null {
    const doc = readStore();
    return doc.staff_members.find((s) => Number(s.chatId) === chatId) ?? null;
  },

  resolvePermissionsForChatId(
    chatId: number,
    isAllowlistedAdmin: boolean,
    isSuperAdmin: boolean,
  ): { role: StaffRole; permissions: StaffPermission[]; active: boolean } {
    if (isSuperAdmin) {
      return {
        role: 'client_admin',
        permissions: ROLE_DEFAULT_PERMISSIONS.client_admin,
        active: true,
      };
    }
    const staff = this.getStaffRecord(chatId);
    if (staff) {
      const roleRaw = String(staff.role ?? 'client_admin');
      const role: StaffRole =
        roleRaw === 'moderator' || roleRaw === 'finance_admin' ? roleRaw : 'client_admin';
      const active = staff.status !== 'inactive' && staff.status !== 'blocked';
      const explicitPerms = Array.isArray(staff.permissions)
        ? (staff.permissions.filter((p) =>
            ROLE_DEFAULT_PERMISSIONS.client_admin.includes(p as StaffPermission),
          ) as StaffPermission[])
        : null;
      return {
        role,
        permissions: explicitPerms && explicitPerms.length > 0 ? explicitPerms : ROLE_DEFAULT_PERMISSIONS[role],
        active,
      };
    }
    if (isAllowlistedAdmin) {
      return {
        role: 'client_admin',
        permissions: ROLE_DEFAULT_PERMISSIONS.client_admin,
        active: true,
      };
    }
    return {
      role: 'moderator',
      permissions: [],
      active: false,
    };
  },

  // ------------------------------------------------------------------
  // Generic read & backwards compatibility
  // ------------------------------------------------------------------
  listCollection(name: ClientAdminCollection): Array<Record<string, unknown>> {
    const doc = readStore();
    const list = doc[name];
    return [...list].sort((a, b) =>
      String(b.updatedAt ?? b.createdAt ?? b.uploadedAt ?? '').localeCompare(
        String(a.updatedAt ?? a.createdAt ?? a.uploadedAt ?? ''),
      ),
    );
  },

  getOverview() {
    return this.getDashboard();
  },

  // ------------------------------------------------------------------
  // 1. Dashboard aggregation
  // ------------------------------------------------------------------
  getDashboard() {
    const doc = readStore();
    const todayKey = new Date().toISOString().slice(0, 10);

    const statusCount = (statuses: string[]) =>
      doc.advertisements.filter((a) => statuses.includes(String(a.status ?? 'new'))).length;

    const successfulPayments = doc.payments.filter(
      (p) => String(p.status) === 'succeeded' || String(p.status) === 'completed',
    );
    const totalRevenue = successfulPayments.reduce((s, p) => s + Number(p.amount ?? 0), 0);
    const todayRevenue = successfulPayments
      .filter((p) => isSameDay(p.createdAt, todayKey))
      .reduce((s, p) => s + Number(p.amount ?? 0), 0);

    const totalBalances = doc.wallets.reduce((s, w) => s + Number(w.balance ?? 0), 0);
    const positiveBalanceUsers = doc.wallets.filter((w) => Number(w.balance ?? 0) > 0).length;

    // 7-day ads & revenue dynamics
    const days: Array<{ date: string; label: string; ads: number; revenue: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = key.slice(5); // MM-DD
      const ads = doc.advertisements.filter((a) => isSameDay(a.createdAt, key)).length;
      const revenue = successfulPayments
        .filter((p) => isSameDay(p.createdAt, key))
        .reduce((s, p) => s + Number(p.amount ?? 0), 0);
      days.push({ date: key, label, ads, revenue });
    }

    // Most active customers
    const adsByUser = new Map<string, number>();
    for (const ad of doc.advertisements) {
      const key = String(ad.userId ?? ad.customerChatId ?? ad.authorChatId ?? '');
      if (key) adsByUser.set(key, (adsByUser.get(key) ?? 0) + 1);
    }
    const topCustomers = [...doc.users]
      .map((u) => {
        const uid = String(u.telegramId ?? u.chatId ?? u.id ?? '');
        return {
          id: String(u.id ?? uid),
          chatId: Number(u.telegramId ?? u.chatId ?? 0),
          name: String(u.displayName ?? `Mijoz ${uid}`),
          username: String(u.username ?? ''),
          adsCount: adsByUser.get(uid) ?? adsByUser.get(String(u.id ?? '')) ?? 0,
        };
      })
      .sort((a, b) => b.adsCount - a.adsCount)
      .slice(0, 5);

    // Top categories
    const catMap = new Map<string, number>();
    for (const ad of doc.advertisements) {
      const cat = String(ad.category ?? 'Umumiy').trim() || 'Umumiy';
      catMap.set(cat, (catMap.get(cat) ?? 0) + 1);
    }
    const topCategories = [...catMap.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const recentAds = [...doc.advertisements]
      .sort((a, b) =>
        String(b.updatedAt ?? b.createdAt ?? '').localeCompare(
          String(a.updatedAt ?? a.createdAt ?? ''),
        ),
      )
      .slice(0, 6);

    const recentPayments = [...doc.payments]
      .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
      .slice(0, 5);

    const recentActivities = doc.activity_logs.slice(0, 8);
    const unreadNotifications = doc.notifications.filter((n) => !n.isRead).length;

    return {
      counts: {
        advertisements: doc.advertisements.length,
        todayAds: doc.advertisements.filter((a) => isSameDay(a.createdAt, todayKey)).length,
        publishedAds: statusCount(['published']),
        moderationAds: statusCount(['new', 'pending', 'moderation']),
        approvedAds: statusCount(['approved', 'ready_to_publish']),
        rejectedAds: statusCount(['rejected']),
        expiredAds: statusCount(['expired']),
        archivedAds: statusCount(['archived']),
        channels: doc.channels.length,
        activeChannels: doc.channels.filter((c) => c.status !== 'inactive').length,
        users: doc.users.length,
        activeUsers: doc.users.filter((u) => u.status !== 'blocked').length,
        todayUsers: doc.users.filter((u) => isSameDay(u.createdAt, todayKey)).length,
        media_assets: doc.media_assets.length,
        payments: doc.payments.length,
        transactions: doc.transactions.length,
        pricingPlans: doc.pricing_plans.length,
        openTickets: doc.support_tickets.filter((t) =>
          ['new', 'pending'].includes(String(t.status ?? 'new')),
        ).length,
        unreadNotifications,
      },
      finance: {
        totalRevenue,
        todayRevenue,
        totalBalances,
        positiveBalanceUsers,
        currency: doc.client_settings.locale.currency,
      },
      dynamics: days,
      topCustomers,
      topCategories,
      recentAds,
      recentPayments,
      recentActivities,
    };
  },

  // ------------------------------------------------------------------
  // 2. Telegram User recording
  // ------------------------------------------------------------------
  recordTelegramUser(user: {
    id: number;
    first_name: string;
    last_name?: string;
    username?: string;
  }): void {
    customerDirectory.recordTelegramUser(user);
    const doc = readStore();
    const fullName =
      [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || `Mijoz ${user.id}`;
    const existingIdx = doc.users.findIndex((u) => Number(u.telegramId ?? u.chatId) === user.id);
    const now = new Date().toISOString();
    if (existingIdx >= 0) {
      doc.users[existingIdx] = {
        ...doc.users[existingIdx],
        displayName: fullName,
        firstName: user.first_name,
        lastName: user.last_name ?? '',
        username: user.username ?? doc.users[existingIdx].username ?? '',
        telegramId: user.id,
        chatId: user.id,
        lastActiveAt: now,
        updatedAt: now,
      };
    } else {
      doc.users.unshift({
        id: `tg_${user.id}`,
        displayName: fullName,
        firstName: user.first_name,
        lastName: user.last_name ?? '',
        username: user.username ?? '',
        telegramId: user.id,
        chatId: user.id,
        status: 'active',
        lastActiveAt: now,
        createdAt: now,
        updatedAt: now,
      });
      if (doc.client_settings.notifications.newCustomer) {
        appendNotification(doc, {
          type: 'new_customer',
          title: 'Yangi mijoz',
          message: `${fullName} (${user.id}) tizimga qo‘shildi.`,
          targetType: 'user',
          targetId: `tg_${user.id}`,
        });
      }
    }
    writeStore(doc);
  },

  // ------------------------------------------------------------------
  // 3. Advertisements CRUD + Moderation checks
  // ------------------------------------------------------------------
  analyzeAdForModeration(adId: string) {
    const doc = readStore();
    const target = doc.advertisements.find((a) => String(a.id) === adId);
    if (!target) return null;
    const text = `${String(target.title ?? '')} ${String(target.body ?? target.description ?? '')}`;
    const normalized = normalizeText(text);
    const urls = extractUrls(text);
    const mediaIds = Array.isArray(target.mediaFileIds)
      ? target.mediaFileIds
      : target.mediaFileId
        ? [target.mediaFileId]
        : [];
    const blockedWords = doc.client_settings.moderation.blockedWords ?? [];
    const foundBlocked = blockedWords.filter(
      (w) => w && normalized.includes(w.toLowerCase()),
    );
    const duplicates = doc.advertisements
      .filter((other) => String(other.id) !== adId)
      .filter((other) => {
        const otherNorm = normalizeText(
          `${String(other.title ?? '')} ${String(other.body ?? other.description ?? '')}`,
        );
        return otherNorm.length > 12 && otherNorm === normalized;
      })
      .map((d) => ({
        id: String(d.id),
        title: String(d.title ?? 'Nomsiz'),
        status: String(d.status ?? 'new'),
      }));

    return {
      adId,
      urls,
      mediaCount: mediaIds.length,
      blockedWordsFound: foundBlocked,
      duplicateAds: duplicates,
      linkLimitExceeded: urls.length > doc.client_settings.moderation.maxLinksPerAd,
      flags: [
        ...(foundBlocked.length > 0 ? ['taqiqlangan_soz'] : []),
        ...(duplicates.length > 0 ? ['takroriy_elon'] : []),
        ...(urls.length > doc.client_settings.moderation.maxLinksPerAd ? ['kop_havola'] : []),
      ],
    };
  },

  createAdvertisement(
    input: {
      title: string;
      body: string;
      category?: string;
      budgetAmount?: number;
      currency?: 'UZS' | 'USD';
      customerChatId?: number;
      customerName?: string;
      customerUsername?: string;
      planId?: string;
      channelId?: string;
      targetUrl?: string;
      buttonText?: string;
      mediaFileIds?: string[];
      expiresAt?: string;
    },
    actor: ActorInfo,
  ) {
    const doc = readStore();
    const now = new Date().toISOString();
    const plan = input.planId
      ? doc.pricing_plans.find((p) => String(p.id) === input.planId)
      : undefined;
    const channel = input.channelId
      ? doc.channels.find((c) => String(c.id) === input.channelId)
      : undefined;
    const ad: Record<string, unknown> = {
      id: makeId('ad'),
      title: input.title,
      body: input.body,
      category: input.category ?? 'Umumiy',
      budgetAmount: input.budgetAmount ?? 0,
      currency: input.currency ?? doc.client_settings.ads.defaultCurrency,
      customerChatId: input.customerChatId ?? null,
      customerName: input.customerName ?? 'Admin yaratgan',
      customerUsername: input.customerUsername ?? '',
      planId: input.planId ?? '',
      planName: plan ? String(plan.name ?? '') : '',
      channelId: input.channelId ?? '',
      channelTitle: channel ? String(channel.title ?? '') : '',
      targetUrl: input.targetUrl ?? '',
      buttonText: input.buttonText ?? doc.client_settings.publishing.defaultButtonLabel,
      mediaFileIds: input.mediaFileIds ?? [],
      status: 'new',
      publishedUrl: '',
      publishedMessageId: null,
      rejectionReason: '',
      expiresAt:
        input.expiresAt ??
        new Date(
          Date.now() + doc.client_settings.ads.defaultDurationDays * 86400_000,
        ).toISOString(),
      createdAt: now,
      updatedAt: now,
    };
    doc.advertisements.unshift(ad);
    if (doc.client_settings.notifications.newAd) {
      appendNotification(doc, {
        type: 'new_ad',
        title: 'Yangi e’lon yaratildi',
        message: `"${input.title}" e’loni moderatsiya navbatiga tushdi.`,
        targetType: 'advertisement',
        targetId: String(ad.id),
      });
    }
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'ad.created',
      targetType: 'advertisement',
      targetId: String(ad.id),
      result: 'success',
      summary: `Yangi e’lon qo‘shildi: "${input.title}"`,
    });
    writeStore(doc);
    return ad;
  },

  updateAdvertisement(
    adId: string,
    patch: Record<string, unknown>,
    actor: ActorInfo,
  ): Record<string, unknown> | null {
    const doc = readStore();
    const idx = doc.advertisements.findIndex((a) => String(a.id) === adId);
    if (idx < 0) return null;
    const prev = doc.advertisements[idx];
    const now = new Date().toISOString();

    if (typeof patch.planId === 'string' && patch.planId) {
      const plan = doc.pricing_plans.find((p) => String(p.id) === patch.planId);
      if (plan) patch.planName = String(plan.name ?? '');
    }
    if (typeof patch.channelId === 'string' && patch.channelId) {
      const ch = doc.channels.find((c) => String(c.id) === patch.channelId);
      if (ch) patch.channelTitle = String(ch.title ?? '');
    }

    doc.advertisements[idx] = {
      ...prev,
      ...patch,
      updatedAt: now,
    };
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'ad.updated',
      targetType: 'advertisement',
      targetId: adId,
      result: 'success',
      summary: `E’lon tahrirlandi: "${String(doc.advertisements[idx].title ?? adId)}"`,
    });
    writeStore(doc);
    return doc.advertisements[idx];
  },

  updateAdvertisementStatus(
    adId: string,
    status: string,
    actor?: ActorInfo,
    reason?: string,
    note?: string,
  ): Record<string, unknown> | null {
    const doc = readStore();
    const idx = doc.advertisements.findIndex((a) => String(a.id) === adId);
    if (idx < 0) return null;
    const now = new Date().toISOString();
    const prev = doc.advertisements[idx];
    const prevStatus = String(prev.status ?? 'new');

    doc.advertisements[idx] = {
      ...prev,
      status,
      ...(status === 'rejected' && reason ? { rejectionReason: reason } : {}),
      ...(status === 'approved' ? { rejectionReason: '' } : {}),
      ...(note ? { moderationNote: note } : {}),
      updatedAt: now,
    };

    doc.moderation_history.unshift({
      id: makeId('mod'),
      adId,
      adTitle: String(prev.title ?? adId),
      fromStatus: prevStatus,
      toStatus: status,
      reason: reason ?? '',
      note: note ?? '',
      moderatorChatId: actor?.chatId ?? null,
      moderatorName: actor?.name ?? 'Client Admin',
      createdAt: now,
    });

    if (actor) {
      appendActivity(doc, {
        actorChatId: actor.chatId,
        actorName: actor.name,
        actorRole: actor.role,
        action: `ad.status.${status}`,
        targetType: 'advertisement',
        targetId: adId,
        result: 'success',
        summary: `E’lon statusi: ${prevStatus} → ${status}${reason ? ` (${reason})` : ''}`,
      });
    }

    writeStore(doc);
    return doc.advertisements[idx];
  },

  extendAdvertisement(adId: string, days: number, actor: ActorInfo) {
    const doc = readStore();
    const idx = doc.advertisements.findIndex((a) => String(a.id) === adId);
    if (idx < 0) return null;
    const prev = doc.advertisements[idx];
    const baseMs =
      typeof prev.expiresAt === 'string' && Date.parse(prev.expiresAt) > Date.now()
        ? Date.parse(prev.expiresAt)
        : Date.now();
    const nextExpires = new Date(baseMs + days * 86400_000).toISOString();
    doc.advertisements[idx] = {
      ...prev,
      expiresAt: nextExpires,
      ...(prev.status === 'expired' ? { status: 'approved' } : {}),
      updatedAt: new Date().toISOString(),
    };
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'ad.extended',
      targetType: 'advertisement',
      targetId: adId,
      result: 'success',
      summary: `E’lon muddati +${days} kunga uzaytirildi`,
    });
    writeStore(doc);
    return doc.advertisements[idx];
  },

  deleteAdvertisement(adId: string, actor: ActorInfo): boolean {
    const doc = readStore();
    const target = doc.advertisements.find((a) => String(a.id) === adId);
    if (!target) return false;
    doc.advertisements = doc.advertisements.filter((a) => String(a.id) !== adId);
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'ad.deleted',
      targetType: 'advertisement',
      targetId: adId,
      result: 'success',
      summary: `E’lon o‘chirildi: "${String(target.title ?? adId)}"`,
    });
    writeStore(doc);
    return true;
  },

  // ------------------------------------------------------------------
  // 4. Customers + Notes + Block/Unblock
  // ------------------------------------------------------------------
  getCustomerDetail(customerIdOrChatId: string) {
    const doc = readStore();
    const user = doc.users.find(
      (u) =>
        String(u.id) === customerIdOrChatId ||
        String(u.telegramId ?? u.chatId ?? '') === customerIdOrChatId,
    );
    if (!user) return null;
    const chatId = Number(user.telegramId ?? user.chatId ?? 0);
    const uid = String(user.id ?? '');
    const wallet = doc.wallets.find(
      (w) => String(w.userId) === uid || Number(w.chatId ?? w.telegramId) === chatId,
    );
    const ads = doc.advertisements.filter(
      (a) =>
        String(a.userId ?? '') === uid ||
        Number(a.customerChatId ?? a.authorChatId ?? 0) === chatId,
    );
    const payments = doc.payments.filter(
      (p) =>
        String(p.userId ?? '') === uid ||
        Number(p.chatId ?? p.telegramId ?? 0) === chatId,
    );
    const transactions = doc.transactions.filter(
      (t) =>
        String(t.userId ?? '') === uid ||
        Number(t.chatId ?? t.telegramId ?? 0) === chatId,
    );
    const notes = doc.customer_notes.filter(
      (n) => String(n.customerId) === uid || Number(n.chatId) === chatId,
    );

    const totalPaid = payments
      .filter((p) => ['succeeded', 'completed'].includes(String(p.status)))
      .reduce((s, p) => s + Number(p.amount ?? 0), 0);
    const totalSpent = transactions
      .filter((t) => String(t.type) === 'debit')
      .reduce((s, t) => s + Math.abs(Number(t.amount ?? 0)), 0);

    return {
      user,
      balance: Number(wallet?.balance ?? 0),
      currency: String(wallet?.currency ?? doc.client_settings.locale.currency),
      stats: {
        totalAds: ads.length,
        publishedAds: ads.filter((a) => String(a.status) === 'published').length,
        rejectedAds: ads.filter((a) => String(a.status) === 'rejected').length,
        totalPaid,
        totalSpent,
      },
      ads,
      payments,
      transactions,
      notes,
    };
  },

  listCustomersEnriched() {
    const doc = readStore();
    return doc.users
      .map((u) => {
        const uid = String(u.id ?? '');
        const chatId = Number(u.telegramId ?? u.chatId ?? 0);
        const wallet = doc.wallets.find(
          (w) => String(w.userId) === uid || Number(w.chatId ?? w.telegramId) === chatId,
        );
        const ads = doc.advertisements.filter(
          (a) =>
            String(a.userId ?? '') === uid ||
            Number(a.customerChatId ?? a.authorChatId ?? 0) === chatId,
        );
        const payments = doc.payments.filter(
          (p) =>
            String(p.userId ?? '') === uid ||
            Number(p.chatId ?? p.telegramId ?? 0) === chatId,
        );
        const totalPaid = payments
          .filter((p) => ['succeeded', 'completed'].includes(String(p.status)))
          .reduce((s, p) => s + Number(p.amount ?? 0), 0);
        return {
          ...u,
          balance: Number(wallet?.balance ?? 0),
          currency: String(wallet?.currency ?? doc.client_settings.locale.currency),
          adsCount: ads.length,
          publishedAdsCount: ads.filter((a) => String(a.status) === 'published').length,
          rejectedAdsCount: ads.filter((a) => String(a.status) === 'rejected').length,
          totalPaid,
        };
      })
      .sort((a, b) =>
        String((b as Record<string, unknown>).lastActiveAt ?? (b as Record<string, unknown>).createdAt ?? '').localeCompare(
          String((a as Record<string, unknown>).lastActiveAt ?? (a as Record<string, unknown>).createdAt ?? ''),
        ),
      );
  },

  setCustomerBlocked(customerId: string, blocked: boolean, reason: string, actor: ActorInfo) {
    const doc = readStore();
    const idx = doc.users.findIndex(
      (u) => String(u.id) === customerId || String(u.telegramId ?? u.chatId) === customerId,
    );
    if (idx < 0) return null;
    doc.users[idx] = {
      ...doc.users[idx],
      status: blocked ? 'blocked' : 'active',
      blockReason: blocked ? reason : '',
      updatedAt: new Date().toISOString(),
    };
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: blocked ? 'customer.blocked' : 'customer.unblocked',
      targetType: 'user',
      targetId: String(doc.users[idx].id),
      result: 'success',
      summary: `${String(doc.users[idx].displayName ?? customerId)} ${blocked ? 'bloklandi' : 'blokdan chiqarildi'}`,
    });
    writeStore(doc);
    return doc.users[idx];
  },

  addCustomerNote(customerId: string, text: string, actor: ActorInfo) {
    const doc = readStore();
    const user = doc.users.find(
      (u) => String(u.id) === customerId || String(u.telegramId ?? u.chatId) === customerId,
    );
    if (!user) return null;
    const note = {
      id: makeId('cnote'),
      customerId: String(user.id),
      chatId: Number(user.telegramId ?? user.chatId ?? 0),
      text,
      authorChatId: actor.chatId,
      authorName: actor.name,
      createdAt: new Date().toISOString(),
    };
    doc.customer_notes.unshift(note);
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'customer.note_added',
      targetType: 'user',
      targetId: String(user.id),
      result: 'success',
      summary: `Mijozga ichki izoh qo‘shildi`,
    });
    writeStore(doc);
    return note;
  },

  // ------------------------------------------------------------------
  // 5. Finance (Hamyon API only — NO fake auto-approvals)
  // ------------------------------------------------------------------
  getFinanceOverview() {
    const doc = readStore();
    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    const monthKey = todayKey.slice(0, 7);

    const succeeded = doc.payments.filter((p) =>
      ['succeeded', 'completed'].includes(String(p.status)),
    );
    const pending = doc.payments.filter((p) => String(p.status) === 'pending');
    const failed = doc.payments.filter((p) => String(p.status) === 'failed');
    const cancelled = doc.payments.filter((p) => String(p.status) === 'cancelled');
    const refunded = doc.payments.filter((p) => String(p.status) === 'refunded');

    return {
      currency: doc.client_settings.locale.currency,
      provider: 'Hamyon API',
      totals: {
        totalRevenue: succeeded.reduce((s, p) => s + Number(p.amount ?? 0), 0),
        todayRevenue: succeeded
          .filter((p) => isSameDay(p.createdAt, todayKey))
          .reduce((s, p) => s + Number(p.amount ?? 0), 0),
        monthlyRevenue: succeeded
          .filter((p) => String(p.createdAt ?? '').slice(0, 7) === monthKey)
          .reduce((s, p) => s + Number(p.amount ?? 0), 0),
        totalTransactions: doc.transactions.length,
        pendingPayments: pending.length,
        succeededPayments: succeeded.length,
        cancelledPayments: cancelled.length,
        failedPayments: failed.length,
        refundedAmount: refunded.reduce((s, p) => s + Number(p.amount ?? 0), 0),
        totalWalletsBalance: doc.wallets.reduce((s, w) => s + Number(w.balance ?? 0), 0),
      },
      wallets: doc.wallets,
      payments: [...doc.payments].sort((a, b) =>
        String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')),
      ),
      transactions: [...doc.transactions].sort((a, b) =>
        String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')),
      ),
    };
  },

  adjustWalletBalance(
    input: {
      userId: string;
      chatId?: number;
      direction: 'credit' | 'debit' | 'refund';
      amount: number;
      currency: 'UZS' | 'USD';
      reason: string;
      walletTxId?: string;
    },
    actor: ActorInfo,
  ) {
    const doc = readStore();
    const now = new Date().toISOString();
    let idx = doc.wallets.findIndex(
      (w) =>
        String(w.userId) === input.userId ||
        (input.chatId ? Number(w.chatId ?? w.telegramId) === input.chatId : false),
    );
    const delta = input.direction === 'debit' ? -Math.abs(input.amount) : Math.abs(input.amount);
    if (idx < 0) {
      if (delta < 0) {
        return { error: 'Mijoz balansida yetarli mablag‘ yo‘q.' };
      }
      const user = doc.users.find(
        (u) =>
          String(u.id) === input.userId ||
          (input.chatId ? Number(u.telegramId ?? u.chatId) === input.chatId : false),
      );
      doc.wallets.unshift({
        id: makeId('wal'),
        userId: user ? String(user.id) : input.userId,
        chatId: user ? Number(user.telegramId ?? user.chatId ?? 0) : input.chatId ?? 0,
        customerName: user ? String(user.displayName ?? input.userId) : input.userId,
        balance: 0,
        currency: input.currency,
        updatedAt: now,
      });
      idx = 0;
    }

    const currentBalance = Number(doc.wallets[idx].balance ?? 0);
    const nextBalance = currentBalance + delta;
    if (nextBalance < 0) {
      return { error: 'Balans manfiy bo‘lishi mumkin emas.' };
    }

    doc.wallets[idx] = {
      ...doc.wallets[idx],
      balance: nextBalance,
      currency: input.currency,
      updatedAt: now,
    };

    const tx = {
      id: makeId('tx'),
      walletId: String(doc.wallets[idx].id),
      userId: String(doc.wallets[idx].userId),
      chatId: Number(doc.wallets[idx].chatId ?? 0),
      customerName: String(doc.wallets[idx].customerName ?? input.userId),
      type: input.direction,
      amount: delta,
      currency: input.currency,
      status: 'completed',
      provider: 'Hamyon API',
      walletTxId: input.walletTxId ?? '',
      reason: input.reason,
      balanceBefore: currentBalance,
      balanceAfter: nextBalance,
      createdAt: now,
    };
    doc.transactions.unshift(tx);

    if (input.direction === 'refund') {
      doc.payments.unshift({
        id: makeId('pay'),
        userId: tx.userId,
        chatId: tx.chatId,
        customerName: tx.customerName,
        amount: Math.abs(input.amount),
        currency: input.currency,
        status: 'refunded',
        provider: 'Hamyon API',
        walletTxId: input.walletTxId ?? '',
        reason: input.reason,
        createdAt: now,
      });
    }

    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: `finance.wallet.${input.direction}`,
      targetType: 'wallet',
      targetId: String(doc.wallets[idx].id),
      result: 'success',
      summary: `Hamyon API ${input.direction}: ${input.amount} ${input.currency} (${input.reason})`,
    });
    writeStore(doc);
    return { wallet: doc.wallets[idx], transaction: tx };
  },

  // ------------------------------------------------------------------
  // 6. Pricing Plans CRUD
  // ------------------------------------------------------------------
  createPricingPlan(input: Record<string, unknown>, actor: ActorInfo) {
    const doc = readStore();
    const now = new Date().toISOString();
    const plan = {
      id: makeId('plan'),
      ...input,
      status: String(input.status ?? 'active'),
      visibleToCustomers: input.visibleToCustomers !== false,
      createdAt: now,
      updatedAt: now,
    };
    doc.pricing_plans.unshift(plan);
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'pricing.created',
      targetType: 'pricing_plan',
      targetId: String(plan.id),
      result: 'success',
      summary: `Yangi tarif yaratildi: "${String((plan as Record<string, unknown>).name ?? '')}"`,
    });
    writeStore(doc);
    return plan;
  },

  updatePricingPlan(id: string, patch: Record<string, unknown>, actor: ActorInfo) {
    const doc = readStore();
    const idx = doc.pricing_plans.findIndex((p) => String(p.id) === id);
    if (idx < 0) return null;
    doc.pricing_plans[idx] = {
      ...doc.pricing_plans[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'pricing.updated',
      targetType: 'pricing_plan',
      targetId: id,
      result: 'success',
      summary: `Tarif yangilandi: "${String(doc.pricing_plans[idx].name ?? id)}"`,
    });
    writeStore(doc);
    return doc.pricing_plans[idx];
  },

  deletePricingPlan(id: string, actor: ActorInfo) {
    const doc = readStore();
    const target = doc.pricing_plans.find((p) => String(p.id) === id);
    if (!target) return false;
    doc.pricing_plans = doc.pricing_plans.filter((p) => String(p.id) !== id);
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'pricing.deleted',
      targetType: 'pricing_plan',
      targetId: id,
      result: 'success',
      summary: `Tarif o‘chirildi: "${String(target.name ?? id)}"`,
    });
    writeStore(doc);
    return true;
  },

  // ------------------------------------------------------------------
  // 7. Channels CRUD + Health / Admin Check Persistence
  // ------------------------------------------------------------------
  createChannel(
    input: {
      title: string;
      telegramChannelId?: string;
      username?: string;
      inviteLink?: string;
      subscribers: number;
      priceAmount: number;
      currency: 'UZS' | 'USD';
    },
    actor?: ActorInfo,
  ): Record<string, unknown> {
    const doc = readStore();
    const now = new Date().toISOString();
    const cleanUsername = input.username
      ? input.username.startsWith('@')
        ? input.username
        : `@${input.username}`
      : undefined;
    const channel: Record<string, unknown> = {
      id: makeId('ch'),
      title: input.title,
      telegramChannelId: input.telegramChannelId ?? '',
      ...(cleanUsername ? { username: cleanUsername } : {}),
      inviteLink: input.inviteLink ?? '',
      subscribers: input.subscribers,
      priceAmount: input.priceAmount,
      currency: input.currency,
      status: 'active',
      botAdminStatus: 'unknown',
      canPostMessages: false,
      lastCheckedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    doc.channels.unshift(channel);
    if (actor) {
      appendActivity(doc, {
        actorChatId: actor.chatId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'channel.created',
        targetType: 'channel',
        targetId: String(channel.id),
        result: 'success',
        summary: `Yangi kanal qo‘shildi: "${input.title}"`,
      });
    }
    writeStore(doc);
    return channel;
  },

  updateChannel(id: string, patch: Record<string, unknown>, actor?: ActorInfo) {
    const doc = readStore();
    const idx = doc.channels.findIndex((c) => String(c.id) === id);
    if (idx < 0) return null;
    doc.channels[idx] = {
      ...doc.channels[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    if (actor) {
      appendActivity(doc, {
        actorChatId: actor.chatId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'channel.updated',
        targetType: 'channel',
        targetId: id,
        result: 'success',
        summary: `Kanal yangilandi: "${String(doc.channels[idx].title ?? id)}"`,
      });
    }
    writeStore(doc);
    return doc.channels[idx];
  },

  deleteChannel(id: string, actor?: ActorInfo): boolean {
    const doc = readStore();
    const target = doc.channels.find((c) => String(c.id) === id);
    if (!target) return false;
    doc.channels = doc.channels.filter((c) => String(c.id) !== id);
    if (actor) {
      appendActivity(doc, {
        actorChatId: actor.chatId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'channel.deleted',
        targetType: 'channel',
        targetId: id,
        result: 'success',
        summary: `Kanal o‘chirildi: "${String(target.title ?? id)}"`,
      });
    }
    writeStore(doc);
    return true;
  },

  // ------------------------------------------------------------------
  // 8. Media Library
  // ------------------------------------------------------------------
  saveMediaAsset(asset: Record<string, unknown>, actor?: ActorInfo): Record<string, unknown> {
    const doc = readStore();
    const now = new Date().toISOString();
    const saved: Record<string, unknown> = {
      ...asset,
      id: typeof asset.id === 'string' && asset.id ? asset.id : makeId('media'),
      title: typeof asset.title === 'string' ? asset.title : String(asset.fileName ?? 'Media'),
      uploadedAt: typeof asset.uploadedAt === 'string' ? asset.uploadedAt : now,
      updatedAt: now,
      status: 'active',
    };
    doc.media_assets.unshift(saved);
    if (actor) {
      appendActivity(doc, {
        actorChatId: actor.chatId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'media.uploaded',
        targetType: 'media',
        targetId: String(saved.id),
        result: 'success',
        summary: `Media yuklandi: "${String(saved.fileName ?? saved.id)}"`,
      });
    }
    writeStore(doc);
    return saved;
  },

  updateMediaAsset(id: string, patch: { title?: string; description?: string; folder?: string }, actor: ActorInfo) {
    const doc = readStore();
    const idx = doc.media_assets.findIndex((m) => String(m.id) === id);
    if (idx < 0) return null;
    doc.media_assets[idx] = {
      ...doc.media_assets[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'media.updated',
      targetType: 'media',
      targetId: id,
      result: 'success',
      summary: `Media ma’lumoti yangilandi`,
    });
    writeStore(doc);
    return doc.media_assets[idx];
  },

  deleteMediaAsset(id: string, actor?: ActorInfo): boolean {
    const doc = readStore();
    const next = doc.media_assets.filter((a) => String(a.id) !== id);
    if (next.length === doc.media_assets.length) return false;
    doc.media_assets = next;
    if (actor) {
      appendActivity(doc, {
        actorChatId: actor.chatId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'media.deleted',
        targetType: 'media',
        targetId: id,
        result: 'success',
        summary: `Media fayl o‘chirildi (${id})`,
      });
    }
    writeStore(doc);
    return true;
  },

  listMediaWithUsage() {
    const doc = readStore();
    return doc.media_assets.map((m) => {
      const fid = String(m.telegramFileId ?? '');
      const usedInAds = doc.advertisements
        .filter((a) => {
          const list = Array.isArray(a.mediaFileIds) ? a.mediaFileIds.map(String) : [];
          return fid && (list.includes(fid) || String(a.mediaFileId ?? '') === fid);
        })
        .map((a) => ({ id: String(a.id), title: String(a.title ?? 'E’lon') }));
      return { ...m, usedInAds };
    });
  },

  // ------------------------------------------------------------------
  // 9. Publishing Jobs (with duplicate-publish protection)
  // ------------------------------------------------------------------
  createPublishingJob(
    input: {
      adId: string;
      channelId: string;
      scheduledAt?: string;
      allowDuplicate?: boolean;
    },
    actor: ActorInfo,
  ) {
    const doc = readStore();
    const ad = doc.advertisements.find((a) => String(a.id) === input.adId);
    const channel = doc.channels.find((c) => String(c.id) === input.channelId);
    if (!ad) return { error: 'E’lon topilmadi.' };
    if (!channel) return { error: 'Kanal topilmadi.' };

    if (doc.client_settings.publishing.preventDuplicatePublish && !input.allowDuplicate) {
      const alreadyPublished = doc.publishing_jobs.some(
        (j) =>
          String(j.adId) === input.adId &&
          String(j.channelId) === input.channelId &&
          ['published', 'publishing', 'queued', 'scheduled'].includes(String(j.status)),
      );
      if (alreadyPublished) {
        return {
          error:
            'Ushbu e’lon ushbu kanalda allaqachon nashr qilingan yoki navbatda turibdi. Qayta nashr qilish uchun "Qayta nashr" tugmasidan foydalaning.',
        };
      }
    }

    const now = new Date().toISOString();
    const job = {
      id: makeId('pub'),
      adId: input.adId,
      adTitle: String(ad.title ?? input.adId),
      channelId: input.channelId,
      channelTitle: String(channel.title ?? input.channelId),
      channelTarget: String(channel.telegramChannelId || channel.username || ''),
      status: input.scheduledAt ? 'scheduled' : 'queued',
      scheduledAt: input.scheduledAt ?? null,
      publishedAt: null,
      telegramMessageId: null,
      publishedUrl: '',
      errorMessage: '',
      createdAt: now,
      updatedAt: now,
    };
    doc.publishing_jobs.unshift(job);
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'publishing.queued',
      targetType: 'publishing_job',
      targetId: job.id,
      result: 'success',
      summary: `"${job.adTitle}" → "${job.channelTitle}" navbatga qo‘shildi`,
    });
    writeStore(doc);
    return { job };
  },

  recordPublishingResult(
    jobId: string,
    result: {
      status: 'published' | 'failed' | 'cancelled' | 'publishing';
      telegramMessageId?: number | null;
      publishedUrl?: string;
      errorMessage?: string;
    },
    actor: ActorInfo,
  ) {
    const doc = readStore();
    const idx = doc.publishing_jobs.findIndex((j) => String(j.id) === jobId);
    if (idx < 0) return null;
    const now = new Date().toISOString();
    const job = doc.publishing_jobs[idx];
    doc.publishing_jobs[idx] = {
      ...job,
      status: result.status,
      telegramMessageId: result.telegramMessageId ?? job.telegramMessageId ?? null,
      publishedUrl: result.publishedUrl ?? job.publishedUrl ?? '',
      errorMessage: result.errorMessage ?? '',
      ...(result.status === 'published' ? { publishedAt: now } : {}),
      updatedAt: now,
    };

    if (result.status === 'published') {
      const adIdx = doc.advertisements.findIndex((a) => String(a.id) === String(job.adId));
      if (adIdx >= 0) {
        doc.advertisements[adIdx] = {
          ...doc.advertisements[adIdx],
          status: 'published',
          publishedUrl: result.publishedUrl ?? doc.advertisements[adIdx].publishedUrl ?? '',
          publishedMessageId: result.telegramMessageId ?? null,
          channelId: String(job.channelId),
          channelTitle: String(job.channelTitle),
          updatedAt: now,
        };
      }
    }

    if (result.status === 'failed' && doc.client_settings.notifications.publishError) {
      appendNotification(doc, {
        type: 'publish_error',
        title: 'Nashr xatoligi',
        message: `"${String(job.adTitle)}" kanalda nashr etilmadi: ${result.errorMessage ?? 'Noma’lum xato'}`,
        targetType: 'publishing_job',
        targetId: jobId,
      });
    }

    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: `publishing.${result.status}`,
      targetType: 'publishing_job',
      targetId: jobId,
      result: result.status === 'failed' ? 'failed' : 'success',
      summary: `Nashr natijasi (${result.status}): "${String(job.adTitle)}" → "${String(job.channelTitle)}"`,
    });
    writeStore(doc);
    return doc.publishing_jobs[idx];
  },

  // ------------------------------------------------------------------
  // 10. Ad Templates (Client-scoped ONLY, NOT Super Admin bot templates)
  // ------------------------------------------------------------------
  createTemplate(input: Record<string, unknown>, actor: ActorInfo) {
    const doc = readStore();
    const now = new Date().toISOString();
    const tpl = {
      id: makeId('tpl'),
      ...input,
      createdAt: now,
      updatedAt: now,
    };
    doc.ad_templates.unshift(tpl);
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'template.created',
      targetType: 'ad_template',
      targetId: tpl.id,
      result: 'success',
      summary: `Reklama shabloni yaratildi: "${String((tpl as Record<string, unknown>).name ?? '')}"`,
    });
    writeStore(doc);
    return tpl;
  },

  updateTemplate(id: string, patch: Record<string, unknown>, actor: ActorInfo) {
    const doc = readStore();
    const idx = doc.ad_templates.findIndex((t) => String(t.id) === id);
    if (idx < 0) return null;
    doc.ad_templates[idx] = {
      ...doc.ad_templates[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'template.updated',
      targetType: 'ad_template',
      targetId: id,
      result: 'success',
      summary: `Reklama shabloni tahrirlandi`,
    });
    writeStore(doc);
    return doc.ad_templates[idx];
  },

  deleteTemplate(id: string, actor: ActorInfo) {
    const doc = readStore();
    const next = doc.ad_templates.filter((t) => String(t.id) !== id);
    if (next.length === doc.ad_templates.length) return false;
    doc.ad_templates = next;
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'template.deleted',
      targetType: 'ad_template',
      targetId: id,
      result: 'success',
      summary: `Reklama shabloni o‘chirildi (${id})`,
    });
    writeStore(doc);
    return true;
  },

  // ------------------------------------------------------------------
  // 11. Notifications
  // ------------------------------------------------------------------
  markNotificationRead(id: string) {
    const doc = readStore();
    const idx = doc.notifications.findIndex((n) => String(n.id) === id);
    if (idx < 0) return null;
    doc.notifications[idx] = { ...doc.notifications[idx], isRead: true };
    writeStore(doc);
    return doc.notifications[idx];
  },

  markAllNotificationsRead() {
    const doc = readStore();
    doc.notifications = doc.notifications.map((n) => ({ ...n, isRead: true }));
    writeStore(doc);
    return true;
  },

  deleteNotification(id: string) {
    const doc = readStore();
    const next = doc.notifications.filter((n) => String(n.id) !== id);
    if (next.length === doc.notifications.length) return false;
    doc.notifications = next;
    writeStore(doc);
    return true;
  },

  // ------------------------------------------------------------------
  // 12. Support Tickets
  // ------------------------------------------------------------------
  createSupportTicket(
    input: {
      subject: string;
      message: string;
      customerChatId?: number;
      customerName?: string;
      adId?: string;
    },
    actor: ActorInfo,
  ) {
    const doc = readStore();
    const now = new Date().toISOString();
    const ticket = {
      id: makeId('tkt'),
      subject: input.subject,
      message: input.message,
      customerChatId: input.customerChatId ?? actor.chatId,
      customerName: input.customerName ?? actor.name,
      adId: input.adId ?? '',
      status: 'new',
      assignedTo: '',
      replies: [],
      internalNotes: [],
      createdAt: now,
      updatedAt: now,
    };
    doc.support_tickets.unshift(ticket);
    if (doc.client_settings.notifications.supportTicket) {
      appendNotification(doc, {
        type: 'support',
        title: 'Yangi murojaat',
        message: `${ticket.customerName}: ${input.subject}`,
        targetType: 'support_ticket',
        targetId: ticket.id,
      });
    }
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'support.created',
      targetType: 'support_ticket',
      targetId: ticket.id,
      result: 'success',
      summary: `Yangi murojaat yaratildi: "${input.subject}"`,
    });
    writeStore(doc);
    return ticket;
  },

  replySupportTicket(
    id: string,
    input: { message: string; isInternal: boolean; sentToTelegram: boolean },
    actor: ActorInfo,
  ) {
    const doc = readStore();
    const idx = doc.support_tickets.findIndex((t) => String(t.id) === id);
    if (idx < 0) return null;
    const now = new Date().toISOString();
    const ticket = doc.support_tickets[idx];
    const entry = {
      id: makeId('rep'),
      message: input.message,
      authorName: actor.name,
      authorChatId: actor.chatId,
      sentToTelegram: input.sentToTelegram,
      createdAt: now,
    };
    if (input.isInternal) {
      const notes = Array.isArray(ticket.internalNotes) ? [...ticket.internalNotes] : [];
      notes.push(entry);
      doc.support_tickets[idx] = { ...ticket, internalNotes: notes, updatedAt: now };
    } else {
      const replies = Array.isArray(ticket.replies) ? [...ticket.replies] : [];
      replies.push(entry);
      doc.support_tickets[idx] = {
        ...ticket,
        replies,
        status: 'answered',
        updatedAt: now,
      };
    }
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: input.isInternal ? 'support.internal_note' : 'support.replied',
      targetType: 'support_ticket',
      targetId: id,
      result: 'success',
      summary: input.isInternal ? 'Murojaatga ichki izoh yozildi' : 'Murojaatga javob yuborildi',
    });
    writeStore(doc);
    return doc.support_tickets[idx];
  },

  updateSupportTicket(
    id: string,
    patch: { status?: string; assignedTo?: string },
    actor: ActorInfo,
  ) {
    const doc = readStore();
    const idx = doc.support_tickets.findIndex((t) => String(t.id) === id);
    if (idx < 0) return null;
    doc.support_tickets[idx] = {
      ...doc.support_tickets[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'support.updated',
      targetType: 'support_ticket',
      targetId: id,
      result: 'success',
      summary: `Murojaat yangilandi (${patch.status ?? patch.assignedTo ?? ''})`,
    });
    writeStore(doc);
    return doc.support_tickets[idx];
  },

  // ------------------------------------------------------------------
  // 13. Analytics & Reports
  // ------------------------------------------------------------------
  getAnalytics(period: 'daily' | 'weekly' | 'monthly' | 'yearly') {
    const doc = readStore();
    const daysCount = period === 'daily' ? 1 : period === 'weekly' ? 7 : period === 'monthly' ? 30 : 365;
    const cutoffMs = Date.now() - daysCount * 86400_000;

    const inRange = (iso: unknown) => {
      if (typeof iso !== 'string') return false;
      const t = Date.parse(iso);
      return Number.isFinite(t) && t >= cutoffMs;
    };

    const ads = doc.advertisements.filter((a) => inRange(a.createdAt));
    const users = doc.users.filter((u) => inRange(u.createdAt));
    const succeededPayments = doc.payments.filter(
      (p) => ['succeeded', 'completed'].includes(String(p.status)) && inRange(p.createdAt),
    );
    const modLogs = doc.moderation_history.filter((m) => inRange(m.createdAt));
    const pubJobs = doc.publishing_jobs.filter((j) => inRange(j.createdAt));

    const buckets = period === 'yearly' ? 12 : period === 'monthly' ? 10 : period === 'weekly' ? 7 : 6;
    const stepMs = (daysCount * 86400_000) / buckets;
    const timeline: Array<{ label: string; ads: number; users: number; revenue: number }> = [];
    for (let i = buckets - 1; i >= 0; i--) {
      const start = Date.now() - (i + 1) * stepMs;
      const end = Date.now() - i * stepMs;
      const labelDate = new Date(end);
      const label =
        period === 'yearly'
          ? labelDate.toISOString().slice(0, 7)
          : period === 'daily'
            ? `${String(labelDate.getUTCHours()).padStart(2, '0')}:00`
            : labelDate.toISOString().slice(5, 10);
      const within = (iso: unknown) => {
        if (typeof iso !== 'string') return false;
        const t = Date.parse(iso);
        return Number.isFinite(t) && t >= start && t <= end;
      };
      timeline.push({
        label,
        ads: doc.advertisements.filter((a) => within(a.createdAt)).length,
        users: doc.users.filter((u) => within(u.createdAt)).length,
        revenue: doc.payments
          .filter((p) => ['succeeded', 'completed'].includes(String(p.status)) && within(p.createdAt))
          .reduce((s, p) => s + Number(p.amount ?? 0), 0),
      });
    }

    const channelPerf = doc.channels.map((c) => {
      const cid = String(c.id);
      const jobs = doc.publishing_jobs.filter((j) => String(j.channelId) === cid);
      return {
        id: cid,
        title: String(c.title ?? cid),
        subscribers: Number(c.subscribers ?? 0),
        published: jobs.filter((j) => String(j.status) === 'published').length,
        failed: jobs.filter((j) => String(j.status) === 'failed').length,
      };
    });

    const planPerf = doc.pricing_plans.map((p) => {
      const pid = String(p.id);
      const count = doc.advertisements.filter((a) => String(a.planId ?? '') === pid).length;
      return {
        id: pid,
        name: String(p.name ?? pid),
        price: Number(p.price ?? 0),
        count,
        revenue: count * Number(p.price ?? 0),
      };
    });

    return {
      period,
      summary: {
        adsCount: ads.length,
        usersCount: users.length,
        revenue: succeededPayments.reduce((s, p) => s + Number(p.amount ?? 0), 0),
        paymentsCount: succeededPayments.length,
        approvedCount: modLogs.filter((m) => m.toStatus === 'approved').length,
        rejectedCount: modLogs.filter((m) => m.toStatus === 'rejected').length,
        publishedJobs: pubJobs.filter((j) => j.status === 'published').length,
        failedJobs: pubJobs.filter((j) => j.status === 'failed').length,
        currency: doc.client_settings.locale.currency,
      },
      timeline,
      channelPerformance: channelPerf.sort((a, b) => b.published - a.published),
      planPerformance: planPerf.sort((a, b) => b.count - a.count),
    };
  },

  // ------------------------------------------------------------------
  // 14. Staff Management
  // ------------------------------------------------------------------
  upsertStaffMember(
    input: {
      chatId: number;
      name: string;
      username?: string;
      role: StaffRole;
      permissions?: StaffPermission[];
      status: 'active' | 'inactive';
    },
    actor: ActorInfo,
  ) {
    const doc = readStore();
    const now = new Date().toISOString();
    const idx = doc.staff_members.findIndex((s) => Number(s.chatId) === input.chatId);
    const record = {
      id: idx >= 0 ? String(doc.staff_members[idx].id) : `staff_${input.chatId}`,
      chatId: input.chatId,
      name: input.name,
      username: input.username ?? '',
      role: input.role,
      permissions:
        input.permissions && input.permissions.length > 0
          ? input.permissions
          : ROLE_DEFAULT_PERMISSIONS[input.role],
      status: input.status,
      createdAt: idx >= 0 ? doc.staff_members[idx].createdAt : now,
      updatedAt: now,
    };
    if (idx >= 0) {
      doc.staff_members[idx] = record;
    } else {
      doc.staff_members.unshift(record);
    }
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: idx >= 0 ? 'staff.updated' : 'staff.added',
      targetType: 'staff',
      targetId: record.id,
      result: 'success',
      summary: `Xodim ${idx >= 0 ? 'yangilandi' : 'qo‘shildi'}: ${input.name} (${input.role})`,
    });
    writeStore(doc);
    return record;
  },

  // ------------------------------------------------------------------
  // 15. Audit Logs (append-only for Client Admin!)
  // ------------------------------------------------------------------
  logActivity(input: Parameters<typeof appendActivity>[1]) {
    const doc = readStore();
    appendActivity(doc, input);
    writeStore(doc);
  },

  // ------------------------------------------------------------------
  // 16. Client Admin Settings (non-secret only)
  // ------------------------------------------------------------------
  getSettings(): ClientAdminSettings {
    return readStore().client_settings;
  },

  updateSettings(patch: Partial<ClientAdminSettings>, actor: ActorInfo): ClientAdminSettings {
    const doc = readStore();
    doc.client_settings = mergeSettings({
      profile: { ...doc.client_settings.profile, ...(patch.profile ?? {}) },
      interface: { ...doc.client_settings.interface, ...(patch.interface ?? {}) },
      notifications: { ...doc.client_settings.notifications, ...(patch.notifications ?? {}) },
      ads: { ...doc.client_settings.ads, ...(patch.ads ?? {}) },
      moderation: { ...doc.client_settings.moderation, ...(patch.moderation ?? {}) },
      publishing: { ...doc.client_settings.publishing, ...(patch.publishing ?? {}) },
      locale: { ...doc.client_settings.locale, ...(patch.locale ?? {}) },
    });
    appendActivity(doc, {
      actorChatId: actor.chatId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'settings.updated',
      targetType: 'client_settings',
      targetId: 'default',
      result: 'success',
      summary: 'Client Admin sozlamalari yangilandi',
    });
    writeStore(doc);
    return doc.client_settings;
  },
};
