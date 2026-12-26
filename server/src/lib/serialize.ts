import { minutesLate, OFFICE_START_MINUTES } from './dates.js';
import { toDateOnly } from './dates.js';
import { refId } from './permissions.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** True only when a reference was populated with a real document (not a raw ObjectId). */
const isPopulated = (value: any, key: string): boolean =>
  !!value && typeof value === 'object' && typeof value[key] === 'string' && value[key].length > 0;

export function publicUser(user: any) {
  if (!user) return null;
  const employee = user.employee;
  const populatedEmployee = employee && typeof employee === 'object' && employee.firstName;
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    employee: populatedEmployee
      ? {
          id: String(employee._id),
          employeeId: employee.employeeId,
          firstName: employee.firstName,
          lastName: employee.lastName,
          fullName: `${employee.firstName} ${employee.lastName}`,
        }
      : employee
        ? { id: String(employee) }
        : null,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function departmentSummary(department: any) {
  if (!department) return null;
  if (typeof department === 'object' && department.name) {
    return { id: String(department._id), name: department.name };
  }
  return { id: String(department) };
}

export function jobTitleSummary(jobTitle: any) {
  if (!jobTitle) return null;
  if (typeof jobTitle === 'object' && jobTitle.title) {
    return { id: String(jobTitle._id), title: jobTitle.title };
  }
  return { id: String(jobTitle) };
}

/** Basic, non-sensitive directory fields visible to every signed-in user. */
export function employeeBasic(employee: any) {
  return {
    id: String(employee._id),
    employeeId: employee.employeeId,
    firstName: employee.firstName,
    lastName: employee.lastName,
    fullName: `${employee.firstName} ${employee.lastName}`,
    email: employee.email,
    department: departmentSummary(employee.department),
    jobTitle: jobTitleSummary(employee.jobTitle),
    employmentStatus: employee.employmentStatus,
    archivedAt: employee.archivedAt ?? null,
    hireDate: toDateOnly(employee.hireDate),
  };
}

/** Full profile. Private fields are included only when includeSensitive is true. */
export function employeeDetail(employee: any, includeSensitive: boolean) {
  const base = {
    ...employeeBasic(employee),
    manager: employee.manager && typeof employee.manager === 'object' && employee.manager._id
      ? {
          id: String(employee.manager._id),
          employeeId: employee.manager.employeeId,
          firstName: employee.manager.firstName,
          lastName: employee.manager.lastName,
          fullName: `${employee.manager.firstName} ${employee.manager.lastName}`,
          jobTitle: employee.manager.jobTitle ? jobTitleSummary(employee.manager.jobTitle) : null,
        }
      : null,
    createdAt: employee.createdAt,
    updatedAt: employee.updatedAt,
  };

  if (!includeSensitive) return base;

  return {
    ...base,
    phone: employee.phone ?? '',
    address: employee.address ?? '',
    dateOfBirth: toDateOnly(employee.dateOfBirth),
    emergencyContact: employee.emergencyContact?.name
      ? {
          name: employee.emergencyContact.name,
          relationship: employee.emergencyContact.relationship ?? '',
          phone: employee.emergencyContact.phone ?? '',
        }
      : null,
  };
}

export function employeeOption(employee: any) {
  return {
    id: String(employee._id),
    employeeId: employee.employeeId,
    firstName: employee.firstName,
    lastName: employee.lastName,
    fullName: `${employee.firstName} ${employee.lastName}`,
    email: employee.email,
    employmentStatus: employee.employmentStatus,
    department: departmentSummary(employee.department),
    jobTitle: jobTitleSummary(employee.jobTitle),
  };
}

export function attendanceView(record: any, lateMinutes?: number) {
  const employee = isPopulated(record.employee, 'firstName') ? record.employee : null;
  const computedLateMinutes = lateMinutes ?? (record.clockIn ? minutesLate(record.clockIn) : 0);
  return {
    id: String(record._id),
    employee: employee
      ? {
          id: String(employee._id),
          employeeId: employee.employeeId,
          firstName: employee.firstName,
          lastName: employee.lastName,
          fullName: `${employee.firstName} ${employee.lastName}`,
        }
      : { id: refId(record.employee) },
    date: record.date,
    clockIn: record.clockIn ?? null,
    clockOut: record.clockOut ?? null,
    status: record.status,
    notes: record.notes ?? '',
    minutesLate: computedLateMinutes,
    isIncomplete: !!record.clockIn && !record.clockOut,
    corrections: (record.corrections ?? []).map((correction: any) => ({
      id: String(correction._id ?? ''),
      changedBy: correction.changedBy
        ? { id: String(correction.changedBy._id ?? correction.changedBy), name: correction.changedBy.name ?? 'Unknown' }
        : null,
      changedAt: correction.changedAt,
      reason: correction.reason,
      before: {
        clockIn: correction.before?.clockIn ?? null,
        clockOut: correction.before?.clockOut ?? null,
        status: correction.before?.status ?? null,
      },
      after: {
        clockIn: correction.after?.clockIn ?? null,
        clockOut: correction.after?.clockOut ?? null,
        status: correction.after?.status ?? null,
      },
    })),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function leaveView(request: any) {
  const employee = isPopulated(request.employee, 'firstName') ? request.employee : null;
  const reviewer = isPopulated(request.reviewer, 'name') ? request.reviewer : null;
  return {
    id: String(request._id),
    employee: employee
      ? {
          id: String(employee._id),
          employeeId: employee.employeeId,
          firstName: employee.firstName,
          lastName: employee.lastName,
          fullName: `${employee.firstName} ${employee.lastName}`,
          department: departmentSummary(employee.department),
          jobTitle: jobTitleSummary(employee.jobTitle),
        }
      : { id: refId(request.employee) },
    type: request.type,
    startDate: request.startDate,
    endDate: request.endDate,
    days: request.days,
    reason: request.reason,
    status: request.status,
    reviewer: reviewer ? { id: String(reviewer._id), name: reviewer.name } : null,
    reviewedAt: request.reviewedAt ?? null,
    decisionNote: request.decisionNote ?? '',
    withdrawnAt: request.withdrawnAt ?? null,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
}

export function reviewView(review: any) {
  const employee = isPopulated(review.employee, 'firstName') ? review.employee : null;
  const reviewer = isPopulated(review.reviewer, 'name') ? review.reviewer : null;
  const cycle = isPopulated(review.cycle, 'name') ? review.cycle : null;
  return {
    id: String(review._id),
    cycle: cycle
      ? { id: String(cycle._id), name: cycle.name, status: cycle.status, startDate: cycle.startDate, endDate: cycle.endDate }
      : { id: refId(review.cycle) },
    employee: employee
      ? {
          id: String(employee._id),
          employeeId: employee.employeeId,
          firstName: employee.firstName,
          lastName: employee.lastName,
          fullName: `${employee.firstName} ${employee.lastName}`,
          department: departmentSummary(employee.department),
          jobTitle: jobTitleSummary(employee.jobTitle),
        }
      : { id: refId(review.employee) },
    reviewer: reviewer ? { id: String(reviewer._id), name: reviewer.name, email: reviewer.email, role: reviewer.role } : null,
    goals: (review.goals ?? []).map((goal: any, index: number) => ({
      id: String(goal._id ?? index),
      title: goal.title,
      description: goal.description ?? '',
      rating: goal.rating ?? null,
    })),
    overallRating: review.overallRating ?? null,
    strengths: review.strengths ?? '',
    areasForImprovement: review.areasForImprovement ?? '',
    comments: review.comments ?? '',
    status: review.status,
    submittedAt: review.submittedAt ?? null,
    acknowledgedAt: review.acknowledgedAt ?? null,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}

export function payrollView(record: any) {
  const employee = isPopulated(record.employee, 'firstName') ? record.employee : null;
  return {
    id: String(record._id),
    employee: employee
      ? {
          id: String(employee._id),
          employeeId: employee.employeeId,
          firstName: employee.firstName,
          lastName: employee.lastName,
          fullName: `${employee.firstName} ${employee.lastName}`,
          department: departmentSummary(employee.department),
          jobTitle: jobTitleSummary(employee.jobTitle),
        }
      : { id: refId(record.employee) },
    periodStart: record.periodStart,
    periodEnd: record.periodEnd,
    payDate: record.payDate,
    grossPay: record.grossPay,
    deductions: (record.deductions ?? []).map((item: any) => ({ label: item.label, amount: item.amount })),
    totalDeductions: record.totalDeductions,
    netPay: record.netPay,
    currency: record.currency,
    notes: record.notes ?? '',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function documentView(doc: any) {
  const employee = isPopulated(doc.employee, 'firstName') ? doc.employee : null;
  const uploadedBy = isPopulated(doc.uploadedBy, 'name') ? doc.uploadedBy : null;
  return {
    id: String(doc._id),
    title: doc.title,
    description: doc.description ?? '',
    category: doc.category,
    employee: employee
      ? {
          id: String(employee._id),
          employeeId: employee.employeeId,
          firstName: employee.firstName,
          lastName: employee.lastName,
          fullName: `${employee.firstName} ${employee.lastName}`,
        }
      : null,
    allowedRoles: doc.allowedRoles ?? [],
    issueDate: doc.issueDate ?? null,
    expiryDate: doc.expiryDate ?? null,
    file: doc.file?.storedName
      ? {
          originalName: doc.file.originalName,
          mimeType: doc.file.mimeType,
          size: doc.file.size,
        }
      : null,
    uploadedBy: uploadedBy ? { id: String(uploadedBy._id), name: uploadedBy.name } : null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function announcementView(announcement: any) {
  const author = isPopulated(announcement.author, 'name') ? announcement.author : null;
  return {
    id: String(announcement._id),
    title: announcement.title,
    body: announcement.body,
    audienceRoles: announcement.audienceRoles ?? [],
    priority: announcement.priority,
    pinned: announcement.pinned,
    publishAt: announcement.publishAt,
    expiresAt: announcement.expiresAt ?? null,
    isActive: announcement.isActive,
    author: author ? { id: String(author._id), name: author.name } : null,
    createdAt: announcement.createdAt,
    updatedAt: announcement.updatedAt,
  };
}

export function auditView(log: any) {
  return {
    id: String(log._id),
    actor: isPopulated(log.actor, 'name')
      ? { id: String(log.actor._id), name: log.actor.name }
      : log.actor
        ? { id: String(log.actor), name: log.actorName ?? 'Unknown' }
        : null,
    actorName: log.actorName ?? 'System',
    actorRole: log.actorRole ?? null,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId ? String(log.entityId) : null,
    summary: log.summary,
    metadata: log.metadata ?? null,
    createdAt: log.createdAt,
  };
}
