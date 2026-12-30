import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  BaseRecord,
  CollectionName,
  DatabaseDocument,
  IdempotencyEntry,
} from '../types/database.types.ts';
import {
  createInitialDatabaseDocument,
  databaseDocumentSchema,
} from '../types/schema.ts';
import {
  ConflictError,
  DataCorruptionError,
  NotFoundError,
  ValidationError,
} from './errors.ts';
import {
  type DriveFileMetadata,
  GoogleDriveService,
} from '../services/google-drive.service.ts';
import { envService } from '../services/env.service.ts';

const MAX_RETRIES = 3;
const MAX_IDEMPOTENCY_KEYS = 500;
const DB_FILE_NAME = 'db.json';
const SCHEMA_FILE_NAME = 'schema.json';

interface ReadSnapshot {
  doc: DatabaseDocument;
  file: DriveFileMetadata;
  rawText: string;
  sha256: string;
}

/**
 * In-process async mutex per Drive db key to prevent overlapping writes
 * from concurrent requests inside this Node.js process.
 *
 * IMPORTANT: Google Drive does NOT offer distributed locks or ACID transactions.
 * Cross-instance races are detected via optimistic checks on revision,
 * modifiedTime, and md5Checksum before applying mutations.
 */
const mutexChains = new Map<string, Promise<unknown>>();

async function withMutex<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = mutexChains.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const next = prev.then(() => current);
  mutexChains.set(key, next);

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (mutexChains.get(key) === next) {
      mutexChains.delete(key);
    }
  }
}

function computeSha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function generateRecordId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export class DatabaseRepository {
  private readonly drive: GoogleDriveService;

  constructor(drive: GoogleDriveService) {
    this.drive = drive;
  }

  private async resolveDatabaseFolder(): Promise<{
    rootFolderId: string;
    databaseFolderId: string;
  }> {
    const structure = await this.drive.inspectPlatformStructure();
    if (!structure.rootFolderId || !structure.folders['database']) {
      throw new NotFoundError(
        'AD_PLATFORM/database folder is not initialized in Google Drive yet.',
      );
    }
    return {
      rootFolderId: structure.rootFolderId,
      databaseFolderId: structure.folders['database'],
    };
  }

  async initializeDatabase(ownerEmail: string, ownerName: string): Promise<{
    rootFolderId: string;
    createdFolders: string[];
    dbFile: DriveFileMetadata;
    schemaFile: DriveFileMetadata | null;
    alreadyExisted: boolean;
    doc: DatabaseDocument;
  }> {
    return withMutex('init:AD_PLATFORM', async () => {
      const folderResult = await this.drive.initializePlatformFolders();
      const databaseFolderId = folderResult.folders['database'];

      // Upload schema.json from project root if available
      let schemaFile: DriveFileMetadata | null = null;
      try {
        const schemaPath = path.resolve(process.cwd(), 'database', 'schema.json');
        const schemaContent = await fs.readFile(schemaPath, 'utf8');
        const existingSchema = await this.drive.findFileByName(
          SCHEMA_FILE_NAME,
          databaseFolderId,
        );
        schemaFile = await this.drive.uploadFileMultipart({
          name: SCHEMA_FILE_NAME,
          mimeType: 'application/json',
          parentId: databaseFolderId,
          content: schemaContent,
          existingFileId: existingSchema?.id,
        });
      } catch {
        // Non-fatal if schema file is missing on disk
      }

      const existingDb = await this.drive.findFileByName(
        DB_FILE_NAME,
        databaseFolderId,
      );

      if (existingDb) {
        const snapshot = await this.readSnapshotFromFile(existingDb);
        return {
          rootFolderId: folderResult.rootFolderId,
          createdFolders: folderResult.createdFolders,
          dbFile: snapshot.file,
          schemaFile,
          alreadyExisted: true,
          doc: snapshot.doc,
        };
      }

      const initialDoc = createInitialDatabaseDocument(
        ownerEmail,
        ownerName,
        folderResult.rootFolderId,
        undefined,
        envService.getDriveRootFolderName(),
      );
      const serialized = JSON.stringify(initialDoc, null, 2);
      const parsed = databaseDocumentSchema.safeParse(JSON.parse(serialized));
      if (!parsed.success) {
        throw new ValidationError('Initial database document failed validation', {
          issues: parsed.error.issues,
        });
      }

      const dbFile = await this.drive.uploadFileMultipart({
        name: DB_FILE_NAME,
        mimeType: 'application/json',
        parentId: databaseFolderId,
        content: serialized,
      });

      // Persist file ID and checksum into _meta cleanly
      initialDoc._meta.driveDbFileId = dbFile.id;
      initialDoc._meta.driveChecksum = dbFile.md5Checksum ?? computeSha256(serialized);
      const updatedText = JSON.stringify(initialDoc, null, 2);
      const finalFile = await this.drive.uploadFileMultipart({
        name: DB_FILE_NAME,
        mimeType: 'application/json',
        parentId: databaseFolderId,
        content: updatedText,
        existingFileId: dbFile.id,
      });

      return {
        rootFolderId: folderResult.rootFolderId,
        createdFolders: folderResult.createdFolders,
        dbFile: finalFile,
        schemaFile,
        alreadyExisted: false,
        doc: initialDoc,
      };
    });
  }

  private async readSnapshotFromFile(file: DriveFileMetadata): Promise<ReadSnapshot> {
    const rawText = await this.drive.downloadFileText(file.id);
    if (!rawText || rawText.trim().length === 0) {
      throw new DataCorruptionError('database/db.json is empty.');
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new DataCorruptionError(
        'database/db.json contains malformed JSON and cannot be parsed safely.',
      );
    }

    const validated = databaseDocumentSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new DataCorruptionError(
        'database/db.json failed schema integrity verification.',
        { issues: validated.error.issues.slice(0, 10) },
      );
    }

    return {
      doc: validated.data as unknown as DatabaseDocument,
      file,
      rawText,
      sha256: computeSha256(rawText),
    };
  }

  async readSnapshot(): Promise<ReadSnapshot> {
    const { databaseFolderId } = await this.resolveDatabaseFolder();
    const dbFile = await this.drive.findFileByName(DB_FILE_NAME, databaseFolderId);
    if (!dbFile) {
      throw new NotFoundError(
        'AD_PLATFORM/database/db.json does not exist. Initialize the platform first.',
      );
    }
    return this.readSnapshotFromFile(dbFile);
  }

  async readDatabase(): Promise<{ doc: DatabaseDocument; file: DriveFileMetadata; sha256: string }> {
    const snap = await this.readSnapshot();
    return { doc: snap.doc, file: snap.file, sha256: snap.sha256 };
  }

  async mutateDatabase<T>(
    updater: (doc: DatabaseDocument) => { doc: DatabaseDocument; result: T },
    options?: {
      expectedRevision?: number;
      idempotencyEntry?: Omit<IdempotencyEntry, 'createdAt'>;
    },
  ): Promise<{ doc: DatabaseDocument; file: DriveFileMetadata; result: T; sha256: string }> {
    const { databaseFolderId } = await this.resolveDatabaseFolder();

    return withMutex(`db:${databaseFolderId}`, async () => {
      for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        const dbFile = await this.drive.findFileByName(DB_FILE_NAME, databaseFolderId);
        if (!dbFile) {
          throw new NotFoundError(
            'AD_PLATFORM/database/db.json does not exist. Initialize the platform first.',
          );
        }

        const beforeMeta = await this.drive.getFileMetadata(dbFile.id);
        const snapshot = await this.readSnapshotFromFile(beforeMeta);

        if (
          typeof options?.expectedRevision === 'number' &&
          snapshot.doc._meta.revision !== options.expectedRevision
        ) {
          throw new ConflictError(
            `Revision mismatch: expected ${options.expectedRevision}, found ${snapshot.doc._meta.revision}`,
            {
              expectedRevision: options.expectedRevision,
              actualRevision: snapshot.doc._meta.revision,
            },
          );
        }

        const now = new Date().toISOString();
        const workingCopy = structuredClone(snapshot.doc);
        const { doc: mutated, result } = updater(workingCopy);

        mutated._meta.revision = snapshot.doc._meta.revision + 1;
        mutated._meta.updatedAt = now;
        mutated._meta.driveDbFileId = dbFile.id;

        if (options?.idempotencyEntry) {
          mutated._meta.idempotencyKeys = [
            {
              ...options.idempotencyEntry,
              createdAt: now,
            },
            ...mutated._meta.idempotencyKeys.filter(
              (entry) => entry.key !== options.idempotencyEntry?.key,
            ),
          ].slice(0, MAX_IDEMPOTENCY_KEYS);
        }

        const serialized = JSON.stringify(mutated, null, 2);
        const validation = databaseDocumentSchema.safeParse(JSON.parse(serialized));
        if (!validation.success) {
          throw new ValidationError(
            'Mutation aborted: resulting db.json failed schema validation.',
            { issues: validation.error.issues.slice(0, 10) },
          );
        }

        // Optimistic remote state check immediately prior to uploading
        const latestMeta = await this.drive.getFileMetadata(dbFile.id);
        const changedRemotely =
          (beforeMeta.modifiedTime &&
            latestMeta.modifiedTime &&
            beforeMeta.modifiedTime !== latestMeta.modifiedTime) ||
          (beforeMeta.md5Checksum &&
            latestMeta.md5Checksum &&
            beforeMeta.md5Checksum !== latestMeta.md5Checksum);

        if (changedRemotely) {
          if (attempt < MAX_RETRIES && typeof options?.expectedRevision !== 'number') {
            await new Promise((r) => setTimeout(r, 150 * attempt));
            continue;
          }
          throw new ConflictError(
            'db.json was modified remotely while processing this update. Please reload and retry.',
            { attempt },
          );
        }

        const updatedFile = await this.drive.uploadFileMultipart({
          name: DB_FILE_NAME,
          mimeType: 'application/json',
          parentId: databaseFolderId,
          content: serialized,
          existingFileId: dbFile.id,
        });

        mutated._meta.driveChecksum = updatedFile.md5Checksum ?? computeSha256(serialized);
        return {
          doc: mutated,
          file: updatedFile,
          result,
          sha256: computeSha256(serialized),
        };
      }

      throw new ConflictError(
        'Exceeded maximum retry attempts due to concurrent Google Drive updates.',
      );
    });
  }

  async overwriteFromRestore(
    restoredDoc: DatabaseDocument,
  ): Promise<{ file: DriveFileMetadata; doc: DatabaseDocument; sha256: string }> {
    const validated = databaseDocumentSchema.safeParse(restoredDoc);
    if (!validated.success) {
      throw new DataCorruptionError('Backup document failed schema validation.', {
        issues: validated.error.issues.slice(0, 10),
      });
    }

    const { databaseFolderId } = await this.resolveDatabaseFolder();
    return withMutex(`db:${databaseFolderId}`, async () => {
      const dbFile = await this.drive.findFileByName(DB_FILE_NAME, databaseFolderId);
      const currentSnap = dbFile ? await this.readSnapshotFromFile(dbFile) : null;
      const now = new Date().toISOString();

      const nextDoc = structuredClone(validated.data) as unknown as DatabaseDocument;
      nextDoc._meta.revision = (currentSnap?.doc._meta.revision ?? nextDoc._meta.revision) + 1;
      nextDoc._meta.updatedAt = now;
      if (dbFile) {
        nextDoc._meta.driveDbFileId = dbFile.id;
      }

      const serialized = JSON.stringify(nextDoc, null, 2);
      const updatedFile = await this.drive.uploadFileMultipart({
        name: DB_FILE_NAME,
        mimeType: 'application/json',
        parentId: databaseFolderId,
        content: serialized,
        existingFileId: dbFile?.id,
      });

      nextDoc._meta.driveChecksum = updatedFile.md5Checksum ?? computeSha256(serialized);
      return {
        file: updatedFile,
        doc: nextDoc,
        sha256: computeSha256(serialized),
      };
    });
  }

  async findIdempotencyEntry(key: string): Promise<IdempotencyEntry | null> {
    const snap = await this.readSnapshot();
    return snap.doc._meta.idempotencyKeys.find((e) => e.key === key) ?? null;
  }

  async listCollection<K extends CollectionName>(
    collection: K,
    filters?: { status?: string; search?: string },
  ): Promise<{ items: DatabaseDocument[K]; revision: number; updatedAt: string }> {
    const snap = await this.readSnapshot();
    let items = [...snap.doc[collection]] as BaseRecord[];

    if (filters?.status && filters.status !== 'all') {
      items = items.filter((item) => item.status === filters.status);
    }

    if (filters?.search && filters.search.trim().length > 0) {
      const q = filters.search.trim().toLowerCase();
      items = items.filter((item) => JSON.stringify(item).toLowerCase().includes(q));
    }

    return {
      items: items as DatabaseDocument[K],
      revision: snap.doc._meta.revision,
      updatedAt: snap.doc._meta.updatedAt,
    };
  }

  async insertRecord<K extends CollectionName>(
    collection: K,
    payload: Record<string, unknown>,
    options?: {
      idPrefix?: string;
      expectedRevision?: number;
      idempotencyEntry?: Omit<IdempotencyEntry, 'createdAt'>;
    },
  ): Promise<{ record: BaseRecord; revision: number }> {
    const prefix = options?.idPrefix ?? collection.slice(0, 4);
    const now = new Date().toISOString();

    const mutation = await this.mutateDatabase(
      (doc) => {
        const record: BaseRecord & Record<string, unknown> = {
          ...payload,
          id: typeof payload.id === 'string' && payload.id.trim()
            ? payload.id.trim()
            : generateRecordId(prefix),
          createdAt: now,
          updatedAt: now,
          status:
            typeof payload.status === 'string' && payload.status.trim()
              ? (payload.status as BaseRecord['status'])
              : 'active',
        };
        (doc[collection] as BaseRecord[]).unshift(record);
        return { doc, result: record };
      },
      {
        expectedRevision: options?.expectedRevision,
        idempotencyEntry: options?.idempotencyEntry,
      },
    );

    return {
      record: mutation.result,
      revision: mutation.doc._meta.revision,
    };
  }

  async updateRecord<K extends CollectionName>(
    collection: K,
    id: string,
    patch: Record<string, unknown>,
    options?: { expectedRevision?: number },
  ): Promise<{ record: BaseRecord; revision: number }> {
    const now = new Date().toISOString();
    const mutation = await this.mutateDatabase(
      (doc) => {
        const list = doc[collection] as unknown as Array<BaseRecord & Record<string, unknown>>;
        const idx = list.findIndex((item) => item.id === id);
        if (idx === -1) {
          throw new NotFoundError(`Record '${id}' not found in '${collection}'.`);
        }

        const existing = list[idx];
        const safePatch = { ...patch };
        delete safePatch.id;
        delete safePatch.createdAt;

        const updated: BaseRecord & Record<string, unknown> = {
          ...existing,
          ...safePatch,
          id: existing.id,
          createdAt: existing.createdAt,
          updatedAt: now,
        };
        list[idx] = updated;
        return { doc, result: updated };
      },
      { expectedRevision: options?.expectedRevision },
    );

    return {
      record: mutation.result,
      revision: mutation.doc._meta.revision,
    };
  }

  async deleteRecord<K extends CollectionName>(
    collection: K,
    id: string,
    options?: { expectedRevision?: number },
  ): Promise<{ deletedId: string; revision: number }> {
    const mutation = await this.mutateDatabase(
      (doc) => {
        const list = doc[collection] as BaseRecord[];
        const idx = list.findIndex((item) => item.id === id);
        if (idx === -1) {
          throw new NotFoundError(`Record '${id}' not found in '${collection}'.`);
        }
        list.splice(idx, 1);
        return { doc, result: id };
      },
      { expectedRevision: options?.expectedRevision },
    );

    return {
      deletedId: mutation.result,
      revision: mutation.doc._meta.revision,
    };
  }
}
