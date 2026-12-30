import fs from 'node:fs';
import path from 'node:path';

const DB_DIR = path.resolve(process.cwd(), 'database');
const TEMPLATES_FILE = path.join(DB_DIR, 'bot-templates.json');
const FIREBASE_CONFIG_FILE = path.resolve(process.cwd(), 'firebase-applet-config.json');
const FIRESTORE_COLLECTION = 'private_bot_templates';

export type BotTemplateKey =
  | 'admin.start'
  | 'admin.open_panel_prompt'
  | 'admin.access_denied'
  | 'admin.show_id'
  | 'admin.profile'
  | 'admin.status'
  | 'admin.default'
  | 'customer.start'
  | 'customer.open_webapp_prompt'
  | 'customer.my_ads'
  | 'customer.wallet'
  | 'customer.support'
  | 'customer.help'
  | 'customer.default';

export interface BotTemplateDefinition {
  key: BotTemplateKey;
  bot: 'admin' | 'customer';
  label: string;
  description: string;
  defaultBody: string;
  availableVars: string[];
}

export const BOT_TEMPLATE_DEFINITIONS: readonly BotTemplateDefinition[] = [
  {
    key: 'admin.start',
    bot: 'admin',
    label: '/start salomlashish (Admin Bot)',
    description: 'Admin botga /start yoki /admin yuborilganda ko‘rinadigan asosiy xabar.',
    defaultBody: 'Assalomu alaykum, <b>{fl}</b>!\nRol: <b>{role}</b>\nChat ID: <code>{id}</code>',
    availableVars: ['{f}', '{l}', '{fl}', '{u}', '{id}', '{role}'],
  },
  {
    key: 'admin.open_panel_prompt',
    bot: 'admin',
    label: 'WebApp tugmasi matni (Admin Bot)',
    description: '«Admin panelni ochish» tugmasi ustida chiqadigan xabar.',
    defaultBody: 'Admin panelga xavfsiz kirish uchun quyidagi tugmani bosing:',
    availableVars: ['{f}', '{l}', '{fl}', '{id}', '{role}'],
  },
  {
    key: 'admin.access_denied',
    bot: 'admin',
    label: 'Kirish rad etildi (Admin Bot)',
    description: 'Ruxsat etilmagan foydalanuvchi admin botga yozganda yuboriladi.',
    defaultBody:
      'Kirish rad etildi, <b>{fl}</b>.\nSizning Telegram ID (<code>{id}</code>) ruxsat etilgan adminlar ro‘yxatida mavjud emas.',
    availableVars: ['{f}', '{l}', '{fl}', '{u}', '{id}'],
  },
  {
    key: 'admin.show_id',
    bot: 'admin',
    label: '«Mening ID» / /id javobi (Admin Bot)',
    description: 'Foydalanuvchi o‘z Telegram Chat ID sini so‘raganda yuboriladi.',
    defaultBody:
      'Salom, <b>{fl}</b>!\nSizning Telegram Chat ID raqamingiz: <code>{id}</code>\n\nSuper Admin paneli → <b>Admin Chat ID lar</b> bo‘limidan ruxsat beriladi.',
    availableVars: ['{f}', '{l}', '{fl}', '{u}', '{id}'],
  },
  {
    key: 'admin.profile',
    bot: 'admin',
    label: '«Mening profilim» javobi (Admin Bot)',
    description: 'Admin o‘z profil ma’lumotlarini so‘raganda yuboriladi.',
    defaultBody:
      '<b>Admin profili</b>\nIsm: {fl}\nUsername: {u}\nChat ID: <code>{id}</code>\nRol: <b>{role}</b>',
    availableVars: ['{f}', '{l}', '{fl}', '{u}', '{id}', '{role}'],
  },
  {
    key: 'admin.status',
    bot: 'admin',
    label: '«Tizim holati» javobi (Admin Bot)',
    description: 'Tizim va botlar holati haqidagi qisqa hisobot.',
    defaultBody:
      '<b>Tizim holati</b>\nRuxsat etilgan adminlar: {count} ta\nCustomer Bot: {customerBotStatus}\nAdmin Bot: ulangan\nSuper Admin Bot (3-bot): {superAdminBotStatus}\nMedia kanal (file_id): {storageChannelStatus}',
    availableVars: [
      '{count}',
      '{customerBotStatus}',
      '{superAdminBotStatus}',
      '{storageChannelStatus}',
    ],
  },
  {
    key: 'admin.default',
    bot: 'admin',
    label: 'Standart javob (Admin Bot)',
    description: 'Boshqa matn yuborilganda beriladigan javob.',
    defaultBody: 'Admin panelga kirish uchun quyidagi tugmani bosing:',
    availableVars: ['{f}', '{l}', '{fl}', '{id}', '{role}'],
  },
  {
    key: 'customer.start',
    bot: 'customer',
    label: '/start salomlashish (Mijoz Bot)',
    description: 'Mijoz botga /start yuborilganda ko‘rinadigan salomlashish xabari.',
    defaultBody:
      'Assalomu alaykum, <b>{fl}</b>.\n\nAD Platform mijozlar botiga xush kelibsiz.\nSizning Chat ID: <code>{id}</code>',
    availableVars: ['{f}', '{l}', '{fl}', '{u}', '{id}'],
  },
  {
    key: 'customer.open_webapp_prompt',
    bot: 'customer',
    label: 'WebApp tugmasi matni (Mijoz Bot)',
    description: '«Reklama kabinetini ochish» tugmasi ustida chiqadigan xabar.',
    defaultBody: 'Reklama kabinetini ochish uchun quyidagi tugmani bosing:',
    availableVars: ['{f}', '{l}', '{fl}', '{id}'],
  },
  {
    key: 'customer.my_ads',
    bot: 'customer',
    label: '«Mening e’lonlarim» javobi (Mijoz Bot)',
    description: 'Mijoz «Mening e’lonlarim» tugmasini bosganda yuboriladi.',
    defaultBody:
      'E’lonlaringiz ro‘yxati va yangi e’lon yaratish bo‘limi <b>Reklama kabineti</b> WebApp ichida mavjud.',
    availableVars: ['{f}', '{l}', '{fl}', '{id}'],
  },
  {
    key: 'customer.wallet',
    bot: 'customer',
    label: '«Hamyon» javobi (Mijoz Bot)',
    description: 'Mijoz «Hamyon» tugmasini bosganda yuboriladi.',
    defaultBody:
      'Balans va tranzaksiyalar tarixi <b>Reklama kabineti</b> ichidagi Hamyon bo‘limida ko‘rsatiladi.',
    availableVars: ['{f}', '{l}', '{fl}', '{id}'],
  },
  {
    key: 'customer.support',
    bot: 'customer',
    label: '«Qo‘llab-quvvatlash» javobi (Mijoz Bot)',
    description: 'Mijoz «Qo‘llab-quvvatlash» tugmasini bosganda yuboriladi.',
    defaultBody:
      'Hurmatli <b>{fl}</b>, savol yoki murojaatingizni shu yerga yozishingiz yoki WebApp orqali yuborishingiz mumkin.\nChat ID: <code>{id}</code>',
    availableVars: ['{f}', '{l}', '{fl}', '{u}', '{id}'],
  },
  {
    key: 'customer.help',
    bot: 'customer',
    label: '«Yordam» / /help javobi (Mijoz Bot)',
    description: 'Yordam buyrug‘i yuborilganda ko‘rinadigan matn.',
    defaultBody:
      'Buyruqlar:\n/start — Asosiy menyu\n/help — Yordam\n\nQuyidagi tugma orqali Reklama kabinetini oching.',
    availableVars: ['{f}', '{l}', '{fl}', '{id}'],
  },
  {
    key: 'customer.default',
    bot: 'customer',
    label: 'Standart javob (Mijoz Bot)',
    description: 'Boshqa matn yuborilganda beriladigan javob.',
    defaultBody: 'E’lon boshqaruvi uchun quyidagi tugma orqali Reklama kabinetini oching.',
    availableVars: ['{f}', '{l}', '{fl}', '{id}'],
  },
] as const;

const defByKey = new Map<string, BotTemplateDefinition>(
  BOT_TEMPLATE_DEFINITIONS.map((d) => [d.key, d]),
);

function keyToDocId(key: string): string {
  return key.replace(/\./g, '__').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function getFirebaseMeta(): { projectId: string; databaseId: string } | null {
  try {
    const raw = fs.readFileSync(FIREBASE_CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
    if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
      return {
        projectId: parsed.projectId,
        databaseId: parsed.firestoreDatabaseId || '(default)',
      };
    }
  } catch {
    // Missing firebase config
  }
  return null;
}

function readCustomTemplates(): Record<string, string> {
  try {
    if (!fs.existsSync(TEMPLATES_FILE)) return {};
    const raw = fs.readFileSync(TEMPLATES_FILE, 'utf8');
    const parsed = JSON.parse(raw) as { templates?: Record<string, string> };
    const out: Record<string, string> = {};
    if (parsed.templates && typeof parsed.templates === 'object') {
      for (const [k, v] of Object.entries(parsed.templates)) {
        if (defByKey.has(k) && typeof v === 'string' && v.trim().length > 0) {
          out[k] = v;
        }
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeCustomTemplates(templates: Record<string, string>): void {
  fs.mkdirSync(DB_DIR, { recursive: true });
  const tmp = `${TEMPLATES_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(
    tmp,
    JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), templates }, null, 2),
    'utf8',
  );
  fs.renameSync(tmp, TEMPLATES_FILE);
}

export interface BotTemplateVars {
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  chatId?: number | string | null;
  role?: string | null;
  count?: number | null;
  customerBotStatus?: string | null;
  superAdminBotStatus?: string | null;
  storageChannelStatus?: string | null;
}

export function renderBotTemplate(template: string, vars: BotTemplateVars): string {
  const f = (vars.firstName ?? '').trim();
  const l = (vars.lastName ?? '').trim(); // null/undefined -> ""
  const fl = l ? `${f} ${l}`.trim() : f; // if l is null -> only first name, no trailing space
  const u = vars.username ? `@${vars.username.replace(/^@/, '')}` : '';
  return template
    .replace(/\{fl\}/g, fl)
    .replace(/\{f\}/g, f)
    .replace(/\{l\}/g, l)
    .replace(/\{u\}/g, u)
    .replace(/\{id\}/g, vars.chatId != null ? String(vars.chatId) : '')
    .replace(/\{role\}/g, vars.role ?? '')
    .replace(/\{count\}/g, vars.count != null ? String(vars.count) : '')
    .replace(/\{customerBotStatus\}/g, vars.customerBotStatus ?? '')
    .replace(/\{superAdminBotStatus\}/g, vars.superAdminBotStatus ?? '')
    .replace(/\{storageChannelStatus\}/g, vars.storageChannelStatus ?? '');
}

export const botTemplatesService = {
  listAll() {
    const custom = readCustomTemplates();
    return BOT_TEMPLATE_DEFINITIONS.map((def) => ({
      ...def,
      body: custom[def.key] ?? def.defaultBody,
      isCustomized: Boolean(custom[def.key]),
    }));
  },

  render(key: BotTemplateKey, vars: BotTemplateVars): string {
    const custom = readCustomTemplates();
    const def = defByKey.get(key);
    const tpl = custom[key] ?? def?.defaultBody ?? '';
    return renderBotTemplate(tpl, vars);
  },

  async syncWithFirestore(idToken: string | null | undefined): Promise<{
    synced: boolean;
    error?: string;
  }> {
    if (!idToken) return { synced: false };
    const meta = getFirebaseMeta();
    if (!meta) return { synced: false, error: 'Firebase topilmadi.' };
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(meta.projectId)}/databases/${encodeURIComponent(meta.databaseId)}/documents/${FIRESTORE_COLLECTION}?pageSize=100`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return { synced: false, error: `Firestore o‘qish xatosi (${res.status}): ${errText.slice(0, 140)}` };
      }
      const data = (await res.json()) as {
        documents?: Array<{
          fields?: { key?: { stringValue?: string }; body?: { stringValue?: string } };
        }>;
      };
      const local = readCustomTemplates();
      const firestoreKeys = new Set<string>();
      let changed = false;
      for (const doc of data.documents ?? []) {
        const k = doc.fields?.key?.stringValue?.trim();
        const b = doc.fields?.body?.stringValue;
        if (k && typeof b === 'string' && b.trim() && defByKey.has(k)) {
          firestoreKeys.add(k);
          if (local[k] !== b) {
            local[k] = b;
            changed = true;
          }
        }
      }
      if (changed) writeCustomTemplates(local);

      // Push any local templates missing in Firestore so restarts never lose them
      for (const [k, b] of Object.entries(local)) {
        if (!firestoreKeys.has(k) && defByKey.has(k) && b.trim()) {
          const def = defByKey.get(k)!;
          const docId = keyToDocId(k);
          const patchUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(meta.projectId)}/databases/${encodeURIComponent(meta.databaseId)}/documents/${FIRESTORE_COLLECTION}/${encodeURIComponent(docId)}`;
          await fetch(patchUrl, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              fields: {
                id: { stringValue: docId },
                key: { stringValue: k },
                body: { stringValue: b },
                bot: { stringValue: def.bot },
                updatedAt: { timestampValue: new Date().toISOString() },
              },
            }),
          });
        }
      }

      return { synced: true };
    } catch (err) {
      return { synced: false, error: err instanceof Error ? err.message : 'Xatolik' };
    }
  },

  async saveTemplate(
    key: BotTemplateKey,
    body: string,
    idToken?: string | null,
  ): Promise<{ syncedToFirestore: boolean; error?: string }> {
    const def = defByKey.get(key);
    if (!def) throw new Error('Noto‘g‘ri xabar kaliti.');
    const local = readCustomTemplates();
    local[key] = body;
    writeCustomTemplates(local);

    const meta = getFirebaseMeta();
    if (idToken && meta) {
      try {
        const docId = keyToDocId(key);
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(meta.projectId)}/databases/${encodeURIComponent(meta.databaseId)}/documents/${FIRESTORE_COLLECTION}/${encodeURIComponent(docId)}`;
        const res = await fetch(url, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            fields: {
              id: { stringValue: docId },
              key: { stringValue: key },
              body: { stringValue: body },
              bot: { stringValue: def.bot },
              updatedAt: { timestampValue: new Date().toISOString() },
            },
          }),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          return {
            syncedToFirestore: false,
            error: `Firestore yozish xatosi (${res.status}): ${errText.slice(0, 140)}`,
          };
        }
        return { syncedToFirestore: true };
      } catch (err) {
        return { syncedToFirestore: false, error: err instanceof Error ? err.message : 'Xatolik' };
      }
    }
    return { syncedToFirestore: false, error: 'Firebase ID tokeni topilmadi.' };
  },

  async resetTemplate(
    key: BotTemplateKey,
    idToken?: string | null,
  ): Promise<{ syncedToFirestore: boolean }> {
    const local = readCustomTemplates();
    delete local[key];
    writeCustomTemplates(local);

    const meta = getFirebaseMeta();
    if (idToken && meta) {
      try {
        const docId = keyToDocId(key);
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(meta.projectId)}/databases/${encodeURIComponent(meta.databaseId)}/documents/${FIRESTORE_COLLECTION}/${encodeURIComponent(docId)}`;
        const res = await fetch(url, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        return { syncedToFirestore: res.ok || res.status === 404 };
      } catch {
        return { syncedToFirestore: false };
      }
    }
    return { syncedToFirestore: false };
  },
};
