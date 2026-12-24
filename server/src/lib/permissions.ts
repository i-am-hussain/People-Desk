import type { Role } from '@ems/shared';
import { Employee } from '../models/Employee.js';
import type { AuthUser } from '../types.js';

type IdLike = { toString(): string } | string | null | undefined;

export const idOf = (value: IdLike): string => (value == null ? '' : value.toString());

/** Works for populated documents and raw ObjectIds alike. */
export const refId = (value: unknown): string => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (record._id != null) return String(record._id);
  }
  return String(value);
};

export const isAdmin = (user: AuthUser) => user.role === 'admin';
export const isHr = (user: AuthUser) => user.role === 'hr';
export const isManager = (user: AuthUser) => user.role === 'manager';
export const isEmployee = (user: AuthUser) => user.role === 'employee';
export const isAdminOrHr = (user: AuthUser) => user.role === 'admin' || user.role === 'hr';

export const isSelf = (user: AuthUser, employeeId: IdLike): boolean =>
  !!user.employeeId && !!employeeId && user.employeeId === employeeId.toString();

/** True when the user is a manager whose employee record is the given employee's direct manager. */
export const isDirectManager = (user: AuthUser, employee: { manager?: unknown }): boolean =>
  isManager(user) && !!user.employeeId && refId(employee.manager) === user.employeeId;

/** Full employee access: admin, HR, the employee themselves, or their direct manager. */
export const canViewEmployee = (
  user: AuthUser,
  employee: { _id?: unknown; id?: unknown; manager?: unknown },
): boolean => {
  if (isAdminOrHr(user)) return true;
  const employeeId = refId(employee._id ?? employee.id);
  if (isSelf(user, employeeId)) return true;
  return isDirectManager(user, employee);
};

/** Ids of the active employees who report directly to this manager. */
export async function getTeamEmployeeIds(managerEmployeeId: string | null): Promise<string[]> {
  if (!managerEmployeeId) return [];
  const team = await Employee.find({ manager: managerEmployeeId, archivedAt: null }).select('_id').lean();
  return team.map((member) => String(member._id));
}

export const ALL_ROLES: Role[] = ['admin', 'hr', 'manager', 'employee'];
