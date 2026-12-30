import { Router } from 'express';
import { z } from 'zod';
import { requireGoogleDriveAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.ts';
import { requireAdminPermission } from '../../middleware/rbac.middleware.ts';
import { checkIdempotency } from '../../middleware/idempotency.middleware.ts';
import { DatabaseRepository } from '../../repositories/database.repository.ts';
import { BackupService } from '../../services/backup.service.ts';
import { AuditService } from '../../services/audit.service.ts';
import { ALL_COLLECTIONS, type CollectionName } from '../../types/database.types.ts';
import { collectionNameSchema } from '../../types/schema.ts';
import { ValidationError } from '../../repositories/errors.ts';

export const dbRoutes = Router();

const recordBodySchema = z.record(z.string(), z.unknown());

function parseCollectionName(raw: string): CollectionName {
  const parsed = collectionNameSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError(`Unknown collection '${raw}'.`, {
      allowedCollections: [...ALL_COLLECTIONS],
    });
  }
  return parsed.data as CollectionName;
}

dbRoutes.get(
  '/summary',
  requireGoogleDriveAuth,
  requireAdminPermission('database.read'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const repo = new DatabaseRepository(req.driveService!);
      const { doc, file, sha256 } = await repo.readDatabase();

      const counts: Record<string, number> = {};
      for (const name of ALL_COLLECTIONS) {
        counts[name] = doc[name].length;
      }

      res.json({
        meta: {
          ...doc._meta,
          sha256,
          fileSizeBytes: Number(file.size ?? 0),
          modifiedTime: file.modifiedTime,
          webViewLink: file.webViewLink,
        },
        counts,
        totalRecords: Object.values(counts).reduce((sum, n) => sum + n, 0),
      });
    } catch (err) {
      next(err);
    }
  },
);

dbRoutes.get(
  '/backups',
  requireGoogleDriveAuth,
  requireAdminPermission('backups.manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const backupService = new BackupService(req.driveService!);
      const backups = await backupService.listBackups();
      res.json({ backups });
    } catch (err) {
      next(err);
    }
  },
);

dbRoutes.post(
  '/backups',
  requireGoogleDriveAuth,
  requireAdminPermission('backups.manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const tier = req.body?.tier === 'weekly' ? 'weekly' : 'daily';
      const backupService = new BackupService(req.driveService!);
      const result = await backupService.createBackup(tier, req.googleUser!.email);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);

dbRoutes.post(
  '/backups/:fileId/restore',
  requireGoogleDriveAuth,
  requireAdminPermission('backups.manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const fileId = String(req.params.fileId ?? '').trim();
      if (!fileId || !/^[a-zA-Z0-9_-]{5,120}$/.test(fileId)) {
        throw new ValidationError('Invalid backup fileId.');
      }
      const backupService = new BackupService(req.driveService!);
      const result = await backupService.restoreBackup(fileId, req.googleUser!.email);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

dbRoutes.get(
  '/collections/:name',
  requireGoogleDriveAuth,
  requireAdminPermission('database.read'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const collection = parseCollectionName(String(req.params.name ?? ''));
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const repo = new DatabaseRepository(req.driveService!);
      const result = await repo.listCollection(collection, { status, search });
      res.json({ collection, ...result });
    } catch (err) {
      next(err);
    }
  },
);

dbRoutes.post(
  '/collections/:name',
  requireGoogleDriveAuth,
  requireAdminPermission('database.write'),
  checkIdempotency,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const collection = parseCollectionName(String(req.params.name ?? ''));
      const parsedBody = recordBodySchema.parse(req.body);
      const idempotencyKey =
        typeof req.headers['idempotency-key'] === 'string'
          ? req.headers['idempotency-key'].trim().slice(0, 128)
          : undefined;
      const expectedRevision =
        typeof req.headers['if-match-revision'] === 'string'
          ? Number(req.headers['if-match-revision'])
          : undefined;

      const repo = new DatabaseRepository(req.driveService!);
      const responsePayload: Record<string, unknown> = {};
      const result = await repo.insertRecord(collection, parsedBody, {
        expectedRevision:
          expectedRevision !== undefined && Number.isInteger(expectedRevision)
            ? expectedRevision
            : undefined,
        idempotencyEntry: idempotencyKey
          ? {
              key: idempotencyKey,
              method: req.method,
              path: req.path,
              statusCode: 201,
              responseBody: responsePayload,
            }
          : undefined,
      });

      const body = {
        collection,
        record: result.record,
        revision: result.revision,
      };
      Object.assign(responsePayload, body);

      const audit = new AuditService(repo);
      await audit.log({
        actorType: 'admin',
        actorId: req.adminContext?.adminId ?? req.googleUser!.email,
        actorEmail: req.googleUser!.email,
        action: `collection.${collection}.created`,
        resourceType: collection,
        resourceId: result.record.id,
        ipAddress: req.ip,
      });

      res.status(201).json(body);
    } catch (err) {
      next(err);
    }
  },
);

dbRoutes.patch(
  '/collections/:name/:id',
  requireGoogleDriveAuth,
  requireAdminPermission('database.write'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const collection = parseCollectionName(String(req.params.name ?? ''));
      const id = String(req.params.id ?? '').trim();
      const patch = recordBodySchema.parse(req.body);
      const repo = new DatabaseRepository(req.driveService!);
      const result = await repo.updateRecord(collection, id, patch);

      const audit = new AuditService(repo);
      await audit.log({
        actorType: 'admin',
        actorId: req.adminContext?.adminId ?? req.googleUser!.email,
        actorEmail: req.googleUser!.email,
        action: `collection.${collection}.updated`,
        resourceType: collection,
        resourceId: id,
        ipAddress: req.ip,
      });

      res.json({ collection, ...result });
    } catch (err) {
      next(err);
    }
  },
);

dbRoutes.delete(
  '/collections/:name/:id',
  requireGoogleDriveAuth,
  requireAdminPermission('database.write'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const collection = parseCollectionName(String(req.params.name ?? ''));
      const id = String(req.params.id ?? '').trim();
      const repo = new DatabaseRepository(req.driveService!);
      const result = await repo.deleteRecord(collection, id);

      const audit = new AuditService(repo);
      await audit.log({
        actorType: 'admin',
        actorId: req.adminContext?.adminId ?? req.googleUser!.email,
        actorEmail: req.googleUser!.email,
        action: `collection.${collection}.deleted`,
        resourceType: collection,
        resourceId: id,
        ipAddress: req.ip,
      });

      res.json({ collection, ...result });
    } catch (err) {
      next(err);
    }
  },
);
