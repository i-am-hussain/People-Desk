export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, code = 'BAD_REQUEST', details?: unknown) =>
  new ApiError(400, code, message, details);

export const unauthorized = (message = 'Sign in to continue.', code = 'UNAUTHENTICATED') =>
  new ApiError(401, code, message);

export const forbidden = (message = 'You do not have permission to do that.', code = 'FORBIDDEN') =>
  new ApiError(403, code, message);

export const notFound = (what = 'Record') => new ApiError(404, 'NOT_FOUND', `${what} was not found.`);

export const conflict = (message: string, code = 'CONFLICT', details?: unknown) =>
  new ApiError(409, code, message, details);

export const unprocessable = (message = 'Please fix the highlighted fields.', details?: unknown) =>
  new ApiError(422, 'VALIDATION_ERROR', message, details);
