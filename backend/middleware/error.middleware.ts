import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { PlatformError } from '../repositories/errors.ts';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof PlatformError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request payload',
        details: { issues: err.issues.slice(0, 10) },
      },
    });
    return;
  }

  if (err instanceof Error && err.message.includes('File too large')) {
    res.status(413).json({
      error: {
        code: 'FILE_TOO_LARGE',
        message: 'Uploaded file exceeds the 25MB limit.',
      },
    });
    return;
  }

  const message =
    err instanceof Error ? err.message : 'An unexpected internal error occurred.';
  console.error('[API ERROR]', err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message,
    },
  });
}
