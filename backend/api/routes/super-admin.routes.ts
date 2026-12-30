import { Router } from 'express';
import { z } from 'zod';
import {
  requireFirebaseAdmin,
  type FirebaseAuthRequest,
} from '../../services/firebase-token.service.ts';
import {
  getSuperAdminDeliveryStatus,
  issueOneTimeKey,
  revokeSuperAdminToken,
  validateSuperAdminToken,
  verifyOneTimeKey,
} from '../../services/super-admin-auth.service.ts';
import {
  extractBearerToken,
  syncRuntimeConfigWithFirestore,
} from '../../services/runtime-config-store.service.ts';

export const superAdminRoutes = Router();

const verifySchema = z.object({
  key: z.string().min(8).max(64),
});

superAdminRoutes.get('/auth/status', requireFirebaseAdmin, async (req: FirebaseAuthRequest, res) => {
  await syncRuntimeConfigWithFirestore(extractBearerToken(req.headers.authorization));
  const rawToken = req.headers['x-super-admin-key'];
  const token = typeof rawToken === 'string' ? rawToken : null;
  const session = validateSuperAdminToken(token, req.firebaseUser!.uid);
  res.json({
    authenticated: Boolean(session),
    expiresAt: session ? new Date(session.expiresAt).toISOString() : null,
    delivery: getSuperAdminDeliveryStatus(),
  });
});

superAdminRoutes.post(
  '/auth/request-key',
  requireFirebaseAdmin,
  async (req: FirebaseAuthRequest, res, next) => {
    try {
      await syncRuntimeConfigWithFirestore(extractBearerToken(req.headers.authorization));
      const user = req.firebaseUser!;
      const result = await issueOneTimeKey(user.uid, user.email!);
      res.json({
        ok: true,
        ...result,
      });
    } catch (err) {
      next(err);
    }
  },
);

superAdminRoutes.post(
  '/auth/verify-key',
  requireFirebaseAdmin,
  (req: FirebaseAuthRequest, res, next) => {
    try {
      const parsed = verifySchema.parse(req.body);
      const user = req.firebaseUser!;
      const session = verifyOneTimeKey(user.uid, user.email!, parsed.key);
      res.json({
        ok: true,
        ...session,
      });
    } catch (err) {
      next(err);
    }
  },
);

superAdminRoutes.post('/auth/logout', requireFirebaseAdmin, (req, res) => {
  const rawToken = req.headers['x-super-admin-key'];
  if (typeof rawToken === 'string') {
    revokeSuperAdminToken(rawToken);
  }
  res.json({ ok: true });
});
