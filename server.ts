import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { apiRouter } from './backend/api/index.ts';
import { errorHandler } from './backend/middleware/error.middleware.ts';
import { bootstrapRuntimeConfigFromDisk } from './backend/services/runtime-config-store.service.ts';

bootstrapRuntimeConfigFromDisk();

const PORT = Number(process.env.PORT ?? 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

  // Basic security headers (avoid X-Frame-Options so AI Studio & Telegram Mini App iframes work)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Strict REST API routes
  app.use('/api', apiRouter);

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'API_ROUTE_NOT_FOUND',
        message: 'Requested API endpoint does not exist.',
      },
    });
  });

  // Global error middleware for API
  app.use(errorHandler);

  if (IS_PRODUCTION) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  } else {
    // No HMR WebSocket upgrade handler is mounted in Express middleware mode
    // (and AI Studio disables HMR behind the preview proxy), so avoid injecting
    // a failing port-24678 WebSocket client.
    if (process.env.DISABLE_HMR === undefined) {
      process.env.DISABLE_HMR = 'true';
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[AD PLATFORM] Server running on http://0.0.0.0:${PORT} (${IS_PRODUCTION ? 'production' : 'development'})`);
  });
}

bootstrap().catch((err) => {
  console.error('[AD PLATFORM] Fatal startup error:', err);
  process.exit(1);
});
