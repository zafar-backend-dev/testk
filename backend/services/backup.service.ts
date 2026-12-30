import crypto from 'node:crypto';
import { databaseDocumentSchema } from '../types/schema.ts';
import type { DatabaseDocument } from '../types/database.types.ts';
import { DataCorruptionError, NotFoundError } from '../repositories/errors.ts';
import { DatabaseRepository } from '../repositories/database.repository.ts';
import {
  type DriveFileMetadata,
  GoogleDriveService,
} from './google-drive.service.ts';

export type BackupTier = 'daily' | 'weekly';

export interface BackupEntry {
  id: string;
  name: string;
  tier: BackupTier;
  sizeBytes: number;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
  md5Checksum?: string;
}

export class BackupService {
  private readonly drive: GoogleDriveService;
  private readonly repo: DatabaseRepository;

  constructor(drive: GoogleDriveService) {
    this.drive = drive;
    this.repo = new DatabaseRepository(drive);
  }

  async createBackup(
    tier: BackupTier = 'daily',
    actorEmail?: string,
  ): Promise<{ backupFile: DriveFileMetadata; revision: number; sha256: string }> {
    const structure = await this.drive.inspectPlatformStructure();
    const targetFolderPath = tier === 'weekly' ? 'backups/weekly' : 'backups/daily';
    const targetFolderId = structure.folders[targetFolderPath];
    if (!targetFolderId) {
      throw new NotFoundError(`AD_PLATFORM/${targetFolderPath} folder is missing.`);
    }

    const snapshot = await this.repo.readSnapshot();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `db-backup-${tier}-rev${snapshot.doc._meta.revision}-${stamp}.json`;
    const sha256 = crypto.createHash('sha256').update(snapshot.rawText, 'utf8').digest('hex');

    const backupFile = await this.drive.uploadFileMultipart({
      name: fileName,
      mimeType: 'application/json',
      parentId: targetFolderId,
      content: snapshot.rawText,
    });

    // Update metadata and append audit log inside db.json
    await this.repo.mutateDatabase((doc) => {
      const now = new Date().toISOString();
      doc._meta.lastBackupAt = now;
      doc._meta.lastBackupFileId = backupFile.id;
      doc.audit_logs.unshift({
        id: `audit_${crypto.randomUUID().slice(0, 12)}`,
        createdAt: now,
        updatedAt: now,
        status: 'completed',
        actorType: 'admin',
        actorId: actorEmail ?? 'admin',
        actorEmail,
        action: `backup.created.${tier}`,
        resourceType: 'backup',
        resourceId: backupFile.id,
        details: {
          fileName,
          tier,
          revision: snapshot.doc._meta.revision,
          sha256,
        },
      });
      return { doc, result: backupFile.id };
    });

    return {
      backupFile,
      revision: snapshot.doc._meta.revision,
      sha256,
    };
  }

  async listBackups(): Promise<BackupEntry[]> {
    const structure = await this.drive.inspectPlatformStructure();
    const entries: BackupEntry[] = [];

    for (const tier of ['daily', 'weekly'] as BackupTier[]) {
      const folderId = structure.folders[`backups/${tier}`];
      if (!folderId) continue;
      const files = await this.drive.listFolderContents(folderId);
      for (const file of files) {
        if (!file.name.endsWith('.json')) continue;
        entries.push({
          id: file.id,
          name: file.name,
          tier,
          sizeBytes: Number(file.size ?? 0),
          createdTime: file.createdTime,
          modifiedTime: file.modifiedTime,
          webViewLink: file.webViewLink,
          md5Checksum: file.md5Checksum,
        });
      }
    }

    return entries.sort((a, b) =>
      (b.createdTime ?? '').localeCompare(a.createdTime ?? ''),
    );
  }

  async restoreBackup(
    backupFileId: string,
    actorEmail?: string,
  ): Promise<{
    safetyBackupId: string | null;
    restoredFile: DriveFileMetadata;
    revision: number;
  }> {
    const rawBackup = await this.drive.downloadFileText(backupFileId);
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBackup);
    } catch {
      throw new DataCorruptionError('Selected backup file contains invalid JSON.');
    }

    const validated = databaseDocumentSchema.safeParse(parsed);
    if (!validated.success) {
      throw new DataCorruptionError(
        'Selected backup file does not match the database schema.',
        { issues: validated.error.issues.slice(0, 10) },
      );
    }

    // Create a safety snapshot before overwriting the active db.json
    let safetyBackupId: string | null = null;
    try {
      const safety = await this.createBackup('daily', actorEmail);
      safetyBackupId = safety.backupFile.id;
    } catch {
      // If active db.json is corrupted, proceed with recovery without blocking restore
      safetyBackupId = null;
    }

    const restoredDoc = structuredClone(validated.data) as unknown as DatabaseDocument;
    const now = new Date().toISOString();
    restoredDoc.audit_logs.unshift({
      id: `audit_${crypto.randomUUID().slice(0, 12)}`,
      createdAt: now,
      updatedAt: now,
      status: 'completed',
      actorType: 'admin',
      actorId: actorEmail ?? 'admin',
      actorEmail,
      action: 'backup.restored',
      resourceType: 'database',
      resourceId: backupFileId,
      details: {
        backupFileId,
        safetyBackupId,
      },
    });

    const result = await this.repo.overwriteFromRestore(restoredDoc);
    return {
      safetyBackupId,
      restoredFile: result.file,
      revision: result.doc._meta.revision,
    };
  }
}
