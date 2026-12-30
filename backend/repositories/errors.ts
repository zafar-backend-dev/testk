export class PlatformError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 500,
    code = 'PLATFORM_ERROR',
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class UnauthorizedError extends PlatformError {
  constructor(message = 'Authentication required', details?: Record<string, unknown>) {
    super(message, 401, 'UNAUTHORIZED', details);
  }
}

export class ForbiddenError extends PlatformError {
  constructor(message = 'Access denied', details?: Record<string, unknown>) {
    super(message, 403, 'FORBIDDEN', details);
  }
}

export class NotFoundError extends PlatformError {
  constructor(message = 'Resource not found', details?: Record<string, unknown>) {
    super(message, 404, 'NOT_FOUND', details);
  }
}

export class ConflictError extends PlatformError {
  constructor(
    message = 'Concurrent modification conflict detected in Google Drive db.json',
    details?: Record<string, unknown>,
  ) {
    super(message, 409, 'DRIVE_CONFLICT', details);
  }
}

export class ValidationError extends PlatformError {
  constructor(message = 'Validation failed', details?: Record<string, unknown>) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class DataCorruptionError extends PlatformError {
  constructor(
    message = 'Database JSON integrity check failed. Restore from a verified backup.',
    details?: Record<string, unknown>,
  ) {
    super(message, 422, 'DATA_CORRUPTION', details);
  }
}

export class DriveApiError extends PlatformError {
  constructor(
    message: string,
    statusCode = 502,
    details?: Record<string, unknown>,
  ) {
    super(message, statusCode, 'GOOGLE_DRIVE_API_ERROR', details);
  }
}

export class TooManyRequestsError extends PlatformError {
  constructor(message = 'Too many requests', details?: Record<string, unknown>) {
    super(message, 429, 'RATE_LIMITED', details);
  }
}
