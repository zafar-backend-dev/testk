import type { NextFunction, Response } from 'express';
import { DatabaseRepository } from '../repositories/database.repository.ts';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../repositories/errors.ts';
import { envService } from '../services/env.service.ts';
import type { AuthenticatedRequest } from './auth.middleware.ts';

export function requireAdminPermission(permissionCode?: string) {
  return async (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.driveService || !req.googleUser) {
        throw new UnauthorizedError('Google authentication required for admin access.');
      }

      const repo = new DatabaseRepository(req.driveService);
      let doc;
      try {
        const snap = await repo.readSnapshot();
        doc = snap.doc;
      } catch (err) {
        if (err instanceof NotFoundError) {
          throw new ForbiddenError(
            'Database db.json is not initialized yet. Run Drive initialization first.',
          );
        }
        throw err;
      }

      const email = req.googleUser.email.toLowerCase();
      const envAllowlist = envService.getAdminAllowedEmails();
      const adminRecord = doc.admins.find(
        (a) => a.email.toLowerCase() === email && a.status === 'active',
      );

      if (!adminRecord && !envAllowlist.includes(email)) {
        throw new ForbiddenError(
          `Account ${email} does not have active admin permissions in db.json.`,
        );
      }

      let roleCode = 'super_admin';
      let permissions: string[] = [];
      if (adminRecord) {
        const role = doc.roles.find(
          (r) => r.id === adminRecord.roleId && r.status === 'active',
        );
        roleCode = role?.code ?? 'super_admin';
        permissions = role?.permissionCodes ?? [];
      } else {
        // Account listed in ADMIN_ALLOWED_EMAILS env override
        const superRole = doc.roles.find((r) => r.code === 'super_admin');
        permissions = superRole?.permissionCodes ?? [];
      }

      if (
        permissionCode &&
        roleCode !== 'super_admin' &&
        !permissions.includes(permissionCode)
      ) {
        throw new ForbiddenError(
          `Missing required permission: ${permissionCode}`,
        );
      }

      req.adminContext = {
        adminId: adminRecord?.id ?? 'env_admin',
        email,
        roleCode,
        isOwner: adminRecord?.isOwner ?? envAllowlist.includes(email),
        permissions,
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}
