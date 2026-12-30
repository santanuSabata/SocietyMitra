import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: err.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  const pgErr = err as { code?: string; detail?: string; message?: string };
  if (pgErr?.code === '23505') {
    res.status(409).json({
      error: pgErr.detail || 'A record with this unique value already exists.',
    });
    return;
  }
  if (pgErr?.code === '23503') {
    res.status(400).json({
      error: 'Referenced record does not exist or cannot be deleted while in use.',
    });
    return;
  }
  if (
    pgErr?.code === 'ECONNREFUSED' ||
    pgErr?.code === 'ENOTFOUND' ||
    pgErr?.code === 'ETIMEDOUT' ||
    pgErr?.code === 'ECONNRESET' ||
    pgErr?.message?.toLowerCase().includes('connection terminated') ||
    pgErr?.message?.toLowerCase().includes('timeout exceeded when trying to connect')
  ) {
    res.status(503).json({
      error:
        'Database connection unavailable. Provision Cloud SQL or configure DATABASE_URL to enable live data.',
    });
    return;
  }

  console.error('[API Error]', err);
  res.status(500).json({
    error: pgErr?.message || 'Internal server error',
  });
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
