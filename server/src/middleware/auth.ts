import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import type { Role } from '@ems/shared';
import { env } from '../config/env.js';
import { durationToMs } from '../lib/dates.js';
import { ApiError } from '../lib/errors.js';
import { User } from '../models/User.js';

export const AUTH_COOKIE = 'ems_token';

interface TokenUser {
  _id: unknown;
  tokenVersion?: number;
}

export function signAuthToken(user: TokenUser): string {
  return jwt.sign({ sub: String(user._id), tv: user.tokenVersion ?? 0 }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    maxAge: durationToMs(env.JWT_EXPIRES_IN),
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    path: '/',
  });
}

/** Verify the session cookie and attach the current user to the request. */
export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = (req.cookies as Record<string, string> | undefined)?.[AUTH_COOKIE];
  if (!token) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in to continue.');
  }

  let payload: JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new ApiError(401, 'SESSION_EXPIRED', 'Your session has expired. Sign in again.');
    }
    throw new ApiError(401, 'INVALID_SESSION', 'Your session is not valid. Sign in again.');
  }

  if (!payload.sub) {
    throw new ApiError(401, 'INVALID_SESSION', 'Your session is not valid. Sign in again.');
  }

  const user = await User.findById(payload.sub).select('+tokenVersion').lean();
  if (!user) {
    throw new ApiError(401, 'INVALID_SESSION', 'Your session is no longer valid. Sign in again.');
  }
  if (!user.isActive) {
    throw new ApiError(401, 'ACCOUNT_DISABLED', 'Your account is disabled. Contact an administrator.');
  }
  if ((user.tokenVersion ?? 0) !== (payload.tv ?? 0)) {
    throw new ApiError(401, 'SESSION_REVOKED', 'Your session is no longer valid. Sign in again.');
  }

  req.user = {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role as Role,
    employeeId: user.employee ? String(user.employee) : null,
  };
  next();
}

/** Allow only the listed roles. Must run after authenticate. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new ApiError(401, 'UNAUTHENTICATED', 'Sign in to continue.'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ApiError(403, 'FORBIDDEN', 'You do not have permission to do that.'));
      return;
    }
    next();
  };
}
