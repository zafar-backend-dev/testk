import { Router } from 'express';
import { requireGoogleDriveAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware.ts';
import { DatabaseRepository } from '../../repositories/database.repository.ts';
import { envService } from '../../services/env.service.ts';
import { customerBotModule } from '../../../telegram-bots/customer-bot/index.ts';
import { adminBotModule } from '../../../telegram-bots/admin-bot/index.ts';

export const systemRoutes = Router();

systemRoutes.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'ad-platform-backend',
    storageEngine: 'google_drive_json',
    timestamp: new Date().toISOString(),
  });
});

systemRoutes.get('/config', requireGoogleDriveAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    if (req.driveService) {
      try {
        const repo = new DatabaseRepository(req.driveService);
        const { doc } = await repo.readDatabase();
        envService.applyRuntimeSettings(doc.system_settings);
      } catch {
        // db.json may not be initialized yet
      }
    }

    const [customerBot, adminBot] = await Promise.all([
      customerBotModule.getStatus(),
      adminBotModule.getStatus(),
    ]);

    res.json({
      env: envService.getSafeStatus(),
      accountEmail: req.googleUser?.email ?? null,
      bots: {
        customer: customerBot,
        admin: adminBot,
      },
    });
  } catch (err) {
    next(err);
  }
});
