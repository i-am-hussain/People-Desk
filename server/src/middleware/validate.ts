import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { z } from 'zod';
import { ApiError } from '../lib/errors.js';

type Source = 'body' | 'query' | 'params';

/**
 * Parse and replace one request source with the schema output.
 * Parsed values are stored on req.valid so handlers read typed data with bodyOf()/queryOf().
 */
export function validate<S extends z.ZodType>(schema: S, source: Source = 'body'): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      next(new ApiError(422, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', details));
      return;
    }
    req.valid = { ...req.valid, [source]: result.data };
    next();
  };
}

/** Validate the multipart/form-data body of a document upload (fields arrive as strings). */
export const normalizeDocumentBody: RequestHandler = (req, _res, next) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const normalizeRoles = (value: unknown): unknown => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return value;
      }
    }
    return [trimmed];
  };

  req.body = {
    ...body,
    allowedRoles: normalizeRoles(body.allowedRoles),
    employee: body.employee === '' ? null : body.employee,
    description: body.description === '' ? undefined : body.description,
    issueDate: body.issueDate === '' ? undefined : body.issueDate,
    expiryDate: body.expiryDate === '' ? undefined : body.expiryDate,
  };
  next();
};
