export type ClientAdminSection =
  | 'dashboard'
  | 'ads'
  | 'moderation'
  | 'customers'
  | 'finance'
  | 'pricing'
  | 'channels'
  | 'media'
  | 'publishing'
  | 'templates'
  | 'notifications'
  | 'support'
  | 'analytics'
  | 'staff'
  | 'activity'
  | 'settings'
  | 'help';

export type StaffRole = 'client_admin' | 'moderator' | 'finance_admin';

export interface ClientAdminNavItem {
  id: ClientAdminSection;
  label: string;
  shortLabel: string;
  description: string;
  permission?: string;
  group: 'asosiy' | 'operatsiya' | 'boshqaruv' | 'tizim';
}

export const CLIENT_ADMIN_NAV_ITEMS: readonly ClientAdminNavItem[] = [
  {
    id: 'dashboard',
    label: 'Boshqaruv paneli',
    shortLabel: 'Asosiy',
    description: 'Umumiy ko‘rsatkichlar va bugungi dinamika',
    permission: 'dashboard.view',
    group: 'asosiy',
  },
  {
    id: 'ads',
    label: 'E’lonlarni boshqarish',
    shortLabel: 'E’lonlar',
    description: 'Barcha e’lonlar, status va tahrirlash',
    permission: 'ads.manage',
    group: 'asosiy',
  },
  {
    id: 'moderation',
    label: 'Moderatsiya',
    shortLabel: 'Moderatsiya',
    description: 'Navbat, tekshiruv va moderatsiya tarixi',
    permission: 'moderation.manage',
    group: 'asosiy',
  },
  {
    id: 'customers',
    label: 'Mijozlar',
    shortLabel: 'Mijozlar',
    description: 'Profillar, tarix, bloklash va aloqa',
    permission: 'customers.manage',
    group: 'operatsiya',
  },
  {
    id: 'finance',
    label: 'Moliya',
    shortLabel: 'Moliya',
    description: 'Hamyon API kirim-chiqim va tranzaksiyalar',
    permission: 'finance.view',
    group: 'operatsiya',
  },
  {
    id: 'pricing',
    label: 'Reklama tariflari va narxlar',
    shortLabel: 'Tariflar',
    description: 'Rejalar, narxlar va ko‘rinish holati',
    permission: 'pricing.manage',
    group: 'operatsiya',
  },
  {
    id: 'channels',
    label: 'Telegram kanallar',
    shortLabel: 'Kanallar',
    description: 'Kanallar va bot administrator huquqlari',
    permission: 'channels.manage',
    group: 'operatsiya',
  },
  {
    id: 'media',
    label: 'Media kutubxonasi',
    shortLabel: 'Media',
    description: 'Rasm, video va Telegram file_id ombori',
    permission: 'media.manage',
    group: 'boshqaruv',
  },
  {
    id: 'publishing',
    label: 'Nashrlarni boshqarish',
    shortLabel: 'Nashrlar',
    description: 'Navbat, qayta nashr va xatoliklar',
    permission: 'publishing.manage',
    group: 'boshqaruv',
  },
  {
    id: 'templates',
    label: 'Reklama shablonlari',
    shortLabel: 'Shablonlar',
    description: 'Kanal post dizayni va hashtaglar',
    permission: 'templates.manage',
    group: 'boshqaruv',
  },
  {
    id: 'notifications',
    label: 'Bildirishnomalar',
    shortLabel: 'Xabarlar',
    description: 'Tizim ogohlantirishlari va hodisalar',
    permission: 'notifications.manage',
    group: 'boshqaruv',
  },
  {
    id: 'support',
    label: 'Mijozlar bilan aloqa',
    shortLabel: 'Aloqa',
    description: 'Murojaatlar va Telegram javoblari',
    permission: 'support.manage',
    group: 'boshqaruv',
  },
  {
    id: 'analytics',
    label: 'Hisobotlar va analitika',
    shortLabel: 'Hisobot',
    description: 'Grafiklar va CSV eksport',
    permission: 'analytics.view',
    group: 'tizim',
  },
  {
    id: 'staff',
    label: 'Administratorlar',
    shortLabel: 'Xodimlar',
    description: 'Rollar va backend ruxsatlar',
    permission: 'staff.manage',
    group: 'tizim',
  },
  {
    id: 'activity',
    label: 'Faoliyat tarixi',
    shortLabel: 'Tarix',
    description: 'O‘zgarmas audit yozuvlari',
    permission: 'activity.view',
    group: 'tizim',
  },
  {
    id: 'settings',
    label: 'Umumiy sozlamalar',
    shortLabel: 'Sozlama',
    description: 'Ishchi profil va reklama qoidalari',
    permission: 'settings.manage',
    group: 'tizim',
  },
  {
    id: 'help',
    label: 'Yordam va qo‘llanma',
    shortLabel: 'Yordam',
    description: 'Yo‘riqnomalar va savol-javob',
    group: 'tizim',
  },
] as const;

export const AD_STATUS_LABELS: Record<string, string> = {
  new: 'Yangi',
  pending: 'Moderatsiyada',
  moderation: 'Moderatsiyada',
  approved: 'Tasdiqlangan',
  ready_to_publish: 'Nashr kutilmoqda',
  published: 'Nashr qilingan',
  rejected: 'Rad etilgan',
  expired: 'Muddati tugagan',
  paused: 'To‘xtatilgan',
  completed: 'Yakunlangan',
  archived: 'Arxivlangan',
};

export const AD_STATUS_TONES: Record<string, 'green' | 'amber' | 'red' | 'blue' | 'muted'> = {
  new: 'blue',
  pending: 'amber',
  moderation: 'amber',
  approved: 'green',
  ready_to_publish: 'blue',
  published: 'green',
  rejected: 'red',
  expired: 'red',
  paused: 'amber',
  completed: 'muted',
  archived: 'muted',
};

export const ROLE_LABELS: Record<string, string> = {
  client_admin: 'Client Admin',
  moderator: 'Moderator',
  finance_admin: 'Finance Admin',
  super_admin: 'Super Admin',
};

export const REJECTION_PRESETS: readonly string[] = [
  'Matnda taqiqlangan so‘z yoki reklama mavjud',
  'Havola xavfsiz emas yoki ishlamaydi',
  'Takroriy (spam) e’lon',
  'Rasm yoki video sifati talabga javob bermaydi',
  'E’lon matni to‘liq emas yoki xato ma’lumot',
];

export function formatMoney(amount: number | undefined | null, currency = 'UZS'): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return `0 ${currency}`;
  return `${Math.round(num).toLocaleString('uz-UZ').replace(/,/g, ' ')} ${currency}`;
}

export function formatShortDate(iso: unknown): string {
  if (typeof iso !== 'string' || !iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}.${mm}.${yyyy} ${hh}:${min}`;
}
