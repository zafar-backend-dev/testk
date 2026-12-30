import type { NextFunction, Response } from 'express';
import { DatabaseRepository } from '../repositories/database.repository.ts';
import type { AuthenticatedRequest } from './auth.middleware.ts';

export async function checkIdempotency(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const rawKey = req.headers['idempotency-key'];
  if (typeof rawKey !== 'string' || rawKey.trim().length === 0) {
    next();
    return;
  }

  const key = rawKey.trim().slice(0, 128);
  if (!req.driveService) {
    next();
    return;
  }

  try {
    const repo = new DatabaseRepository(req.driveService);
    const existing = await repo.findIdempotencyEntry(key);
    if (existing && existing.method === req.method && existing.path === req.path) {
      res.setHeader('X-Idempotent-Replay', 'true');
      res.status(existing.statusCode).json(existing.responseBody);
      return;
    }
  } catch {
    // If db.json isn't initialized yet, proceed normally
  }

  next();
}
