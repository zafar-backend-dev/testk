import fs from 'node:fs';
import path from 'node:path';
import {
  envService,
  MANAGED_SETTINGS_SCHEMA,
  type ManagedSettingKey,
} from './env.service.ts';

const DB_DIR = path.resolve(process.cwd(), 'database');
const DB_FILE = path.join(DB_DIR, 'runtime-settings.json');
const FIREBASE_CONFIG_FILE = path.resolve(process.cwd(), 'firebase-applet-config.json');
const FIRESTORE_COLLECTION = 'private_runtime_config';

export interface CustomEnvVarRecord {
  key: string;
  label: string;
  group: 'telegram' | 'drive' | 'security';
  isSecret: boolean;
  description: string;
  value: string;
  updatedAt: string;
}

interface DiskRuntimeConfig {
  version: number;
  revision: number;
  updatedAt: string;
  values: Record<string, string>;
  custom: Record<string, CustomEnvVarRecord>;
}

interface FirestoreConfigMeta {
  projectId: string;
  databaseId: string;
}

const schemaByKey = new Map<string, (typeof MANAGED_SETTINGS_SCHEMA)[number]>(
  MANAGED_SETTINGS_SCHEMA.map((s) => [s.key, s]),
);

let cachedFirebaseMeta: FirestoreConfigMeta | null | undefined;
let currentRevision = 1;
let lastFirestoreSyncAt: string | null = null;

function getFirebaseMeta(): FirestoreConfigMeta | null {
  if (cachedFirebaseMeta !== undefined) return cachedFirebaseMeta;
  try {
    const raw = fs.readFileSync(FIREBASE_CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
      cachedFirebaseMeta = {
        projectId: parsed.projectId,
        databaseId: parsed.firestoreDatabaseId || '(default)',
      };
      return cachedFirebaseMeta;
    }
  } catch {
    // Missing firebase config
  }
  cachedFirebaseMeta = null;
  return null;
}

function keyToDocId(key: string): string {
  return key.replace(/\./g, '__').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function maskValue(val: string): string {
  if (!val) return '';
  if (val.length <= 8) return '••••••';
  return `••••••${val.slice(-4)}`;
}

function readDiskConfig(): DiskRuntimeConfig {
  try {
    if (!fs.existsSync(DB_FILE)) {
      return {
        version: 2,
        revision: 1,
        updatedAt: new Date().toISOString(),
        values: {},
        custom: {},
      };
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DiskRuntimeConfig>;
    const cleanValues: Record<string, string> = {};
    if (parsed.values && typeof parsed.values === 'object') {
      for (const [k, v] of Object.entries(parsed.values)) {
        if (schemaByKey.has(k) && typeof v === 'string' && v.trim().length > 0) {
          cleanValues[k] = v.trim();
        }
      }
    }
    const cleanCustom: Record<string, CustomEnvVarRecord> = {};
    if (parsed.custom && typeof parsed.custom === 'object') {
      for (const [k, entry] of Object.entries(parsed.custom)) {
        if (entry && typeof entry === 'object' && typeof entry.value === 'string') {
          cleanCustom[k] = {
            key: k,
            label: typeof entry.label === 'string' && entry.label ? entry.label : k,
            group:
              entry.group === 'drive' || entry.group === 'security' ? entry.group : 'telegram',
            isSecret: Boolean(entry.isSecret),
            description: typeof entry.description === 'string' ? entry.description : '',
            value: entry.value,
            updatedAt:
              typeof entry.updatedAt === 'string'
                ? entry.updatedAt
                : new Date().toISOString(),
          };
        }
      }
    }
    return {
      version: 2,
      revision: typeof parsed.revision === 'number' && parsed.revision >= 1 ? parsed.revision : 1,
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      values: cleanValues,
      custom: cleanCustom,
    };
  } catch {
    return {
      version: 2,
      revision: 1,
      updatedAt: new Date().toISOString(),
      values: {},
      custom: {},
    };
  }
}

function writeDiskConfig(
  values: Record<string, string>,
  custom: Record<string, CustomEnvVarRecord>,
  revision: number,
): void {
  fs.mkdirSync(DB_DIR, { recursive: true });
  const payload: DiskRuntimeConfig = {
    version: 2,
    revision,
    updatedAt: new Date().toISOString(),
    values,
    custom,
  };
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(tmpFile, DB_FILE);
  currentRevision = revision;
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export function getRuntimeConfigMeta() {
  const disk = readDiskConfig();
  return {
    revision: currentRevision,
    storageMode: 'db_and_firestore' as const,
    lastFirestoreSyncAt,
    diskCount: Object.keys(disk.values).length + Object.keys(disk.custom).length,
    envDisabled: true,
  };
}

/**
 * Loads persisted DB settings synchronously on server startup.
 * Strictly DB-only: NEVER reads from .env or process.env.
 */
export function bootstrapRuntimeConfigFromDisk(): void {
  const existing = readDiskConfig();
  currentRevision = existing.revision;
  envService.clearAllRuntimeValues();
  envService.hydrateFromDbMap(existing.values);
  if (!fs.existsSync(DB_FILE)) {
    try {
      writeDiskConfig(existing.values, existing.custom, currentRevision);
    } catch (err) {
      console.error('[AD PLATFORM] Failed to initialize runtime settings DB:', err);
    }
  }
}

export function listCustomEnvVarsView() {
  const disk = readDiskConfig();
  return Object.values(disk.custom)
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((item) => ({
      key: item.key,
      envName: item.key,
      label: item.label,
      group: item.group,
      isSecret: item.isSecret,
      description: item.description,
      configured: item.value.length > 0,
      source: 'db' as const,
      value: item.isSecret ? '' : item.value,
      maskedHint: item.isSecret ? maskValue(item.value) : '',
      isCustom: true,
      updatedAt: item.updatedAt,
    }));
}

async function firestoreUpsertKey(
  idToken: string,
  meta: FirestoreConfigMeta,
  key: string,
  value: string,
  group: 'telegram' | 'drive' | 'security',
  isSecret: boolean,
): Promise<void> {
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
        value: { stringValue: value },
        group: { stringValue: group },
        isSecret: { booleanValue: isSecret },
        updatedAt: { timestampValue: new Date().toISOString() },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore yozish xatosi (${res.status}): ${errText.slice(0, 180)}`);
  }
}

async function firestoreDeleteKey(
  idToken: string,
  meta: FirestoreConfigMeta,
  key: string,
): Promise<void> {
  const docId = keyToDocId(key);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(meta.projectId)}/databases/${encodeURIComponent(meta.databaseId)}/documents/${FIRESTORE_COLLECTION}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (!res.ok && res.status !== 404) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore o‘chirish xatosi (${res.status}): ${errText.slice(0, 180)}`);
  }
}

export async function syncRuntimeConfigWithFirestore(
  idToken: string | null | undefined,
): Promise<{ synced: boolean; pulledCount: number; pushedCount: number; error?: string }> {
  if (!idToken) {
    return { synced: false, pulledCount: 0, pushedCount: 0 };
  }
  const meta = getFirebaseMeta();
  if (!meta) {
    return {
      synced: false,
      pulledCount: 0,
      pushedCount: 0,
      error: 'Firebase konfiguratsiyasi topilmadi.',
    };
  }

  try {
    const listUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(meta.projectId)}/databases/${encodeURIComponent(meta.databaseId)}/documents/${FIRESTORE_COLLECTION}?pageSize=200`;
    const res = await fetch(listUrl, {
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        synced: false,
        pulledCount: 0,
        pushedCount: 0,
        error: `Firestore o‘qish xatosi (${res.status}): ${errText.slice(0, 140)}`,
      };
    }

    const body = (await res.json()) as {
      documents?: Array<{
        fields?: {
          key?: { stringValue?: string };
          value?: { stringValue?: string };
          group?: { stringValue?: string };
          isSecret?: { booleanValue?: boolean };
          updatedAt?: { timestampValue?: string };
        };
      }>;
    };

    const disk = readDiskConfig();
    const mergedValues: Record<string, string> = { ...disk.values };
    const mergedCustom: Record<string, CustomEnvVarRecord> = { ...disk.custom };
    const firestoreKeys = new Set<string>();
    let pulledCount = 0;

    for (const doc of body.documents ?? []) {
      const key = doc.fields?.key?.stringValue?.trim();
      const val = doc.fields?.value?.stringValue?.trim();
      if (!key || !val) continue;
      firestoreKeys.add(key);

      if (schemaByKey.has(key)) {
        if (mergedValues[key] !== val) {
          mergedValues[key] = val;
          pulledCount++;
        }
      } else {
        const groupRaw = doc.fields?.group?.stringValue;
        const group: 'telegram' | 'drive' | 'security' =
          groupRaw === 'drive' || groupRaw === 'security' ? groupRaw : 'telegram';
        if (mergedCustom[key]?.value !== val) {
          mergedCustom[key] = {
            key,
            label: mergedCustom[key]?.label ?? key,
            group,
            isSecret: Boolean(doc.fields?.isSecret?.booleanValue),
            description: mergedCustom[key]?.description ?? '',
            value: val,
            updatedAt: doc.fields?.updatedAt?.timestampValue ?? new Date().toISOString(),
          };
          pulledCount++;
        }
      }
    }

    envService.hydrateFromDbMap(mergedValues);
    if (pulledCount > 0) {
      writeDiskConfig(mergedValues, mergedCustom, currentRevision + 1);
    }

    // Push any local DB keys missing in Firestore (never reads .env!)
    let pushedCount = 0;
    const pushTargets: Array<{
      key: string;
      value: string;
      group: 'telegram' | 'drive' | 'security';
      isSecret: boolean;
    }> = [];

    for (const fieldMeta of MANAGED_SETTINGS_SCHEMA) {
      const localVal = mergedValues[fieldMeta.key];
      if (localVal && !firestoreKeys.has(fieldMeta.key)) {
        pushTargets.push({
          key: fieldMeta.key,
          value: localVal,
          group: fieldMeta.group,
          isSecret: fieldMeta.isSecret,
        });
      }
    }
    for (const custom of Object.values(mergedCustom)) {
      if (custom.value && !firestoreKeys.has(custom.key)) {
        pushTargets.push({
          key: custom.key,
          value: custom.value,
          group: custom.group,
          isSecret: custom.isSecret,
        });
      }
    }

    if (pushTargets.length > 0) {
      await Promise.all(
        pushTargets.map(async (t) => {
          await firestoreUpsertKey(idToken, meta, t.key, t.value, t.group, t.isSecret);
          pushedCount++;
        }),
      );
    }

    lastFirestoreSyncAt = new Date().toISOString();
    return { synced: true, pulledCount, pushedCount };
  } catch (err) {
    return {
      synced: false,
      pulledCount: 0,
      pushedCount: 0,
      error: err instanceof Error ? err.message : 'Firestore sinxronizatsiya xatosi.',
    };
  }
}

export async function persistRuntimeUpdates(
  updates: Partial<Record<ManagedSettingKey, string | null>>,
  idToken?: string | null,
): Promise<{
  revision: number;
  syncedToFirestore: boolean;
  firestoreError?: string;
}> {
  const disk = readDiskConfig();
  const nextValues: Record<string, string> = { ...disk.values };
  const changedEntries: Array<{
    key: ManagedSettingKey;
    value: string | null;
    group: 'telegram' | 'drive' | 'security';
    isSecret: boolean;
  }> = [];

  for (const [rawKey, rawVal] of Object.entries(updates)) {
    const fieldMeta = schemaByKey.get(rawKey);
    if (!fieldMeta) continue;
    const key = rawKey as ManagedSettingKey;
    const cleaned = typeof rawVal === 'string' && rawVal.trim().length > 0 ? rawVal.trim() : null;
    if (cleaned) {
      nextValues[key] = cleaned;
      envService.setRuntimeValue(key, cleaned, true);
    } else {
      delete nextValues[key];
      envService.setRuntimeValue(key, null, true);
    }
    changedEntries.push({
      key,
      value: cleaned,
      group: fieldMeta.group,
      isSecret: fieldMeta.isSecret,
    });
  }

  const nextRevision = currentRevision + 1;
  writeDiskConfig(nextValues, disk.custom, nextRevision);

  let syncedToFirestore = false;
  let firestoreError: string | undefined;

  const meta = getFirebaseMeta();
  if (idToken && meta && changedEntries.length > 0) {
    try {
      await Promise.all(
        changedEntries.map((entry) =>
          entry.value
            ? firestoreUpsertKey(
                idToken,
                meta,
                entry.key,
                entry.value,
                entry.group,
                entry.isSecret,
              )
            : firestoreDeleteKey(idToken, meta, entry.key),
        ),
      );
      syncedToFirestore = true;
      lastFirestoreSyncAt = new Date().toISOString();
    } catch (err) {
      firestoreError =
        err instanceof Error ? err.message : 'Firestore ga saqlashda xatolik yuz berdi.';
    }
  }

  return {
    revision: nextRevision,
    syncedToFirestore,
    firestoreError,
  };
}

export async function upsertCustomEnvVar(
  input: {
    key: string;
    label?: string;
    group?: 'telegram' | 'drive' | 'security';
    isSecret?: boolean;
    description?: string;
    value: string;
  },
  idToken?: string | null,
): Promise<{
  item: CustomEnvVarRecord;
  revision: number;
  syncedToFirestore: boolean;
  firestoreError?: string;
}> {
  const cleanKey = input.key.trim();
  const disk = readDiskConfig();
  const group: 'telegram' | 'drive' | 'security' =
    input.group === 'drive' || input.group === 'security' ? input.group : 'telegram';
  const existing = disk.custom[cleanKey];
  const record: CustomEnvVarRecord = {
    key: cleanKey,
    label: (input.label ?? existing?.label ?? cleanKey).trim(),
    group,
    isSecret: input.isSecret ?? existing?.isSecret ?? false,
    description: (input.description ?? existing?.description ?? '').trim(),
    value: input.value.trim(),
    updatedAt: new Date().toISOString(),
  };

  const nextCustom = { ...disk.custom, [cleanKey]: record };
  const nextRevision = currentRevision + 1;
  writeDiskConfig(disk.values, nextCustom, nextRevision);

  let syncedToFirestore = false;
  let firestoreError: string | undefined;
  const meta = getFirebaseMeta();
  if (idToken && meta) {
    try {
      await firestoreUpsertKey(
        idToken,
        meta,
        cleanKey,
        record.value,
        record.group,
        record.isSecret,
      );
      syncedToFirestore = true;
      lastFirestoreSyncAt = new Date().toISOString();
    } catch (err) {
      firestoreError =
        err instanceof Error ? err.message : 'Firestore ga saqlashda xatolik yuz berdi.';
    }
  }

  return {
    item: record,
    revision: nextRevision,
    syncedToFirestore,
    firestoreError,
  };
}

export async function deleteCustomEnvVar(
  key: string,
  idToken?: string | null,
): Promise<{
  deleted: boolean;
  revision: number;
  syncedToFirestore: boolean;
  firestoreError?: string;
}> {
  const cleanKey = key.trim();
  const disk = readDiskConfig();
  if (!disk.custom[cleanKey]) {
    return { deleted: false, revision: currentRevision, syncedToFirestore: false };
  }
  const nextCustom = { ...disk.custom };
  delete nextCustom[cleanKey];
  const nextRevision = currentRevision + 1;
  writeDiskConfig(disk.values, nextCustom, nextRevision);

  let syncedToFirestore = false;
  let firestoreError: string | undefined;
  const meta = getFirebaseMeta();
  if (idToken && meta) {
    try {
      await firestoreDeleteKey(idToken, meta, cleanKey);
      syncedToFirestore = true;
      lastFirestoreSyncAt = new Date().toISOString();
    } catch (err) {
      firestoreError =
        err instanceof Error ? err.message : 'Firestore dan o‘chirishda xatolik yuz berdi.';
    }
  }

  return {
    deleted: true,
    revision: nextRevision,
    syncedToFirestore,
    firestoreError,
  };
}
