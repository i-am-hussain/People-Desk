import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { ApiError } from '../lib/errors.js';

interface ErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

function sendError(res: Response, status: number, error: ErrorBody): void {
  res.status(status).json({ success: false, error });
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new ApiError(404, 'ROUTE_NOT_FOUND', `Route ${req.method} ${req.originalUrl} was not found.`));
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (err instanceof ApiError) {
    sendError(res, err.status, { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) });
    return;
  }

  if (err instanceof ZodError) {
    sendError(res, 422, {
      code: 'VALIDATION_ERROR',
      message: 'Please fix the highlighted fields.',
      details: err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      sendError(res, 413, { code: 'FILE_TOO_LARGE', message: `Files must be ${env.MAX_UPLOAD_MB} MB or smaller.` });
      return;
    }
    sendError(res, 400, { code: 'UPLOAD_ERROR', message: err.message });
    return;
  }

  if (err?.type === 'entity.parse.failed') {
    sendError(res, 400, { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' });
    return;
  }

  switch (err?.name) {
    case 'CastError':
      sendError(res, 400, { code: 'INVALID_ID', message: 'The provided identifier is not valid.' });
      return;
    case 'ValidationError': {
      const details = Object.values(err.errors ?? {}).map((item: any) => ({
        path: item.path ?? '',
        message: item.message ?? 'Invalid value',
      }));
      sendError(res, 422, { code: 'VALIDATION_ERROR', message: 'Please fix the highlighted fields.', details });
      return;
    }
    case 'MongoServerError':
    case 'MongoBulkWriteError':
      break;
    default:
      break;
  }

  if (err?.code === 11000) {
    const fields = Object.keys(err.keyPattern ?? err.keyValue ?? {});
    const field = fields[0] ?? 'value';
    sendError(res, 409, {
      code: 'DUPLICATE_VALUE',
      message: `A record with this ${field} already exists.`,
      details: { fields },
    });
    return;
  }

  if (err?.name === 'BSONError' || err?.name === 'BSONTypeError') {
    sendError(res, 400, { code: 'INVALID_ID', message: 'The provided identifier is not valid.' });
    return;
  }

  console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  sendError(res, 500, { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server. Try again.' });
}
