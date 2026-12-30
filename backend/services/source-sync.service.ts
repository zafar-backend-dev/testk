import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleDriveService } from './google-drive.service.ts';

interface SyncTarget {
  localPath: string;
  driveFolder: string;
  driveName: string;
}

export interface SyncReport {
  syncedFiles: Array<{ localPath: string; driveFolder: string; fileId: string; status: 'created' | 'updated' }>;
  skippedFiles: string[];
  failedFiles: Array<{ localPath: string; error: string }>;
  syncedAt: string;
}

const EXCLUDED_NAMES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  '.env.development',
  'firebase-applet-config.json',
  'node_modules',
  '.git',
  'dist',
  'bun.lock',
  'package-lock.json',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.json',
  '.md',
  '.css',
  '.html',
]);

function mapLocalToDriveFolder(relPath: string): string {
  const normalized = relPath.replace(/\\/g, '/');
  if (normalized.startsWith('src/frontend/customer/')) return 'frontend/customer';
  if (normalized.startsWith('src/frontend/admin/')) return 'frontend/admin';
  if (normalized.startsWith('src/shared/')) return 'frontend';
  if (normalized.startsWith('backend/api/')) return 'backend/api';
  if (normalized.startsWith('backend/services/')) return 'backend/services';
  if (normalized.startsWith('backend/middleware/')) return 'backend/middleware';
  if (normalized.startsWith('backend/repositories/')) return 'backend/repositories';
  if (normalized.startsWith('backend/types/')) return 'backend';
  if (normalized.startsWith('telegram-bots/customer-bot/')) return 'telegram-bots/customer-bot';
  if (normalized.startsWith('telegram-bots/admin-bot/')) return 'telegram-bots/admin-bot';
  if (normalized.startsWith('telegram-bots/shared/')) return 'telegram-bots';
  if (normalized.startsWith('documentation/')) return 'documentation';
  if (normalized === 'database/schema.json') return 'database';
  return 'backend';
}

function guessMimeType(fileName: string): string {
  if (fileName.endsWith('.json')) return 'application/json';
  if (fileName.endsWith('.md')) return 'text/markdown';
  if (fileName.endsWith('.html')) return 'text/html';
  if (fileName.endsWith('.css')) return 'text/css';
  return 'text/plain';
}

async function collectFilesSafe(rootDir: string, relDir: string, results: string[]): Promise<void> {
  const targetDir = path.resolve(rootDir, relDir);
  if (!targetDir.startsWith(rootDir + path.sep) && targetDir !== rootDir) {
    return;
  }

  let entries;
  try {
    entries = await fs.readdir(targetDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (EXCLUDED_NAMES.has(entry.name) || entry.name.startsWith('.env')) {
      continue;
    }
    const nextRel = path.posix.join(relDir.replace(/\\/g, '/'), entry.name);
    if (entry.isDirectory()) {
      await collectFilesSafe(rootDir, nextRel, results);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ALLOWED_EXTENSIONS.has(ext)) {
        results.push(nextRel);
      }
    }
  }
}

export class SourceSyncService {
  private readonly drive: GoogleDriveService;

  constructor(drive: GoogleDriveService) {
    this.drive = drive;
  }

  async syncProjectSource(options?: { limit?: number }): Promise<SyncReport> {
    const projectRoot = path.resolve(process.cwd());
    const init = await this.drive.initializePlatformFolders();

    const relFiles: string[] = [];
    const scanDirs = ['backend', 'telegram-bots', 'documentation', 'src/frontend/customer', 'src/frontend/admin'];
    for (const dir of scanDirs) {
      await collectFilesSafe(projectRoot, dir, relFiles);
    }

    const rootSingleFiles = ['server.ts', 'database/schema.json', 'package.json', 'tsconfig.json'];
    for (const single of rootSingleFiles) {
      const abs = path.resolve(projectRoot, single);
      if (abs.startsWith(projectRoot + path.sep)) {
        try {
          await fs.access(abs);
          relFiles.push(single);
        } catch {
          // Skip missing files
        }
      }
    }

    const targets: SyncTarget[] = relFiles
      .filter((rel) => !rel.endsWith('db.json'))
      .slice(0, options?.limit ?? 80)
      .map((rel) => ({
        localPath: rel,
        driveFolder: mapLocalToDriveFolder(rel),
        driveName: rel.replace(/\//g, '__'),
      }));

    const skippedFiles: string[] = [];
    const syncedFiles: SyncReport['syncedFiles'] = [];
    const failedFiles: SyncReport['failedFiles'] = [];

    for (const target of targets) {
      const absPath = path.resolve(projectRoot, target.localPath);
      if (!absPath.startsWith(projectRoot + path.sep)) {
        skippedFiles.push(target.localPath);
        continue;
      }

      const folderId = init.folders[target.driveFolder] ?? init.rootFolderId;
      try {
        const content = await fs.readFile(absPath, 'utf8');
        const existing = await this.drive.findFileByName(target.driveName, folderId);
        const uploaded = await this.drive.uploadFileMultipart({
          name: target.driveName,
          mimeType: guessMimeType(target.driveName),
          parentId: folderId,
          content,
          existingFileId: existing?.id,
        });
        syncedFiles.push({
          localPath: target.localPath,
          driveFolder: target.driveFolder,
          fileId: uploaded.id,
          status: existing ? 'updated' : 'created',
        });
      } catch (err) {
        failedFiles.push({
          localPath: target.localPath,
          error: err instanceof Error ? err.message : 'Upload failed',
        });
      }
    }

    return {
      syncedFiles,
      skippedFiles,
      failedFiles,
      syncedAt: new Date().toISOString(),
    };
  }
}
