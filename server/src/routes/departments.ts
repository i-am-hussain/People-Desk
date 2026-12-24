import { Router } from 'express';
import { Types } from 'mongoose';
import type { z } from 'zod';
import { departmentSchema, updateDepartmentSchema } from '@ems/shared';

type DepartmentInput = z.output<typeof departmentSchema>;
type UpdateDepartmentInput = z.output<typeof updateDepartmentSchema>;
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { bodyOf, paramOf, sendData } from '../lib/http.js';
import { conflict, notFound, unprocessable } from '../lib/errors.js';
import { escapeRegex } from '../lib/query.js';
import { recordAudit } from '../lib/audit.js';
import { Department } from '../models/Department.js';
import { Employee } from '../models/Employee.js';

const router = Router();
router.use(authenticate);

async function assertHead(headId: string | null | undefined, excludeDeptId?: string) {
  if (!headId) return;
  const employee = await Employee.findById(headId).select('archivedAt').lean();
  if (!employee) {
    throw unprocessable('Select a valid department head.', [
      { path: 'head', message: 'Employee was not found.' },
    ]);
  }
  if (employee.archivedAt) {
    throw unprocessable('Select a valid department head.', [
      { path: 'head', message: 'An archived employee cannot lead a department.' },
    ]);
  }
}

async function assertUniqueName(name: string, excludeId?: string) {
  const filter: Record<string, unknown> = { name: new RegExp(`^${escapeRegex(name.trim())}$`, 'i') };
  if (excludeId) filter._id = { $ne: excludeId };
  const existing = await Department.findOne(filter).select('_id').lean();
  if (existing) {
    throw conflict('A department with this name already exists.', 'DUPLICATE_NAME', { fields: ['name'] });
  }
}

router.get('/', async (_req, res) => {
  const [departments, counts] = await Promise.all([
    Department.find()
      .populate({ path: 'head', select: 'firstName lastName employeeId jobTitle', populate: { path: 'jobTitle', select: 'title' } })
      .sort({ name: 1 })
      .lean(),
    Employee.aggregate([
      { $match: { archivedAt: null } },
      { $group: { _id: '$department', count: { $sum: 1 } } },
    ]),
  ]);
  const countMap = new Map(counts.map((row: { _id: unknown; count: number }) => [String(row._id), row.count]));

  sendData(
    res,
    departments.map((dept) => ({
      id: String(dept._id),
      name: dept.name,
      description: dept.description ?? '',
      isActive: dept.isActive,
      head: dept.head
        ? {
            id: String((dept.head as unknown as { _id: Types.ObjectId })._id),
            fullName: `${(dept.head as unknown as { firstName: string }).firstName} ${(dept.head as unknown as { lastName: string }).lastName}`,
            employeeId: (dept.head as unknown as { employeeId: string }).employeeId,
            jobTitle: (dept.head as unknown as { jobTitle?: { title?: string } }).jobTitle?.title ?? null,
          }
        : null,
      employeeCount: countMap.get(String(dept._id)) ?? 0,
      createdAt: dept.createdAt,
      updatedAt: dept.updatedAt,
    })),
  );
});

router.post('/', requireRole('admin', 'hr'), validate(departmentSchema), async (req, res) => {
  const user = req.user!;
  const input = bodyOf<DepartmentInput>(req);
  await assertUniqueName(input.name);
  await assertHead(input.head);

  const department = await Department.create({
    name: input.name.trim(),
    description: input.description?.trim() ?? '',
    head: input.head ?? null,
    isActive: input.isActive,
  });

  await recordAudit({
    actor: user,
    action: 'department.create',
    entityType: 'department',
    entityId: String(department._id),
    summary: `${user.name} created the department "${department.name}"`,
  });

  sendData(
    res,
    {
      id: String(department._id),
      name: department.name,
      description: department.description,
      isActive: department.isActive,
      head: null,
      employeeCount: 0,
    },
    null,
    201,
  );
});

router.patch('/:id', requireRole('admin', 'hr'), validate(updateDepartmentSchema), async (req, res) => {
  const user = req.user!;
  const id = paramOf(req, 'id');
  const input = bodyOf<UpdateDepartmentInput>(req);
  const department = await Department.findById(id).lean();
  if (!department) throw notFound('Department');

  const updates: Record<string, unknown> = {};
  if (input.name !== undefined) {
    await assertUniqueName(input.name, id);
    updates.name = input.name.trim();
  }
  if (input.description !== undefined) updates.description = input.description?.trim() ?? '';
  if (input.head !== undefined) {
    await assertHead(input.head);
    updates.head = input.head;
  }
  if (input.isActive !== undefined) updates.isActive = input.isActive;

  await Department.updateOne({ _id: id }, { $set: updates });

  await recordAudit({
    actor: user,
    action: 'department.update',
    entityType: 'department',
    entityId: id,
    summary: `${user.name} updated the department "${updates.name ?? department.name}"`,
  });

  sendData(res, { id, ...updates });
});

router.delete('/:id', requireRole('admin', 'hr'), async (req, res) => {
  const user = req.user!;
  const id = paramOf(req, 'id');
  const department = await Department.findById(id).lean();
  if (!department) throw notFound('Department');

  const employees = await Employee.countDocuments({ department: id });
  if (employees > 0) {
    throw conflict(
      `This department still has ${employees} employee record${employees === 1 ? '' : 's'}. Reassign them first.`,
      'DEPARTMENT_IN_USE',
    );
  }

  await Department.deleteOne({ _id: id });
  await recordAudit({
    actor: user,
    action: 'department.delete',
    entityType: 'department',
    entityId: id,
    summary: `${user.name} deleted the department "${department.name}"`,
  });
  sendData(res, null);
});

export default router;
