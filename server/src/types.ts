import type { Role } from '@ems/shared';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Employee record linked to this user account (if any). */
  employeeId: string | null;
}

export interface ValidationBag {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      valid?: ValidationBag;
    }
  }
}

export {};
