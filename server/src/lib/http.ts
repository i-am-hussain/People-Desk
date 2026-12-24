import type { Request, Response } from 'express';

export function sendData<T>(
  res: Response,
  data: T,
  meta?: Record<string, unknown> | null,
  status = 200,
): Response {
  return res.status(status).json({
    success: true,
    data,
    ...(meta ? { meta } : {}),
  });
}

export function paginationMeta(page: number, limit: number, total: number) {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

/** Read the parsed body produced by the validate() middleware. */
export function bodyOf<T>(req: Request): T {
  return req.valid?.body as T;
}

/** Read the parsed query produced by the validate() middleware. */
export function queryOf<T>(req: Request): T {
  return req.valid?.query as T;
}

/** Read a route param as a plain string. */
export function paramOf(req: Request, name: string): string {
  const value = (req.params as Record<string, string | string[] | undefined>)[name];
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}
