import { Router } from 'express';
import { requireGoogleDriveAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.ts';
import { requireAdminPermission } from '../../middleware/rbac.middleware.ts';
import { DatabaseRepository } from '../../repositories/database.repository.ts';
import { SourceSyncService } from '../../services/source-sync.service.ts';
import { AuditService } from '../../services/audit.service.ts';
import { ValidationError } from '../../repositories/errors.ts';

export const driveRoutes = Router();

driveRoutes.get('/status', requireGoogleDriveAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const structure = await req.driveService!.inspectPlatformStructure();
    res.json({
      structure,
      account: req.googleUser,
    });
  } catch (err) {
    next(err);
  }
});

driveRoutes.post('/init', requireGoogleDriveAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const drive = req.driveService!;
    const user = req.googleUser!;
    const repo = new DatabaseRepository(drive);

    const result = await repo.initializeDatabase(user.email, user.displayName);
    const structure = await drive.inspectPlatformStructure();

    res.status(result.alreadyExisted ? 200 : 201).json({
      alreadyExisted: result.alreadyExisted,
      rootFolderId: result.rootFolderId,
      createdFolders: result.createdFolders,
      dbFile: result.dbFile,
      schemaFile: result.schemaFile,
      revision: result.doc._meta.revision,
      structure,
    });
  } catch (err) {
    next(err);
  }
});

driveRoutes.get(
  '/folders/:folderId/files',
  requireGoogleDriveAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const folderId = String(req.params.folderId ?? '').trim();
      if (!folderId || !/^[a-zA-Z0-9_-]{5,120}$/.test(folderId)) {
        throw new ValidationError('Invalid Google Drive folderId.');
      }
      const files = await req.driveService!.listFolderContents(folderId);
      res.json({ files });
    } catch (err) {
      next(err);
    }
  },
);

driveRoutes.post(
  '/sync-source',
  requireGoogleDriveAuth,
  requireAdminPermission('drive.manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const syncService = new SourceSyncService(req.driveService!);
      const report = await syncService.syncProjectSource();

      const repo = new DatabaseRepository(req.driveService!);
      const audit = new AuditService(repo);
      await audit.log({
        actorType: 'admin',
        actorId: req.adminContext?.adminId ?? req.googleUser!.email,
        actorEmail: req.googleUser!.email,
        action: 'drive.source_synced',
        resourceType: 'drive',
        ipAddress: req.ip,
        details: {
          syncedCount: report.syncedFiles.length,
          failedCount: report.failedFiles.length,
          skippedCount: report.skippedFiles.length,
        },
      });

      res.json(report);
    } catch (err) {
      next(err);
    }
  },
);
