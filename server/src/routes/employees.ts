import { Router } from 'express';
import { Types } from 'mongoose';
import type { z } from 'zod';
import {
  createEmployeeSchema,
  employeeListQuerySchema,
  employeeSelfUpdateSchema,
  updateEmployeeSchema,
} from '@ems/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { bodyOf, paginationMeta, paramOf, queryOf, sendData } from '../lib/http.js';
import { conflict, forbidden, notFound, unprocessable } from '../lib/errors.js';
import { fromDateOnly } from '../lib/dates.js';
import { recordAudit } from '../lib/audit.js';
import { escapeRegex, searchFilter } from '../lib/query.js';
import {
  employeeBasic,
  employeeDetail,
  employeeOption,
} from '../lib/serialize.js';
import {
  canViewEmployee,
  getTeamEmployeeIds,
  isAdminOrHr,
  isDirectManager,
  isSelf,
} from '../lib/permissions.js';
import { Employee } from '../models/Employee.js';
import { Department } from '../models/Department.js';
import { JobTitle } from '../models/JobTitle.js';
import { User } from '../models/User.js';
import type { AuthUser } from '../types.js';

const router = Router();
router.use(authenticate);

type CreateInput = z.output<typeof createEmployeeSchema>;
type UpdateInput = z.output<typeof updateEmployeeSchema>;
type SelfInput = z.output<typeof employeeSelfUpdateSchema>;
type ListQuery = z.output<typeof employeeListQuerySchema>;

const EMPLOYEE_POPULATE = [
  { path: 'department', select: 'name' },
  { path: 'jobTitle', select: 'title' },
  {
    path: 'manager',
    select: 'firstName lastName employeeId jobTitle',
    populate: { path: 'jobTitle', select: 'title' },
  },
];

const SELF_UPDATE_FIELDS = new Set(['phone', 'address', 'emergencyContact']);

async function validateReferences(
  input: { department?: string; jobTitle?: string; manager?: string | null },
  selfId?: string,
): Promise<void> {
  if (input.department !== undefined) {
    const department = await Department.findById(input.department).lean();
    if (!department) {
      throw unprocessable('Select a valid department.', [
        { path: 'department', message: 'Department was not found.' },
      ]);
    }
  }
  if (input.jobTitle !== undefined) {
    const jobTitle = await JobTitle.findById(input.jobTitle).lean();
    if (!jobTitle) {
      throw unprocessable('Select a valid job title.', [
        { path: 'jobTitle', message: 'Job title was not found.' },
      ]);
    }
  }
  if (input.manager) {
    if (selfId && input.manager === selfId) {
      throw unprocessable('An employee cannot be their own manager.', [
        { path: 'manager', message: 'An employee cannot be their own manager.' },
      ]);
    }
    const manager = await Employee.findById(input.manager).select('manager archivedAt firstName lastName').lean();
    if (!manager) {
      throw unprocessable('Select a valid manager.', [{ path: 'manager', message: 'Manager was not found.' }]);
    }
    if (manager.archivedAt) {
      throw unprocessable('Select a valid manager.', [
        { path: 'manager', message: 'An archived employee cannot be a manager.' },
      ]);
    }
    if (selfId) {
      // Walk up the reporting chain to block circular relationships.
      let current = manager.manager ? String(manager.manager) : null;
      for (let depth = 0; current && depth < 100; depth += 1) {
        if (current === selfId) {
          throw unprocessable('A manager cannot report to one of their own reports.', [
            { path: 'manager', message: 'This would create a circular reporting line.' },
          ]);
        }
        const next = await Employee.findById(current).select('manager').lean();
        current = next?.manager ? String(next.manager) : null;
      }
    }
  }
}

async function assertUniqueFields(
  input: { employeeId?: string; email?: string },
  excludeId?: string,
): Promise<void> {
  const exclude = excludeId ? { _id: { $ne: excludeId } } : {};
  if (input.employeeId !== undefined) {
    const employeeId = input.employeeId.trim().toUpperCase();
    const existing = await Employee.findOne({ employeeId, ...exclude }).select('_id').lean();
    if (existing) {
      throw conflict(`Employee ID ${employeeId} is already in use.`, 'DUPLICATE_EMPLOYEE_ID', {
        fields: ['employeeId'],
      });
    }
  }
  if (input.email !== undefined) {
    const email = input.email.trim().toLowerCase();
    const existing = await Employee.findOne({ email, ...exclude }).select('_id').lean();
    if (existing) {
      throw conflict('An employee with this email already exists.', 'DUPLICATE_EMAIL', {
        fields: ['email'],
      });
    }
  }
}

async function findEmployeeOr404(id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound('Employee');
  const employee = await Employee.findById(id).populate(EMPLOYEE_POPULATE).lean();
  if (!employee) throw notFound('Employee');
  return employee;
}

/* ------------------------------------------------------------------ */
/* List and options                                                    */
/* ------------------------------------------------------------------ */

router.get('/', validate(employeeListQuerySchema, 'query'), async (req, res) => {
  const user = req.user as AuthUser;
  const query = queryOf<ListQuery>(req);
  const conditions: Record<string, unknown>[] = [];

  if (user.role === 'employee') {
    // Employees get a basic directory of current employees only.
    conditions.push({ archivedAt: null });
    if (query.archived === 'true') {
      sendData(res, [], paginationMeta(query.page, query.limit, 0));
      return;
    }
  } else if (user.role === 'manager') {
    // Managers see their direct reports.
    conditions.push({ manager: user.employeeId ?? new Types.ObjectId('000000000000000000000000') });
    if (query.archived === 'false') conditions.push({ archivedAt: null });
    else if (query.archived === 'true') conditions.push({ archivedAt: { $ne: null } });
  } else {
    if (query.archived === 'false') conditions.push({ archivedAt: null });
    else if (query.archived === 'true') conditions.push({ archivedAt: { $ne: null } });
    if (query.manager) conditions.push({ manager: query.manager });
  }

  if (query.search) {
    const escaped = new RegExp(escapeRegex(query.search), 'i');
    conditions.push({
      $or: [
        { firstName: escaped },
        { lastName: escaped },
        { employeeId: escaped },
        { email: escaped },
        { $expr: { $regexMatch: { input: { $concat: ['$firstName', ' ', '$lastName'] }, regex: escaped.source, options: 'i' } } },
      ],
    });
  }
  if (query.department) conditions.push({ department: query.department });
  if (query.jobTitle) conditions.push({ jobTitle: query.jobTitle });
  if (query.status) conditions.push({ employmentStatus: query.status });

  const filter = conditions.length ? { $and: conditions } : {};
  const dir = query.order === 'asc' ? 1 : -1;
  const sortMap: Record<ListQuery['sort'], Record<string, 1 | -1>> = {
    name: { lastName: dir, firstName: dir },
    employeeId: { employeeId: dir },
    email: { email: dir },
    hireDate: { hireDate: dir },
    employmentStatus: { employmentStatus: dir },
    createdAt: { createdAt: dir },
  };

  const [employees, total] = await Promise.all([
    Employee.find(filter)
      .populate(EMPLOYEE_POPULATE)
      .sort(sortMap[query.sort])
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Employee.countDocuments(filter),
  ]);

  sendData(res, employees.map(employeeBasic), paginationMeta(query.page, query.limit, total));
});

/** Minimal employee list for select inputs. */
router.get('/options', async (req, res) => {
  const user = req.user as AuthUser;
  let filter: Record<string, unknown> = { archivedAt: null };

  if (user.role === 'employee') {
    sendData(res, []);
    return;
  }
  if (user.role === 'manager') {
    if (!user.employeeId) {
      sendData(res, []);
      return;
    }
    filter = { ...filter, manager: user.employeeId };
  }

  const employees = await Employee.find(filter)
    .populate('department', 'name')
    .populate('jobTitle', 'title')
    .sort({ firstName: 1, lastName: 1 })
    .select('employeeId firstName lastName email employmentStatus department jobTitle')
    .lean();

  sendData(res, employees.map(employeeOption));
});

/* ------------------------------------------------------------------ */
/* Read, create, update                                                */
/* ------------------------------------------------------------------ */

router.get('/:id', async (req, res) => {
  const user = req.user as AuthUser;
  const employee = await findEmployeeOr404(paramOf(req, 'id'));

  if (employee.archivedAt && !isAdminOrHr(user)) throw forbidden('This employee record is archived.');
  if (!canViewEmployee(user, employee)) throw forbidden('You do not have access to this employee record.');

  const includeSensitive = isAdminOrHr(user) || isSelf(user, employee._id as Types.ObjectId) || isDirectManager(user, employee);
  sendData(res, employeeDetail(employee, includeSensitive));
});

router.post('/', requireRole('admin', 'hr'), validate(createEmployeeSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const input = bodyOf<CreateInput>(req);

  await assertUniqueFields(input);
  await validateReferences(input);

  const created = await Employee.create({
    employeeId: input.employeeId.trim().toUpperCase(),
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    address: input.address?.trim() ?? '',
    department: input.department,
    jobTitle: input.jobTitle,
    manager: input.manager ?? null,
    employmentStatus: input.employmentStatus,
    hireDate: fromDateOnly(input.hireDate),
    dateOfBirth: input.dateOfBirth ? fromDateOnly(input.dateOfBirth) : null,
    emergencyContact: input.emergencyContact
      ? {
          name: input.emergencyContact.name,
          relationship: input.emergencyContact.relationship ?? '',
          phone: input.emergencyContact.phone,
        }
      : undefined,
    createdBy: user.id,
    updatedBy: user.id,
  });

  await recordAudit({
    actor: user,
    action: 'employee.create',
    entityType: 'employee',
    entityId: String(created._id),
    summary: `${user.name} added ${input.firstName} ${input.lastName} (${input.employeeId.trim().toUpperCase()})`,
    metadata: { employeeId: String(created._id) },
  });

  const employee = await findEmployeeOr404(String(created._id));
  sendData(res, employeeDetail(employee, true), null, 201);
});

router.patch('/:id', validate(updateEmployeeSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, 'id');
  const rawBody = bodyOf<Record<string, unknown>>(req);
  const existing = await Employee.findById(id).lean();
  if (!existing) throw notFound('Employee');

  // Employees updating their own record may only change contact details.
  if (!isAdminOrHr(user)) {
    if (!isSelf(user, existing._id as Types.ObjectId)) {
      throw forbidden('You can only update your own employee record.');
    }
    const disallowed = Object.keys(rawBody).filter((key) => !SELF_UPDATE_FIELDS.has(key));
    if (disallowed.length > 0) {
      throw forbidden('You can only update your own phone, address and emergency contact.', 'SELF_UPDATE_FIELDS');
    }
    const parsed = employeeSelfUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw unprocessable(
        'Please fix the highlighted fields.',
        parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      );
    }
    const selfInput = parsed.data as SelfInput;
    await Employee.updateOne(
      { _id: id },
      {
        $set: {
          phone: selfInput.phone.trim(),
          address: selfInput.address?.trim() ?? '',
          ...(selfInput.emergencyContact
            ? {
                emergencyContact: {
                  name: selfInput.emergencyContact.name,
                  relationship: selfInput.emergencyContact.relationship ?? '',
                  phone: selfInput.emergencyContact.phone,
                },
              }
            : {}),
          updatedBy: user.id,
        },
      },
    );
    await recordAudit({
      actor: user,
      action: 'employee.update_self',
      entityType: 'employee',
      entityId: id,
      summary: `${user.name} updated their own contact details`,
      metadata: { employeeId: id },
    });
    const updated = await findEmployeeOr404(id);
    sendData(res, employeeDetail(updated, true));
    return;
  }

  const input = bodyOf<UpdateInput>(req);
  if (Object.keys(input).length === 0) {
    sendData(res, employeeDetail(await findEmployeeOr404(id), true));
    return;
  }

  await assertUniqueFields(input, id);
  await validateReferences(input, id);

  const updates: Record<string, unknown> = { updatedBy: user.id };
  const changed: string[] = [];

  if (input.employeeId !== undefined) {
    updates.employeeId = input.employeeId.trim().toUpperCase();
    changed.push('employeeId');
  }
  if (input.firstName !== undefined) {
    updates.firstName = input.firstName.trim();
    changed.push('firstName');
  }
  if (input.lastName !== undefined) {
    updates.lastName = input.lastName.trim();
    changed.push('lastName');
  }
  if (input.email !== undefined) {
    updates.email = input.email.trim().toLowerCase();
    changed.push('email');
  }
  if (input.phone !== undefined) {
    updates.phone = input.phone.trim();
    changed.push('phone');
  }
  if (input.address !== undefined) {
    updates.address = input.address?.trim() ?? '';
    changed.push('address');
  }
  if (input.department !== undefined) {
    updates.department = input.department;
    changed.push('department');
  }
  if (input.jobTitle !== undefined) {
    updates.jobTitle = input.jobTitle;
    changed.push('jobTitle');
  }
  if (input.manager !== undefined) {
    updates.manager = input.manager;
    changed.push('manager');
  }
  if (input.employmentStatus !== undefined) {
    updates.employmentStatus = input.employmentStatus;
    changed.push('employmentStatus');
  }
  if (input.hireDate !== undefined) {
    updates.hireDate = fromDateOnly(input.hireDate);
    changed.push('hireDate');
  }
  if (input.dateOfBirth !== undefined) {
    updates.dateOfBirth = input.dateOfBirth ? fromDateOnly(input.dateOfBirth) : null;
    changed.push('dateOfBirth');
  }
  if (input.emergencyContact !== undefined) {
    updates.emergencyContact = input.emergencyContact
      ? {
          name: input.emergencyContact.name,
          relationship: input.emergencyContact.relationship ?? '',
          phone: input.emergencyContact.phone,
        }
      : undefined;
    changed.push('emergencyContact');
  }

  await Employee.updateOne({ _id: id }, { $set: updates });

  await recordAudit({
    actor: user,
    action: 'employee.update',
    entityType: 'employee',
    entityId: id,
    summary: `${user.name} updated ${existing.firstName} ${existing.lastName} (${changed.join(', ') || 'no changes'})`,
    metadata: { employeeId: id, fields: changed },
  });

  sendData(res, employeeDetail(await findEmployeeOr404(id), true));
});

/* ------------------------------------------------------------------ */
/* Archive and restore                                                 */
/* ------------------------------------------------------------------ */

router.post('/:id/archive', requireRole('admin', 'hr'), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, 'id');
  const employee = await Employee.findById(id).lean();
  if (!employee) throw notFound('Employee');
  if (employee.archivedAt) throw conflict('This employee is already archived.', 'ALREADY_ARCHIVED');

  await Employee.updateOne(
    { _id: id },
    { $set: { archivedAt: new Date(), employmentStatus: 'terminated', updatedBy: user.id } },
  );

  // Linked user accounts lose access when the employee is archived.
  const linkedUsers = await User.find({ employee: id, isActive: true }).select('name').lean();
  if (linkedUsers.length > 0) {
    await User.updateMany({ employee: id }, { $set: { isActive: false }, $inc: { tokenVersion: 1 } });
  }

  await recordAudit({
    actor: user,
    action: 'employee.archive',
    entityType: 'employee',
    entityId: id,
    summary: `${user.name} archived ${employee.firstName} ${employee.lastName} (${employee.employeeId})`,
    metadata: {
      employeeId: id,
      deactivatedAccounts: linkedUsers.map((account) => account.name),
    },
  });

  sendData(res, employeeDetail(await findEmployeeOr404(id), true));
});

router.post('/:id/restore', requireRole('admin', 'hr'), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, 'id');
  const employee = await Employee.findById(id).lean();
  if (!employee) throw notFound('Employee');
  if (!employee.archivedAt) throw conflict('This employee is not archived.', 'NOT_ARCHIVED');

  await Employee.updateOne(
    { _id: id },
    { $set: { archivedAt: null, employmentStatus: 'active', updatedBy: user.id } },
  );

  await recordAudit({
    actor: user,
    action: 'employee.restore',
    entityType: 'employee',
    entityId: id,
    summary: `${user.name} restored ${employee.firstName} ${employee.lastName} (${employee.employeeId})`,
    metadata: { employeeId: id },
  });

  sendData(res, employeeDetail(await findEmployeeOr404(id), true));
});

export { getTeamEmployeeIds, searchFilter };

export default router;
