import { Router } from 'express';
import { Types } from 'mongoose';
import type { z } from 'zod';
import {
  createReviewSchema,
  reviewListQuerySchema,
  updateReviewSchema,
} from '@ems/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { bodyOf, paginationMeta, paramOf, queryOf, sendData } from '../lib/http.js';
import { conflict, forbidden, notFound, unprocessable } from '../lib/errors.js';
import { recordAudit } from '../lib/audit.js';
import {
  getTeamEmployeeIds,
  isAdminOrHr,
  isDirectManager,
  isManager,
  isSelf,
  refId,
} from '../lib/permissions.js';
import { reviewView } from '../lib/serialize.js';
import { PerformanceReview, ReviewCycle } from '../models/Review.js';
import { Employee } from '../models/Employee.js';
import { User } from '../models/User.js';
import type { AuthUser } from '../types.js';

const router = Router();
router.use(authenticate);

type ListQuery = z.output<typeof reviewListQuerySchema>;
type CreateInput = z.output<typeof createReviewSchema>;
type UpdateInput = z.output<typeof updateReviewSchema>;

const REVIEW_POPULATE = [
  { path: 'cycle', select: 'name status startDate endDate' },
  {
    path: 'employee',
    select: 'employeeId firstName lastName department jobTitle manager',
    populate: [{ path: 'department', select: 'name' }, { path: 'jobTitle', select: 'title' }],
  },
  { path: 'reviewer', select: 'name email role' },
];

function normalizeGoals(goals: CreateInput['goals'] | undefined) {
  return (goals ?? []).map((goal) => ({
    title: goal.title.trim(),
    description: goal.description?.trim() ?? '',
    rating: goal.rating ?? null,
  }));
}

async function canViewReview(user: AuthUser, review: { employee?: unknown; reviewer?: unknown; status?: string }) {
  if (isAdminOrHr(user)) return true;
  if (refId(review.reviewer) === user.id) return true;
  // The subject can only see a review once the reviewer has submitted it.
  if (isSelf(user, refId(review.employee))) return review.status !== 'draft';
  if (isManager(user) && review.status !== 'draft') {
    const team = await getTeamEmployeeIds(user.employeeId);
    return team.includes(refId(review.employee));
  }
  return false;
}

/** Validate that the reviewer account exists, is active, and is not the reviewed employee. */
async function resolveReviewer(reviewerId: string, employeeId: string): Promise<{ id: string; name: string }> {
  if (!Types.ObjectId.isValid(reviewerId)) {
    throw unprocessable('Select a reviewer.', [{ path: 'reviewer', message: 'Reviewer was not found.' }]);
  }
  const reviewer = await User.findById(reviewerId).select('name role isActive employee').lean();
  if (!reviewer || !reviewer.isActive) {
    throw unprocessable('Select an active reviewer.', [{ path: 'reviewer', message: 'Reviewer was not found or is inactive.' }]);
  }
  if (reviewer.employee && String(reviewer.employee) === employeeId) {
    throw unprocessable('An employee cannot be their own reviewer.', [
      { path: 'reviewer', message: 'Choose someone other than the employee being reviewed.' },
    ]);
  }
  return { id: String(reviewer._id), name: reviewer.name };
}

async function assertNoDuplicate(cycleId: string, employeeId: string, reviewerId: string, excludeId?: string) {
  const filter: Record<string, unknown> = { cycle: cycleId, employee: employeeId, reviewer: reviewerId };
  if (excludeId) filter._id = { $ne: excludeId };
  const existing = await PerformanceReview.findOne(filter).select('_id').lean();
  if (existing) {
    throw conflict('A review for this employee, reviewer and cycle already exists.', 'REVIEW_EXISTS');
  }
}

/* ------------------------------------------------------------------ */
/* List                                                                */
/* ------------------------------------------------------------------ */

router.get('/', validate(reviewListQuerySchema, 'query'), async (req, res) => {
  const user = req.user as AuthUser;
  const query = queryOf<ListQuery>(req);
  const conditions: Record<string, unknown>[] = [];

  const emptyPage = () => sendData(res, [], paginationMeta(query.page, query.limit, 0));

  if (!isAdminOrHr(user)) {
    if (user.role === 'manager') {
      const team = await getTeamEmployeeIds(user.employeeId);
      conditions.push({
        $or: [
          { reviewer: user.id },
          { employee: { $in: team }, status: { $ne: 'draft' } },
        ],
      });
    } else {
      if (!user.employeeId) return emptyPage();
      conditions.push({ employee: user.employeeId, status: { $ne: 'draft' } });
    }
  }

  if (query.cycle) conditions.push({ cycle: query.cycle });
  if (query.employee) conditions.push({ employee: query.employee });
  if (query.reviewer) conditions.push({ reviewer: query.reviewer });
  if (query.status) conditions.push({ status: query.status });

  const filter = conditions.length ? { $and: conditions } : {};
  const [reviews, total] = await Promise.all([
    PerformanceReview.find(filter)
      .populate(REVIEW_POPULATE)
      .sort({ updatedAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    PerformanceReview.countDocuments(filter),
  ]);

  sendData(res, reviews.map(reviewView), paginationMeta(query.page, query.limit, total));
});

router.get('/:id', async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, 'id');
  if (!Types.ObjectId.isValid(id)) throw notFound('Review');

  const review = await PerformanceReview.findById(id).populate(REVIEW_POPULATE).lean();
  if (!review) throw notFound('Review');
  if (!(await canViewReview(user, review))) {
    throw forbidden('You do not have access to this review.');
  }

  sendData(res, reviewView(review));
});

/* ------------------------------------------------------------------ */
/* Create                                                              */
/* ------------------------------------------------------------------ */

router.post('/', validate(createReviewSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const input = bodyOf<CreateInput>(req);

  if (!isAdminOrHr(user) && !isManager(user)) {
    throw forbidden('Only managers, HR and administrators can create reviews.');
  }

  const employee = await Employee.findById(input.employee).select('manager firstName lastName archivedAt').lean();
  if (!employee) {
    throw unprocessable('Select a valid employee.', [{ path: 'employee', message: 'Employee was not found.' }]);
  }
  if (employee.archivedAt) {
    throw unprocessable('Reviews cannot be created for archived employees.', [
      { path: 'employee', message: 'This employee is archived.' },
    ]);
  }

  let reviewerId: string;
  if (isAdminOrHr(user)) {
    if (!input.reviewer) {
      throw unprocessable('Select a reviewer.', [{ path: 'reviewer', message: 'Reviewer is required.' }]);
    }
    reviewerId = (await resolveReviewer(input.reviewer, input.employee)).id;
  } else {
    if (!isDirectManager(user, employee)) {
      throw forbidden('You can only create reviews for your direct reports.');
    }
    reviewerId = user.id;
  }

  const cycle = await ReviewCycle.findById(input.cycle).lean();
  if (!cycle) {
    throw unprocessable('Select a valid review cycle.', [{ path: 'cycle', message: 'Review cycle was not found.' }]);
  }
  if (cycle.status === 'closed') {
    throw conflict('This review cycle is closed.', 'CYCLE_CLOSED');
  }

  await assertNoDuplicate(input.cycle, input.employee, reviewerId);

  const submitted = input.status === 'submitted';
  const review = await PerformanceReview.create({
    cycle: input.cycle,
    employee: input.employee,
    reviewer: reviewerId,
    goals: normalizeGoals(input.goals),
    overallRating: input.overallRating ?? null,
    strengths: input.strengths?.trim() ?? '',
    areasForImprovement: input.areasForImprovement?.trim() ?? '',
    comments: input.comments?.trim() ?? '',
    status: submitted ? 'submitted' : 'draft',
    submittedAt: submitted ? new Date() : null,
    createdBy: user.id,
  });

  await recordAudit({
    actor: user,
    action: 'review.create',
    entityType: 'review',
    entityId: String(review._id),
    summary: `${user.name} created a ${review.status} performance review for ${employee.firstName} ${employee.lastName} (${cycle.name})`,
    metadata: { employeeId: input.employee, reviewId: String(review._id), cycleId: input.cycle },
  });

  const populated = await PerformanceReview.findById(review._id).populate(REVIEW_POPULATE).lean();
  sendData(res, reviewView(populated), null, 201);
});

/* ------------------------------------------------------------------ */
/* Update                                                              */
/* ------------------------------------------------------------------ */

router.patch('/:id', validate(updateReviewSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, 'id');
  const rawBody = bodyOf<Record<string, unknown>>(req);
  if (!Types.ObjectId.isValid(id)) throw notFound('Review');

  const review = await PerformanceReview.findById(id).lean();
  if (!review) throw notFound('Review');

  const isReviewer = refId(review.reviewer) === user.id;
  const isSubject = isSelf(user, refId(review.employee));
  const admin = isAdminOrHr(user);

  if (!admin && !isReviewer && !isSubject) {
    throw forbidden('You do not have access to change this review.');
  }

  const input = rawBody as UpdateInput;

  /* Employee acknowledgement: the subject may only acknowledge a submitted review. */
  if (!admin && !isReviewer && isSubject) {
    const keys = Object.keys(rawBody).filter((key) => rawBody[key] !== undefined);
    if (keys.length !== 1 || keys[0] !== 'status' || input.status !== 'acknowledged') {
      throw forbidden('You can only acknowledge this review.', 'ACKNOWLEDGE_ONLY');
    }
    if (review.status !== 'submitted') {
      throw conflict('Only submitted reviews can be acknowledged.', 'INVALID_STATUS');
    }
    await PerformanceReview.updateOne(
      { _id: id, status: 'submitted' },
      { $set: { status: 'acknowledged', acknowledgedAt: new Date() } },
    );
    await recordAudit({
      actor: user,
      action: 'review.acknowledge',
      entityType: 'review',
      entityId: id,
      summary: `${user.name} acknowledged their performance review`,
      metadata: { employeeId: refId(review.employee), reviewId: id },
    });
    const populated = await PerformanceReview.findById(id).populate(REVIEW_POPULATE).lean();
    sendData(res, reviewView(populated));
    return;
  }

  /* Reviewers (managers) lose edit rights once the employee has acknowledged, except to complete. */
  const lockedForReviewer = !admin && (review.status === 'acknowledged' || review.status === 'completed');
  if (lockedForReviewer) {
    const keys = Object.keys(rawBody).filter((key) => rawBody[key] !== undefined);
    if (keys.length === 1 && keys[0] === 'status' && input.status === 'completed' && review.status === 'acknowledged') {
      await PerformanceReview.updateOne({ _id: id }, { $set: { status: 'completed' } });
      await recordAudit({
        actor: user,
        action: 'review.complete',
        entityType: 'review',
        entityId: id,
        summary: `${user.name} completed a performance review`,
        metadata: { employeeId: refId(review.employee), reviewId: id },
      });
      const populated = await PerformanceReview.findById(id).populate(REVIEW_POPULATE).lean();
      sendData(res, reviewView(populated));
      return;
    }
    throw conflict('Acknowledged reviews can no longer be edited.', 'REVIEW_LOCKED');
  }

  /* Admin/HR-only structural changes. */
  if (!admin) {
    for (const key of ['cycle', 'employee', 'reviewer'] as const) {
      if (input[key] !== undefined && String(input[key]) !== String(review[key])) {
        throw forbidden('Only HR or administrators can change the cycle, employee or reviewer.', 'ADMIN_ONLY_FIELDS');
      }
    }
  }

  const cycle = await ReviewCycle.findById(review.cycle).lean();
  if (cycle?.status === 'closed' && !admin) {
    throw conflict('This review cycle is closed.', 'CYCLE_CLOSED');
  }

  const nextCycle = (admin ? input.cycle : undefined) ?? String(review.cycle);
  const nextEmployee = (admin ? input.employee : undefined) ?? String(review.employee);
  let nextReviewer = (admin ? input.reviewer : undefined) ?? String(review.reviewer);

  if (admin && input.cycle && input.cycle !== String(review.cycle)) {
    const targetCycle = await ReviewCycle.findById(input.cycle).select('status').lean();
    if (!targetCycle) {
      throw unprocessable('Select a valid review cycle.', [{ path: 'cycle', message: 'Review cycle was not found.' }]);
    }
  }
  if (admin && input.employee && input.employee !== String(review.employee)) {
    const targetEmployee = await Employee.findById(input.employee).select('archivedAt').lean();
    if (!targetEmployee) {
      throw unprocessable('Select a valid employee.', [{ path: 'employee', message: 'Employee was not found.' }]);
    }
  }
  if (admin && input.reviewer && input.reviewer !== String(review.reviewer)) {
    nextReviewer = (await resolveReviewer(input.reviewer, nextEmployee)).id;
  }
  if (admin && input.employee && input.employee !== String(review.employee) && (!input.reviewer || input.reviewer === String(review.reviewer))) {
    await resolveReviewer(nextReviewer, nextEmployee);
  }
  if (nextCycle !== String(review.cycle) || nextEmployee !== String(review.employee) || nextReviewer !== String(review.reviewer)) {
    await assertNoDuplicate(nextCycle, nextEmployee, nextReviewer, id);
  }

  const updates: Record<string, unknown> = {};
  if (admin) {
    if (input.cycle !== undefined) updates.cycle = input.cycle;
    if (input.employee !== undefined) updates.employee = input.employee;
    if (input.reviewer !== undefined) updates.reviewer = nextReviewer;
  }
  if (input.goals !== undefined) updates.goals = normalizeGoals(input.goals);
  if (input.overallRating !== undefined) updates.overallRating = input.overallRating;
  if (input.strengths !== undefined) updates.strengths = input.strengths?.trim() ?? '';
  if (input.areasForImprovement !== undefined) updates.areasForImprovement = input.areasForImprovement?.trim() ?? '';
  if (input.comments !== undefined) updates.comments = input.comments?.trim() ?? '';
  if (input.status !== undefined) {
    updates.status = input.status;
    if (input.status === 'submitted' && !review.submittedAt) updates.submittedAt = new Date();
    if (input.status === 'acknowledged' && !review.acknowledgedAt) updates.acknowledgedAt = new Date();
  }

  if (Object.keys(updates).length === 0) {
    sendData(res, reviewView(await PerformanceReview.findById(id).populate(REVIEW_POPULATE).lean()));
    return;
  }

  await PerformanceReview.updateOne({ _id: id }, { $set: updates });

  await recordAudit({
    actor: user,
    action: input.status === 'submitted' && review.status === 'draft' ? 'review.submit' : 'review.update',
    entityType: 'review',
    entityId: id,
    summary: `${user.name} updated a performance review (${Object.keys(updates).join(', ')})`,
    metadata: { employeeId: nextEmployee, reviewId: id, status: updates.status ?? review.status },
  });

  const populated = await PerformanceReview.findById(id).populate(REVIEW_POPULATE).lean();
  sendData(res, reviewView(populated));
});

router.delete('/:id', requireRole('admin', 'hr'), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, 'id');
  if (!Types.ObjectId.isValid(id)) throw notFound('Review');
  const review = await PerformanceReview.findById(id).lean();
  if (!review) throw notFound('Review');

  await PerformanceReview.deleteOne({ _id: id });
  await recordAudit({
    actor: user,
    action: 'review.delete',
    entityType: 'review',
    entityId: id,
    summary: `${user.name} deleted a performance review`,
    metadata: { employeeId: refId(review.employee), reviewId: id },
  });
  sendData(res, null);
});

export default router;
