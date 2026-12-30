import { Router } from 'express';
import { systemRoutes } from './routes/system.routes.ts';
import { authRoutes } from './routes/auth.routes.ts';
import { driveRoutes } from './routes/drive.routes.ts';
import { dbRoutes } from './routes/db.routes.ts';
import { uploadRoutes } from './routes/upload.routes.ts';
import { mediaRoutes } from './routes/media.routes.ts';
import { customerRoutes } from './routes/customer.routes.ts';
import { adminRoutes } from './routes/admin.routes.ts';
import { superAdminRoutes } from './routes/super-admin.routes.ts';
import { webhookRoutes } from './routes/webhook.routes.ts';

export const apiRouter = Router();

apiRouter.use('/system', systemRoutes);
apiRouter.use('/auth', authRoutes);
apiRouter.use('/drive', driveRoutes);
apiRouter.use('/db', dbRoutes);
apiRouter.use('/upload', uploadRoutes);
apiRouter.use('/media', mediaRoutes);
apiRouter.use('/customer', customerRoutes);
apiRouter.use('/admin', adminRoutes);
apiRouter.use('/super-admin', superAdminRoutes);
apiRouter.use('/webhooks', webhookRoutes);
