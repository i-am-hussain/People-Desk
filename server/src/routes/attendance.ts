import { Router } from 'express';
import { Types } from 'mongoose';
import type { z } from 'zod';
import {
  attendanceCorrectionSchema,
  attendanceListQuerySchema,
  attendanceManualSchema,
  clockSchema,
  type AttendanceStatus,
} from '@ems/shared';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { bodyOf, paginationMeta, paramOf, queryOf, sendData } from '../lib/http.js';
import { badRequest, conflict, forbidden, notFound, unprocessable } from '../lib/errors.js';
import { localDateString, minutesLate, isWithinOfficeHours } from '../lib/dates.js';
import { recordAudit } from '../lib/audit.js';
import { getTeamEmployeeIds, isAdminOrHr, isManager } from '../lib/permissions.js';
import { attendanceView } from '../lib/serialize.js';
import { Attendance } from '../models/Attendance.js';
import { Employee } from '../models/Employee.js';
import type { AuthUser } from '../types.js';

const router = Router();
router.use(authenticate);

type ListQuery = z.output<typeof attendanceListQuerySchema>;
type CorrectionInput = z.output<typeof attendanceCorrectionSchema>;
type ManualInput = z.output<typeof attendanceManualSchema>;

const ATTENDANCE_POPULATE = { path: 'employee', select: 'employeeId firstName lastName' };
const CORRECTION_POPULATE = { path: 'corrections.changedBy', select: 'name' };

/** Removed inline isLateClockIn — use dates.ts helpers instead. */

async function requireOwnEmployee(user: AuthUser) {
  if (!user.employeeId) {
    throw badRequest(
      'Your account is not linked to an employee record. Ask an administrator to link it.',
      'NO_EMPLOYEE_PROFILE',
    );
  }
  const employee = await Employee.findById(user.employeeId).select('archivedAt firstName lastName').lean();
  if (!employee) {
    throw badRequest('Your linked employee record was not found.', 'NO_EMPLOYEE_PROFILE');
  }
  if (employee.archivedAt) {
    throw forbidden('Archived employees cannot record attendance.');
  }
  return employee;
}

/* ------------------------------------------------------------------ */
/* List                                                                */
/* ------------------------------------------------------------------ */

router.get('/', validate(attendanceListQuerySchema, 'query'), async (req, res) => {
  const user = req.user as AuthUser;
  const query = queryOf<ListQuery>(req);
  const conditions: Record<string, unknown>[] = [];

  if (isAdminOrHr(user)) {
    if (query.employee) conditions.push({ employee: query.employee });
  } else if (isManager(user)) {
    const team = await getTeamEmployeeIds(user.employeeId);
    const allowed = [...new Set([...team, ...(user.employeeId ? [user.employeeId] : [])])];
    if (query.employee) {
      if (!allowed.includes(query.employee)) {
        throw forbidden('You can only view attendance for your team.');
      }
      conditions.push({ employee: query.employee });
    } else {
      conditions.push({ employee: { $in: allowed } });
    }
  } else {
    if (!user.employeeId) {
      sendData(res, [], paginationMeta(query.page, query.limit, 0));
      return;
    }
    if (query.employee && query.employee !== user.employeeId) {
      throw forbidden('You can only view your own attendance.');
    }
    conditions.push({ employee: user.employeeId });
  }

  if (query.date) conditions.push({ date: query.date });
  if (query.from) conditions.push({ date: { $gte: query.from } });
  if (query.to) conditions.push({ date: { $lte: query.to } });
  if (query.status) conditions.push({ status: query.status });
  if (query.incomplete === 'true') {
    conditions.push({ clockIn: { $ne: null }, clockOut: null });
  } else if (query.incomplete === 'false') {
    conditions.push({ $or: [{ clockIn: null }, { clockOut: { $ne: null } }] });
  }

  const filter = conditions.length ? { $and: conditions } : {};
  const dir: 1 | -1 = query.order === 'asc' ? 1 : -1;
  const sort: Record<string, 1 | -1> = query.sort === 'employee' ? { date: dir } : { date: dir, clockIn: dir };

  const [records, total] = await Promise.all([
    Attendance.find(filter)
      .populate(ATTENDANCE_POPULATE)
      .populate(CORRECTION_POPULATE)
      .sort(sort)
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Attendance.countDocuments(filter),
  ]);

  sendData(res, records.map(attendanceView), paginationMeta(query.page, query.limit, total));
});

/* ------------------------------------------------------------------ */
/* Self clock in / clock out                                           */
/* ------------------------------------------------------------------ */

router.post('/clock-in', validate(clockSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const employee = await requireOwnEmployee(user);
  const { notes } = bodyOf<{ notes?: string }>(req);
  const now = new Date();
  const date = localDateString(now);

  const existing = await Attendance.findOne({ employee: employee._id, date }).lean();
  if (existing?.clockIn) {
    throw conflict('You already clocked in today.', 'ALREADY_CLOCKED_IN');
  }

  if (!isWithinOfficeHours(now)) {
    throw unprocessable('Clock-in is only allowed during office hours.', [
      { path: 'clockIn', message: 'You can only clock in during office hours.' },
    ]);
  }

  const lateMinutes = minutesLate(now);
  const isLate = lateMinutes > 0;

  const record = await Attendance.create({
    employee: employee._id,
    date,
    clockIn: now,
    clockOut: null,
    status: isLate ? 'late' : 'present',
    notes: notes ?? '',
    createdBy: user.id,
    updatedBy: user.id,
  });

  await recordAudit({
    actor: user,
    action: 'attendance.clock_in',
    entityType: 'attendance',
    entityId: String(record._id),
    summary: `${employee.firstName} ${employee.lastName} clocked in${isLate ? ` (late by ${lateMinutes} minutes)` : ''}`,
    metadata: { employeeId: String(employee._id), date, minutesLate: lateMinutes },
  });

  const populated = await Attendance.findById(record._id).populate(ATTENDANCE_POPULATE).lean();
  sendData(res, attendanceView(populated, lateMinutes), null, 201);
});

router.post('/clock-out', validate(clockSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const employee = await requireOwnEmployee(user);
  const now = new Date();
  const date = localDateString(now);

  const record = await Attendance.findOne({ employee: employee._id, date }).lean();
  if (!record || !record.clockIn) {
    throw conflict('Clock in first before you clock out.', 'NO_OPEN_ATTENDANCE');
  }
  if (record.clockOut) {
    throw conflict('You already clocked out today.', 'ALREADY_CLOCKED_OUT');
  }

  await Attendance.updateOne(
    { _id: record._id },
    { $set: { clockOut: now, updatedBy: user.id } },
  );

  await recordAudit({
    actor: user,
    action: 'attendance.clock_out',
    entityType: 'attendance',
    entityId: String(record._id),
    summary: `${employee.firstName} ${employee.lastName} clocked out`,
    metadata: { employeeId: String(employee._id), date },
  });

  const populated = await Attendance.findById(record._id)
    .populate(ATTENDANCE_POPULATE)
    .populate(CORRECTION_POPULATE)
    .lean();
  sendData(res, attendanceView(populated));
});

/* ------------------------------------------------------------------ */
/* HR / admin manual entry and corrections                             */
/* ------------------------------------------------------------------ */

router.post('/manual', requireRole('admin', 'hr'), validate(attendanceManualSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const input = bodyOf<ManualInput>(req);

  const employee = await Employee.findById(input.employee).select('employeeId firstName lastName').lean();
  if (!employee) {
    throw unprocessable('Select a valid employee.', [{ path: 'employee', message: 'Employee was not found.' }]);
  }

  const existing = await Attendance.findOne({ employee: input.employee, date: input.date }).lean();
  if (existing) {
    throw conflict(
      'An attendance record already exists for this employee and date. Edit that record instead.',
      'ATTENDANCE_EXISTS',
    );
  }

  const isAbsent = input.status === 'absent';
  const clockIn = isAbsent || !input.clockIn ? null : new Date(input.clockIn);
  const clockOut = isAbsent || !input.clockOut ? null : new Date(input.clockOut);

  const record = await Attendance.create({
    employee: input.employee,
    date: input.date,
    clockIn,
    clockOut,
    status: input.status,
    notes: input.notes ?? '',
    createdBy: user.id,
    updatedBy: user.id,
  });

  await recordAudit({
    actor: user,
    action: 'attendance.create',
    entityType: 'attendance',
    entityId: String(record._id),
    summary: `${user.name} added an attendance record for ${employee.firstName} ${employee.lastName} on ${input.date}`,
    metadata: { employeeId: input.employee, date: input.date, status: input.status },
  });

  const populated = await Attendance.findById(record._id).populate(ATTENDANCE_POPULATE).lean();
  sendData(res, attendanceView(populated), null, 201);
});

router.patch('/:id', requireRole('admin', 'hr'), validate(attendanceCorrectionSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, 'id');
  const input = bodyOf<CorrectionInput>(req);
  if (!Types.ObjectId.isValid(id)) throw notFound('Attendance record');

  const record = await Attendance.findById(id).lean();
  if (!record) throw notFound('Attendance record');

  const before = {
    clockIn: record.clockIn ?? null,
    clockOut: record.clockOut ?? null,
    status: record.status as AttendanceStatus,
  };
  const after = {
    clockIn: input.clockIn !== undefined ? new Date(input.clockIn) : before.clockIn,
    clockOut:
      input.clockOut !== undefined ? (input.clockOut ? new Date(input.clockOut) : null) : before.clockOut,
    status: input.status ?? before.status,
  };

  if (after.clockOut && !after.clockIn) {
    throw unprocessable('A clock-out time needs a clock-in time.', [
      { path: 'clockIn', message: 'Add a clock-in time before adding a clock-out time.' },
    ]);
  }
  if (after.clockIn && after.clockOut && after.clockOut.getTime() <= after.clockIn.getTime()) {
    throw unprocessable('Clock-out must be after clock-in.', [
      { path: 'clockOut', message: 'Clock-out must be after clock-in.' },
    ]);
  }
  if (after.status === 'absent' && (after.clockIn || after.clockOut)) {
    throw unprocessable('Absent records cannot have clock-in or clock-out times.', [
      { path: 'status', message: 'Clear the times or choose a different status.' },
    ]);
  }
  if (after.status !== 'absent' && !after.clockIn) {
    throw unprocessable('A non-absent record needs a clock-in time.', [
      { path: 'clockIn', message: 'Add a clock-in time.' },
    ]);
  }

  const unchanged =
    String(before.clockIn?.getTime() ?? '') === String(after.clockIn?.getTime() ?? '') &&
    String(before.clockOut?.getTime() ?? '') === String(after.clockOut?.getTime() ?? '') &&
    before.status === after.status;
  if (unchanged) {
    throw badRequest('Change at least one value before saving the correction.', 'NO_CHANGES');
  }

  await Attendance.updateOne(
    { _id: id },
    {
      $set: { clockIn: after.clockIn, clockOut: after.clockOut, status: after.status, updatedBy: user.id },
      $push: {
        corrections: {
          changedBy: user.id,
          changedAt: new Date(),
          reason: input.reason,
          before,
          after,
        },
      },
    },
  );

  const employee = await Employee.findById(record.employee).select('employeeId firstName lastName').lean();
  await recordAudit({
    actor: user,
    action: 'attendance.correct',
    entityType: 'attendance',
    entityId: id,
    summary: `${user.name} corrected attendance for ${employee ? `${employee.firstName} ${employee.lastName}` : 'an employee'} on ${record.date}: ${input.reason}`,
    metadata: {
      employeeId: String(record.employee),
      date: record.date,
      before: { status: before.status, clockIn: before.clockIn, clockOut: before.clockOut },
      after: { status: after.status, clockIn: after.clockIn, clockOut: after.clockOut },
      reason: input.reason,
    },
  });

  const populated = await Attendance.findById(id)
    .populate(ATTENDANCE_POPULATE)
    .populate(CORRECTION_POPULATE)
    .lean();
  sendData(res, attendanceView(populated));
});

export default router;
