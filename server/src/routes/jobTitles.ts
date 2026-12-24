import { Router } from 'express';
import type { z } from 'zod';
import { jobTitleSchema, updateJobTitleSchema } from '@ems/shared';

type JobTitleInput = z.output<typeof jobTitleSchema>;
type UpdateJobTitleInput = z.output<typeof updateJobTitleSchema>;
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { bodyOf, paramOf, sendData } from '../lib/http.js';
import { conflict, notFound } from '../lib/errors.js';
import { escapeRegex } from '../lib/query.js';
import { recordAudit } from '../lib/audit.js';
import { JobTitle } from '../models/JobTitle.js';
import { Employee } from '../models/Employee.js';

const router = Router();
router.use(authenticate);

async function assertUniqueTitle(title: string, excludeId?: string) {
  const filter: Record<string, unknown> = { title: new RegExp(`^${escapeRegex(title.trim())}$`, 'i') };
  if (excludeId) filter._id = { $ne: excludeId };
  const existing = await JobTitle.findOne(filter).select('_id').lean();
  if (existing) {
    throw conflict('A job title with this name already exists.', 'DUPLICATE_NAME', { fields: ['title'] });
  }
}

router.get('/', async (_req, res) => {
  const [titles, counts] = await Promise.all([
    JobTitle.find().sort({ title: 1 }).lean(),
    Employee.aggregate([{ $match: { archivedAt: null } }, { $group: { _id: '$jobTitle', count: { $sum: 1 } } }]),
  ]);
  const countMap = new Map(counts.map((row: { _id: unknown; count: number }) => [String(row._id), row.count]));

  sendData(
    res,
    titles.map((title) => ({
      id: String(title._id),
      title: title.title,
      description: title.description ?? '',
      isActive: title.isActive,
      employeeCount: countMap.get(String(title._id)) ?? 0,
      createdAt: title.createdAt,
      updatedAt: title.updatedAt,
    })),
  );
});

router.post('/', requireRole('admin', 'hr'), validate(jobTitleSchema), async (req, res) => {
  const user = req.user!;
  const input = bodyOf<JobTitleInput>(req);
  await assertUniqueTitle(input.title);

  const jobTitle = await JobTitle.create({
    title: input.title.trim(),
    description: input.description?.trim() ?? '',
    isActive: input.isActive,
  });

  await recordAudit({
    actor: user,
    action: 'job_title.create',
    entityType: 'job_title',
    entityId: String(jobTitle._id),
    summary: `${user.name} created the job title "${jobTitle.title}"`,
  });

  sendData(
    res,
    {
      id: String(jobTitle._id),
      title: jobTitle.title,
      description: jobTitle.description,
      isActive: jobTitle.isActive,
      employeeCount: 0,
    },
    null,
    201,
  );
});

router.patch('/:id', requireRole('admin', 'hr'), validate(updateJobTitleSchema), async (req, res) => {
  const user = req.user!;
  const id = paramOf(req, 'id');
  const input = bodyOf<UpdateJobTitleInput>(req);
  const jobTitle = await JobTitle.findById(id).lean();
  if (!jobTitle) throw notFound('Job title');

  const updates: Record<string, unknown> = {};
  if (input.title !== undefined) {
    await assertUniqueTitle(input.title, id);
    updates.title = input.title.trim();
  }
  if (input.description !== undefined) updates.description = input.description?.trim() ?? '';
  if (input.isActive !== undefined) updates.isActive = input.isActive;

  await JobTitle.updateOne({ _id: id }, { $set: updates });

  await recordAudit({
    actor: user,
    action: 'job_title.update',
    entityType: 'job_title',
    entityId: id,
    summary: `${user.name} updated the job title "${updates.title ?? jobTitle.title}"`,
  });

  sendData(res, { id, ...updates });
});

router.delete('/:id', requireRole('admin', 'hr'), async (req, res) => {
  const user = req.user!;
  const id = paramOf(req, 'id');
  const jobTitle = await JobTitle.findById(id).lean();
  if (!jobTitle) throw notFound('Job title');

  const employees = await Employee.countDocuments({ jobTitle: id });
  if (employees > 0) {
    throw conflict(
      `This job title is still assigned to ${employees} employee record${employees === 1 ? '' : 's'}. Reassign them first.`,
      'JOB_TITLE_IN_USE',
    );
  }

  await JobTitle.deleteOne({ _id: id });
  await recordAudit({
    actor: user,
    action: 'job_title.delete',
    entityType: 'job_title',
    entityId: id,
    summary: `${user.name} deleted the job title "${jobTitle.title}"`,
  });
  sendData(res, null);
});

export default router;
