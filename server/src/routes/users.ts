import bcrypt from 'bcryptjs';
import { Router } from 'express';
import {
  ROLES,
  createUserSchema,
  resetPasswordSchema,
  updateUserSchema,
  userListQuerySchema,
  type CreateUserInput,
  type UpdateUserInput,
} from '@ems/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { bodyOf, paginationMeta, paramOf, queryOf, sendData } from '../lib/http.js';
import { conflict, forbidden, notFound } from '../lib/errors.js';
import { recordAudit } from '../lib/audit.js';
import { searchFilter } from '../lib/query.js';
import { publicUser } from '../lib/serialize.js';
import { User } from '../models/User.js';
import { Employee } from '../models/Employee.js';

const router = Router();

router.use(authenticate);

const EMPLOYEE_PUBLIC_FIELDS = 'employeeId firstName lastName';

async function getPublicUser(id: string) {
  const user = await User.findById(id).populate('employee', EMPLOYEE_PUBLIC_FIELDS).lean();
  return user ? publicUser(user) : null;
}

async function assertEmployeeLink(employeeId: string | null | undefined, excludeUserId?: string) {
  if (!employeeId) return;
  const employee = await Employee.findById(employeeId).lean();
  if (!employee) {
    throw conflict('The selected employee record was not found.', 'EMPLOYEE_NOT_FOUND', {
      fields: ['employee'],
    });
  }
  const linked = await User.findOne({
    employee: employeeId,
    ...(excludeUserId ? { _id: { $ne: excludeUserId } } : {}),
  }).lean();
  if (linked) {
    throw conflict('That employee record is already linked to another user account.', 'EMPLOYEE_ALREADY_LINKED', {
      fields: ['employee'],
    });
  }
}

/** Active users that can be chosen as reviewers (admin and HR only). */
router.get('/options', requireRole('admin', 'hr'), async (_req, res) => {
  const users = await User.find({ isActive: true }).select('name email role').sort({ name: 1 }).lean();
  sendData(
    res,
    users.map((user) => ({ id: String(user._id), name: user.name, email: user.email, role: user.role })),
  );
});

/** List user accounts. Admins and HR can read the list; only admins can change it. */
router.get('/', requireRole('admin', 'hr'), validate(userListQuerySchema, 'query'), async (req, res) => {
  const query = queryOf<{
    page: number;
    limit: number;
    search?: string;
    role?: string;
    isActive?: string;
    employee?: string | null;
  }>(req);

  const conditions: Record<string, unknown>[] = [];
  const search = searchFilter(query.search, ['name', 'email']);
  if (search) conditions.push(search);
  if (query.role) conditions.push({ role: query.role });
  if (query.isActive) conditions.push({ isActive: query.isActive === 'true' });
  if (query.employee) conditions.push({ employee: query.employee });
  const filter = conditions.length ? { $and: conditions } : {};

  const [users, total] = await Promise.all([
    User.find(filter)
      .populate('employee', EMPLOYEE_PUBLIC_FIELDS)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  sendData(res, users.map(publicUser), paginationMeta(query.page, query.limit, total));
});

router.post('/', requireRole('admin'), validate(createUserSchema), async (req, res) => {
  const input = bodyOf<CreateUserInput>(req);
  const email = input.email.trim().toLowerCase();

  const existing = await User.findOne({ email }).lean();
  if (existing) {
    throw conflict('An account with this email already exists.', 'EMAIL_TAKEN', { fields: ['email'] });
  }
  await assertEmployeeLink(input.employee);

  const passwordHash = await bcrypt.hash(input.password, 10);
  const user = await User.create({
    name: input.name.trim(),
    email,
    passwordHash,
    role: input.role,
    employee: input.employee ?? null,
  });

  await recordAudit({
    actor: req.user,
    action: 'user.create',
    entityType: 'user',
    entityId: String(user._id),
    summary: `${req.user!.name} created the ${input.role} account for ${user.name} (${email})`,
    metadata: { role: input.role, email },
  });

  sendData(res, { user: await getPublicUser(String(user._id)) }, null, 201);
});

router.patch('/:id', requireRole('admin'), validate(updateUserSchema), async (req, res) => {
  const id = paramOf(req, 'id');
  const input = bodyOf<UpdateUserInput>(req);
  const target = await User.findById(id).select('+tokenVersion').lean();
  if (!target) throw notFound('User account');

  const isSelf = String(target._id) === req.user!.id;
  const nextRole = input.role ?? target.role;
  const nextActive = input.isActive ?? target.isActive;

  if (isSelf && (nextRole !== target.role || nextActive === false)) {
    throw conflict('You cannot change your own role or deactivate your own account.', 'CANNOT_MODIFY_SELF');
  }

  const removesAdmin = target.role === 'admin' && target.isActive && (nextRole !== 'admin' || !nextActive);
  if (removesAdmin) {
    const otherAdmins = await User.countDocuments({
      role: 'admin',
      isActive: true,
      _id: { $ne: target._id },
    });
    if (otherAdmins === 0) {
      throw conflict('At least one active administrator account is required.', 'LAST_ADMIN');
    }
  }

  if (input.email !== undefined) {
    const email = input.email.trim().toLowerCase();
    const duplicate = await User.findOne({ email, _id: { $ne: id } }).lean();
    if (duplicate) {
      throw conflict('An account with this email already exists.', 'EMAIL_TAKEN', { fields: ['email'] });
    }
  }
  if (input.employee !== undefined) {
    await assertEmployeeLink(input.employee, id);
  }

  const updates: Record<string, unknown> = {};
  if (input.name !== undefined) updates.name = input.name.trim();
  if (input.email !== undefined) updates.email = input.email.trim().toLowerCase();
  if (input.role !== undefined) updates.role = input.role;
  if (input.isActive !== undefined) updates.isActive = input.isActive;
  if (input.employee !== undefined) updates.employee = input.employee;

  const deactivating = target.isActive && nextActive === false;
  const updateDoc: Record<string, unknown> = { $set: updates };
  if (deactivating) updateDoc.$inc = { tokenVersion: 1 };

  const updated = await User.findByIdAndUpdate(id, updateDoc, { new: true, runValidators: true })
    .populate('employee', EMPLOYEE_PUBLIC_FIELDS)
    .lean();

  const summaries: string[] = [];
  if (target.role !== nextRole) summaries.push(`role from ${target.role} to ${nextRole}`);
  if (target.isActive !== nextActive) summaries.push(nextActive ? 'reactivated the account' : 'deactivated the account');
  if (input.name !== undefined && input.name.trim() !== target.name) summaries.push('name');
  if (input.email !== undefined && input.email.trim().toLowerCase() !== target.email) summaries.push('email');
  if (input.employee !== undefined && String(input.employee ?? '') !== String(target.employee ?? '')) {
    summaries.push('linked employee');
  }

  await recordAudit({
    actor: req.user,
    action: target.role !== nextRole ? 'user.role_change' : 'user.update',
    entityType: 'user',
    entityId: id,
    summary: `${req.user!.name} updated ${target.name}: ${summaries.length ? summaries.join(', ') : 'no changes'}`,
    metadata: {
      changes: summaries,
      previousRole: target.role,
      newRole: nextRole,
    },
  });

  sendData(res, { user: publicUser(updated) });
});

router.post('/:id/reset-password', requireRole('admin'), validate(resetPasswordSchema), async (req, res) => {
  const id = paramOf(req, 'id');
  const { newPassword } = bodyOf<{ newPassword: string }>(req);
  const target = await User.findById(id).lean();
  if (!target) throw notFound('User account');

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await User.updateOne({ _id: id }, { $set: { passwordHash }, $inc: { tokenVersion: 1 } });

  await recordAudit({
    actor: req.user,
    action: 'user.reset_password',
    entityType: 'user',
    entityId: id,
    summary: `${req.user!.name} reset the password for ${target.name}`,
  });

  sendData(res, { message: `Password reset for ${target.name}. Their existing sessions were signed out.` });
});

/** Deactivates the account: it can no longer sign in and active sessions are revoked. */
router.delete('/:id', requireRole('admin'), async (req, res) => {
  const id = paramOf(req, 'id');
  const target = await User.findById(id).lean();
  if (!target) throw notFound('User account');
  if (String(target._id) === req.user!.id) {
    throw conflict('You cannot deactivate your own account.', 'CANNOT_MODIFY_SELF');
  }
  if (target.role === 'admin' && target.isActive) {
    const otherAdmins = await User.countDocuments({ role: 'admin', isActive: true, _id: { $ne: target._id } });
    if (otherAdmins === 0) throw conflict('At least one active administrator account is required.', 'LAST_ADMIN');
  }

  await User.updateOne({ _id: id }, { $set: { isActive: false }, $inc: { tokenVersion: 1 } });

  await recordAudit({
    actor: req.user,
    action: 'user.deactivate',
    entityType: 'user',
    entityId: id,
    summary: `${req.user!.name} deactivated the account for ${target.name}`,
  });

  sendData(res, { user: await getPublicUser(id) });
});

export const ROLE_VALUES = ROLES;

export default router;
