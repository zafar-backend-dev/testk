import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { ALL_COLLECTIONS, type CollectionName, type MediaAssetRef } from '../types/platform';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'ziyatovzafar98@gmail.com';

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export function makeSafeId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  const cleaned = `${prefix}_${Date.now()}_${random}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return ID_PATTERN.test(cleaned) ? cleaned : `rec_${Date.now()}`;
}

function serializeValue(val: unknown): unknown {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (Array.isArray(val)) return val.map(serializeValue);
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = serializeValue(v);
    }
    return out;
  }
  return val;
}

export function serializeDoc(id: string, data: DocumentData): Record<string, unknown> {
  const serialized = serializeValue(data) as Record<string, unknown>;
  return { ...serialized, id: String(serialized.id ?? id) };
}

export function isBootstrappedOwner(user: User | null): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL,
  );
}

export async function checkIsAdmin(user: User | null): Promise<{
  isAdmin: boolean;
  roleCode: string | null;
}> {
  if (!user || !user.emailVerified) return { isAdmin: false, roleCode: null };
  if (isBootstrappedOwner(user)) {
    return { isAdmin: true, roleCode: 'super_admin' };
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    if (!snap.exists()) return { isAdmin: false, roleCode: null };
    const data = snap.data();
    return {
      isAdmin: data.status === 'active',
      roleCode: typeof data.roleId === 'string' ? data.roleId : 'admin',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getCollectionCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  const targets: Array<CollectionName | 'media_assets'> = [...ALL_COLLECTIONS, 'media_assets'];
  await Promise.all(
    targets.map(async (col) => {
      try {
        const snap = await getCountFromServer(collection(db, col));
        counts[col] = snap.data().count;
      } catch {
        counts[col] = 0;
      }
    }),
  );
  return counts;
}

export async function listCollectionDocs(
  colName: CollectionName | 'media_assets',
  maxRows = 100,
): Promise<Array<Record<string, unknown>>> {
  const path = colName;
  try {
    const q = query(collection(db, colName), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs.map((d) => serializeDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listPublicCatalog(
  colName: 'channels' | 'pricing_plans' | 'advertisement_categories' | 'advertisement_templates',
  maxRows = 50,
): Promise<Array<Record<string, unknown>>> {
  const path = colName;
  try {
    const q = query(
      collection(db, colName),
      where('status', '==', 'active'),
      limit(maxRows),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => serializeDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCollectionDoc(
  colName: CollectionName | 'media_assets',
  docId: string,
): Promise<void> {
  const path = `${colName}/${docId}`;
  try {
    await deleteDoc(doc(db, colName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function writeAuditLog(params: {
  action: string;
  resourceType: string;
  resourceId?: string;
  status?: 'completed' | 'failed';
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const id = makeSafeId('audit');
  const path = `audit_logs/${id}`;
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      id,
      actorType: 'admin',
      actorId: user.uid,
      actorEmail: (user.email ?? '').slice(0, 200),
      action: params.action.slice(0, 120),
      resourceType: params.resourceType.slice(0, 64),
      ...(params.resourceId ? { resourceId: params.resourceId.slice(0, 128) } : {}),
      status: params.status ?? 'completed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function seedInitialPlatformData(user: User): Promise<void> {
  const batch = writeBatch(db);
  const adminRef = doc(db, 'admins', user.uid);
  const email = (user.email ?? BOOTSTRAPPED_ADMIN_EMAIL).toLowerCase().slice(0, 200);
  const displayName = (user.displayName ?? email.split('@')[0] ?? 'Admin').slice(0, 120);

  batch.set(adminRef, {
    id: user.uid,
    email,
    displayName,
    roleId: 'role_super_admin',
    isOwner: true,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const roles = [
    {
      id: 'role_super_admin',
      code: 'super_admin',
      name: 'Super Admin',
      description: 'Barcha tizim bo‘limlariga to‘liq ruxsat.',
      permissionCodes: [
        'dashboard.view',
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
      code: 'moderator',
      name: 'Moderator',
      description: 'E’lonlar va kanallarni tekshirish.',
      permissionCodes: ['dashboard.view', 'database.read', 'ads.moderate', 'media.upload'],
    },
    {
      id: 'role_finance_admin',
      code: 'finance_admin',
      name: 'Finance Admin',
      description: 'Hamyon, to‘lov va tranzaksiyalarni boshqarish.',
      permissionCodes: ['dashboard.view', 'database.read', 'finance.manage', 'audit.view'],
    },
  ];

  for (const r of roles) {
    batch.set(doc(db, 'roles', r.id), {
      ...r,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const perms = [
    { code: 'dashboard.view', module: 'dashboard', description: 'Admin umumiy ko‘rinish' },
    { code: 'database.read', module: 'database', description: 'Kolleksiyalarni o‘qish' },
    { code: 'database.write', module: 'database', description: 'Kolleksiyalarga yozish' },
    { code: 'media.upload', module: 'media', description: 'Telegram file_id media yuklash' },
    { code: 'ads.moderate', module: 'advertisements', description: 'E’lonlarni moderatsiya qilish' },
    { code: 'admins.manage', module: 'security', description: 'Admin va sozlamalar boshqaruvi' },
  ];

  for (const p of perms) {
    const id = `perm_${p.code.replace(/\./g, '_')}`;
    batch.set(doc(db, 'permissions', id), {
      id,
      ...p,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const auditId = makeSafeId('audit');
  batch.set(doc(db, 'audit_logs', auditId), {
    id: auditId,
    actorType: 'admin',
    actorId: user.uid,
    actorEmail: email,
    action: 'firestore.initialized',
    resourceType: 'database',
    resourceId: 'firestore',
    status: 'completed',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'admins/roles/permissions');
  }
}

export async function saveMediaAssetMetadata(asset: MediaAssetRef): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Avval Admin hisobingiz bilan kiring.');
  const id = makeSafeId('media');
  const path = `media_assets/${id}`;
  const fileId = asset.telegramFileId ?? asset.driveFileId ?? '';
  try {
    await setDoc(doc(db, 'media_assets', id), {
      id,
      ownerId: user.uid,
      telegramFileId: fileId.slice(0, 300),
      fileName: asset.fileName.slice(0, 160),
      mimeType: asset.mimeType.slice(0, 80),
      sizeBytes: Math.max(0, Math.min(52428800, Number(asset.sizeBytes) || 0)),
      folder: asset.folder,
      ...(typeof asset.telegramMessageId === 'number'
        ? { telegramMessageId: asset.telegramMessageId }
        : {}),
      mediaUrl: (asset.mediaUrl || `/api/media/${encodeURIComponent(fileId)}`).slice(0, 400),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listMediaAssets(): Promise<MediaAssetRef[]> {
  const docs = await listCollectionDocs('media_assets', 100);
  return docs.map((d) => ({
    id: String(d.id ?? ''),
    telegramFileId: String(d.telegramFileId ?? ''),
    telegramMessageId:
      typeof d.telegramMessageId === 'number' ? d.telegramMessageId : undefined,
    fileName: String(d.fileName ?? ''),
    mimeType: String(d.mimeType ?? 'application/octet-stream'),
    sizeBytes: Number(d.sizeBytes ?? 0),
    folder:
      d.folder === 'videos' || d.folder === 'advertisements' ? d.folder : 'images',
    mediaUrl: String(
      d.mediaUrl ?? `/api/media/${encodeURIComponent(String(d.telegramFileId ?? ''))}`,
    ),
    uploadedAt: String(d.createdAt ?? d.updatedAt ?? new Date().toISOString()),
  }));
}

export async function createQuickChannel(input: {
  title: string;
  username?: string;
  subscribers: number;
  priceAmount: number;
  currency: 'UZS' | 'USD';
}): Promise<string> {
  const id = makeSafeId('ch');
  const path = `channels/${id}`;
  try {
    await setDoc(doc(db, 'channels', id), {
      id,
      title: input.title.trim().slice(0, 140),
      ...(input.username?.trim() ? { username: input.username.trim().slice(0, 64) } : {}),
      subscribers: Math.max(0, Number(input.subscribers) || 0),
      priceAmount: Math.max(0, Number(input.priceAmount) || 0),
      currency: input.currency,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({ action: 'channel.created', resourceType: 'channels', resourceId: id });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAdvertisementStatus(
  adId: string,
  status: 'approved' | 'rejected' | 'published' | 'paused' | 'completed' | 'archived',
): Promise<void> {
  const path = `advertisements/${adId}`;
  try {
    await updateDoc(doc(db, 'advertisements', adId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: `advertisement.${status}`,
      resourceType: 'advertisements',
      resourceId: adId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface BackupPayload {
  schemaVersion: string;
  exportedAt: string;
  database: 'firebase_firestore';
  collections: Record<string, Array<Record<string, unknown>>>;
}

export async function exportDatabaseBackupJson(): Promise<BackupPayload> {
  const collections: Record<string, Array<Record<string, unknown>>> = {};
  const targets: Array<CollectionName | 'media_assets'> = [...ALL_COLLECTIONS, 'media_assets'];
  await Promise.all(
    targets.map(async (col) => {
      collections[col] = await listCollectionDocs(col, 500);
    }),
  );
  return {
    schemaVersion: '2.0.0',
    exportedAt: new Date().toISOString(),
    database: 'firebase_firestore',
    collections,
  };
}

export async function restoreCollectionFromJson(
  colName: CollectionName | 'media_assets',
  records: Array<Record<string, unknown>>,
): Promise<number> {
  if (records.length === 0) return 0;
  let restored = 0;
  const chunkSize = 400;
  for (let i = 0; i < records.length; i += chunkSize) {
    const batch = writeBatch(db);
    const slice = records.slice(i, i + chunkSize);
    for (const raw of slice) {
      const id = String(raw.id ?? '').trim();
      if (!ID_PATTERN.test(id)) continue;
      // Strip timestamps so serverTimestamp satisfies temporal integrity rules
      const clean: Record<string, unknown> = { ...raw };
      delete clean.createdAt;
      delete clean.updatedAt;
      // Never write secret settings to Firestore
      if (colName === 'system_settings' && clean.isSecret === true) continue;
      batch.set(
        doc(db, colName, id),
        {
          ...clean,
          id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: false },
      );
      restored += 1;
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, colName);
    }
  }
  await writeAuditLog({
    action: 'backup.restored',
    resourceType: colName,
    resourceId: `${restored}_docs`,
  });
  return restored;
}
