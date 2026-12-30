import type {
  AdvertisementRecord,
  DatabaseDocument,
  NotificationRecord,
  PricingPlanRecord,
  TransactionRecord,
  WalletRecord,
} from '../types/database.types.ts';

export interface TelegramProfileEntry {
  chatId: number;
  firstName: string;
  lastName?: string;
  username?: string;
  languageCode?: string;
  lastSeenAt: string;
}

export interface CustomerProjection {
  revision: number;
  updatedAt: string;
  channels: Array<Record<string, unknown>>;
  categories: Array<{ id: string; name: string; slug: string }>;
  pricingPlans: PricingPlanRecord[];
  usersByChatId: Map<
    number,
    {
      userId: string;
      firstName: string;
      username?: string;
      advertisements: AdvertisementRecord[];
      wallet: WalletRecord | null;
      transactions: TransactionRecord[];
      notifications: NotificationRecord[];
    }
  >;
}

const telegramProfiles = new Map<number, TelegramProfileEntry>();
let cachedProjection: CustomerProjection | null = null;

export const customerDirectory = {
  recordTelegramUser(user: {
    id: number;
    first_name: string;
    last_name?: string;
    username?: string;
    language_code?: string;
  }): void {
    if (!Number.isSafeInteger(user.id) || user.id === 0) return;
    telegramProfiles.set(user.id, {
      chatId: user.id,
      firstName: user.first_name || 'Mijoz',
      lastName: user.last_name,
      username: user.username,
      languageCode: user.language_code,
      lastSeenAt: new Date().toISOString(),
    });
  },

  getProfile(chatId: number): TelegramProfileEntry | null {
    return telegramProfiles.get(chatId) ?? null;
  },

  /**
   * Builds a strictly non-sensitive, read-only per-chatId projection from db.json.
   * Never stores Google OAuth tokens, secrets, admin accounts, or user emails.
   */
  syncDatabaseSnapshot(doc: DatabaseDocument): void {
    const usersByChatId: CustomerProjection['usersByChatId'] = new Map();

    for (const user of doc.users) {
      if (!user.telegramId || !Number.isSafeInteger(user.telegramId)) continue;
      const chatId = user.telegramId;
      const wallet = doc.wallets.find((w) => w.userId === user.id) ?? null;
      usersByChatId.set(chatId, {
        userId: user.id,
        firstName: user.firstName || telegramProfiles.get(chatId)?.firstName || 'Mijoz',
        username: user.username || telegramProfiles.get(chatId)?.username,
        advertisements: doc.advertisements.filter((a) => a.userId === user.id),
        wallet,
        transactions: doc.transactions.filter((t) => t.userId === user.id),
        notifications: doc.notifications.filter(
          (n) => n.recipientType === 'user' && n.recipientId === user.id,
        ),
      });
    }

    cachedProjection = {
      revision: doc._meta.revision,
      updatedAt: doc._meta.updatedAt,
      channels: doc.channels
        .filter((c) => c.status === 'active')
        .map((c) => ({ ...c })),
      categories: doc.advertisement_categories
        .filter((c) => c.status === 'active')
        .map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
      pricingPlans: doc.pricing_plans.filter((p) => p.status === 'active'),
      usersByChatId,
    };
  },

  getWorkspaceForChatId(chatId: number) {
    const botProfile = telegramProfiles.get(chatId);
    const dbEntry = cachedProjection?.usersByChatId.get(chatId);

    const userId = dbEntry?.userId ?? `tg_${chatId}`;
    const firstName = dbEntry?.firstName ?? botProfile?.firstName ?? `Mijoz ${chatId}`;
    const username = dbEntry?.username ?? botProfile?.username;

    return {
      foundInDatabase: Boolean(dbEntry),
      hasSnapshot: Boolean(cachedProjection),
      revision: cachedProjection?.revision,
      identity: {
        userId,
        firstName,
        telegramId: chatId,
        chatId,
        username,
      },
      advertisements: dbEntry?.advertisements ?? [],
      channels: cachedProjection?.channels ?? [],
      categories: cachedProjection?.categories ?? [],
      pricingPlans: cachedProjection?.pricingPlans ?? [],
      wallet: dbEntry?.wallet ?? null,
      transactions: dbEntry?.transactions ?? [],
      notifications: dbEntry?.notifications ?? [],
    };
  },
};
