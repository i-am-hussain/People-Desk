import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

export const ROLES = ['admin', 'hr', 'manager', 'employee'] as const;

export const EMPLOYMENT_STATUSES = ['active', 'probation', 'on_leave', 'terminated'] as const;

export const ATTENDANCE_STATUSES = ['present', 'late', 'remote', 'absent'] as const;

/** Office hours in HH:mm format (e.g. '09:00' means 9 AM start). */
export const OFFICE_HOURS_START = '09:00';
export const OFFICE_HOURS_END = '20:00';

export const LEAVE_TYPES = ['annual', 'sick', 'casual', 'unpaid', 'parental', 'other'] as const;
export const LEAVE_STATUSES = ['pending', 'approved', 'rejected', 'withdrawn'] as const;

export const REVIEW_CYCLE_STATUSES = ['draft', 'active', 'closed'] as const;
export const REVIEW_STATUSES = ['draft', 'submitted', 'acknowledged', 'completed'] as const;

export const DOCUMENT_CATEGORIES = [
  'contract',
  'offer_letter',
  'identity',
  'certificate',
  'policy',
  'review',
  'other',
] as const;

export const ANNOUNCEMENT_PRIORITIES = ['normal', 'high'] as const;

/** File types accepted by the document upload endpoint. */
export const ALLOWED_UPLOAD_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
] as const;

/** Default maximum upload size in megabytes (overridable with MAX_UPLOAD_MB). */
export const DEFAULT_MAX_UPLOAD_MB = 5;

/* ------------------------------------------------------------------ */
/* Primitive helpers                                                   */
/* ------------------------------------------------------------------ */

const objectIdRegex = /^[a-f\d]{24}$/i;

export const objectIdSchema = z
  .string()
  .trim()
  .regex(objectIdRegex, 'Invalid identifier');

/** A nullable, optional ObjectId reference (empty string is normalised to null on the server). */
export const optionalIdSchema = z
  .union([objectIdSchema, z.literal(''), z.null()])
  .optional()
  .transform((value) => (value ? value : null));

/** A YYYY-MM-DD calendar date that must be a real date. */
export const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the YYYY-MM-DD format')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Enter a valid date');

/** An ISO date-time string (or HTML datetime-local value) that can be parsed. */
export const dateTimeSchema = z
  .string()
  .trim()
  .min(1, 'Date and time are required')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Enter a valid date and time');

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254, 'Email is too long')
  .pipe(z.email('Enter a valid email address'));

const nameSchema = z
  .string()
  .trim()
  .min(2, 'Must be at least 2 characters')
  .max(80, 'Must be at most 80 characters');

const phoneSchema = z
  .string()
  .trim()
  .min(5, 'Enter a valid phone number')
  .max(30, 'Phone number is too long')
  .regex(/^[0-9+()\-.\s]+$/, 'Phone can contain digits, spaces and + ( ) - . only');

const optionalText = (max: number) =>
  z.string().trim().max(max, `Must be at most ${max} characters`).optional();

/** An optional date; an empty string means "not provided". */
const optionalDateOnly = z.union([dateOnlySchema, z.literal('')]).optional();

/** An optional date-time; an empty string means "not provided". */
const optionalDateTime = z.union([dateTimeSchema, z.literal('')]).optional();

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const todayString = (): string => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const isPastOrToday = (value: string): boolean => value <= todayString();

/* ------------------------------------------------------------------ */
/* Auth and users                                                      */
/* ------------------------------------------------------------------ */

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128),
});

export const updateOwnProfileSchema = z.object({
  name: nameSchema,
  email: emailSchema,
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Confirm the new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'New password must be different from the current password',
    path: ['newPassword'],
  });

export const createUserSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(ROLES),
  employee: optionalIdSchema,
});

export const updateUserSchema = z.object({
  name: nameSchema.optional(),
  email: emailSchema.optional(),
  role: z.enum(ROLES).optional(),
  employee: optionalIdSchema,
  isActive: z.boolean().optional(),
});

export const resetPasswordSchema = z.object({
  newPassword: passwordSchema,
});

export const userListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: optionalText(100),
  role: z.enum(ROLES).optional(),
  isActive: z.enum(['true', 'false']).optional(),
  employee: optionalIdSchema,
});

/* ------------------------------------------------------------------ */
/* Employees                                                           */
/* ------------------------------------------------------------------ */

export const emergencyContactSchema = z.object({
  name: z.string().trim().min(1, 'Contact name is required').max(100),
  relationship: optionalText(60),
  phone: phoneSchema,
});

export const employeeFieldsSchema = z.object({
  employeeId: z
    .string()
    .trim()
    .min(2, 'Employee ID must be at least 2 characters')
    .max(20, 'Employee ID must be at most 20 characters')
    .regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/, 'Use letters, numbers and hyphens only'),
  firstName: nameSchema,
  lastName: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  address: optionalText(250),
  department: objectIdSchema,
  jobTitle: objectIdSchema,
  manager: optionalIdSchema,
  employmentStatus: z.enum(EMPLOYMENT_STATUSES),
  hireDate: dateOnlySchema.refine(isPastOrToday, 'Hire date cannot be in the future'),
  dateOfBirth: optionalDateOnly.refine(
    (value) => !value || value < todayString(),
    'Date of birth must be in the past',
  ),
  emergencyContact: emergencyContactSchema.optional(),
});

/** New employees default to active unless a status is given explicitly. */
export const createEmployeeSchema = employeeFieldsSchema.extend({
  employmentStatus: z.enum(EMPLOYMENT_STATUSES).default('active'),
});

/** Partial update: only the keys present in the request are kept (no defaults injected). */
export const updateEmployeeSchema = employeeFieldsSchema.partial();

/** Fields an employee may change on their own record. */
export const employeeSelfUpdateSchema = z.object({
  phone: phoneSchema,
  address: optionalText(250),
  emergencyContact: emergencyContactSchema.optional(),
});

export const employeeListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: optionalText(100),
  department: objectIdSchema.optional(),
  jobTitle: objectIdSchema.optional(),
  manager: objectIdSchema.optional(),
  status: z.enum(EMPLOYMENT_STATUSES).optional(),
  archived: z.enum(['true', 'false', 'all']).default('false'),
  sort: z
    .enum(['name', 'employeeId', 'email', 'hireDate', 'employmentStatus', 'createdAt'])
    .default('name'),
  order: z.enum(['asc', 'desc']).default('asc'),
});

/* ------------------------------------------------------------------ */
/* Organization                                                        */
/* ------------------------------------------------------------------ */

const departmentFields = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80, 'Name is too long'),
  description: optionalText(300),
  head: optionalIdSchema,
});

export const departmentSchema = departmentFields.extend({
  isActive: z.boolean().default(true),
});

/** Partial update: no defaults are injected, so only the keys sent by the client change. */
export const updateDepartmentSchema = departmentFields.extend({
  isActive: z.boolean().optional(),
});

const jobTitleFields = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(80, 'Title is too long'),
  description: optionalText(300),
});

export const jobTitleSchema = jobTitleFields.extend({
  isActive: z.boolean().default(true),
});

export const updateJobTitleSchema = jobTitleFields.extend({
  isActive: z.boolean().optional(),
});

/* ------------------------------------------------------------------ */
/* Attendance                                                          */
/* ------------------------------------------------------------------ */

export const clockSchema = z.object({
  notes: optionalText(300),
});

export const attendanceManualSchema = z
  .object({
    employee: objectIdSchema,
    date: dateOnlySchema.refine(isPastOrToday, 'Date cannot be in the future'),
    clockIn: optionalDateTime,
    clockOut: optionalDateTime,
    status: z.enum(ATTENDANCE_STATUSES),
    notes: optionalText(300),
  })
  .refine((data) => data.status === 'absent' || !!data.clockIn, {
    message: 'Clock-in time is required',
    path: ['clockIn'],
  })
  .refine((data) => !data.clockOut || !data.clockIn || Date.parse(data.clockOut) > Date.parse(data.clockIn), {
    message: 'Clock-out must be after clock-in',
    path: ['clockOut'],
  });

export const attendanceCorrectionSchema = z
  .object({
    clockIn: dateTimeSchema.optional(),
    clockOut: z.union([dateTimeSchema, z.literal(""), z.null()]).optional(),
    status: z.enum(ATTENDANCE_STATUSES).optional(),
    reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(300),
  })
  .refine(
    (data) => {
      if (data.clockIn && data.clockOut) return Date.parse(data.clockOut) > Date.parse(data.clockIn);
      return true;
    },
    { message: 'Clock-out must be after clock-in', path: ['clockOut'] },
  );

export const attendanceListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  employee: objectIdSchema.optional(),
  date: dateOnlySchema.optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  status: z.enum(ATTENDANCE_STATUSES).optional(),
  incomplete: z.enum(['true', 'false']).optional(),
  sort: z.enum(['date', 'employee']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

/* ------------------------------------------------------------------ */
/* Leave                                                               */
/* ------------------------------------------------------------------ */

export const createLeaveSchema = z
  .object({
    type: z.enum(LEAVE_TYPES),
    startDate: dateOnlySchema,
    endDate: dateOnlySchema,
    reason: z
      .string()
      .trim()
      .min(5, 'Give a short reason (at least 5 characters)')
      .max(500, 'Reason must be at most 500 characters'),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: 'End date must be on or after the start date',
    path: ['endDate'],
  })
  .refine((data) => data.startDate >= todayString(), {
    message: 'Start date cannot be in the past',
    path: ['startDate'],
  })
  .refine((data) => {
    const start = Date.parse(`${data.startDate}T00:00:00Z`);
    const end = Date.parse(`${data.endDate}T00:00:00Z`);
    return (end - start) / 86400000 + 1 <= 90;
  }, 'A single request cannot exceed 90 days');

export const leaveDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: optionalText(500),
});

export const leaveListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z.enum(LEAVE_STATUSES).optional(),
  type: z.enum(LEAVE_TYPES).optional(),
  employee: objectIdSchema.optional(),
  scope: z.enum(['auto', 'mine', 'team', 'all']).default('auto'),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
});

/* ------------------------------------------------------------------ */
/* Performance reviews                                                 */
/* ------------------------------------------------------------------ */

const reviewCycleFields = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters').max(100),
  description: optionalText(500),
  startDate: dateOnlySchema,
  endDate: dateOnlySchema,
  status: z.enum(REVIEW_CYCLE_STATUSES),
});

export const reviewCycleSchema = reviewCycleFields
  .extend({ status: z.enum(REVIEW_CYCLE_STATUSES).default('draft') })
  .refine((data) => data.endDate >= data.startDate, {
    message: 'End date must be on or after the start date',
    path: ['endDate'],
  });

/** Partial update without defaults: a status change is never undone by an omitted status. */
export const updateReviewCycleSchema = reviewCycleFields.partial();

export const reviewGoalSchema = z.object({
  title: z.string().trim().min(1, 'Goal title is required').max(150),
  description: optionalText(400),
  rating: z.number().int().min(1).max(5).nullable().optional(),
});

const reviewBaseSchema = z.object({
  cycle: objectIdSchema,
  employee: objectIdSchema,
  reviewer: objectIdSchema.optional(),
  goals: z.array(reviewGoalSchema).max(20, 'At most 20 goals'),
  overallRating: z.number().int().min(1).max(5).nullable().optional(),
  strengths: optionalText(2000),
  areasForImprovement: optionalText(2000),
  comments: optionalText(2000),
  status: z.enum(REVIEW_STATUSES),
});

export const createReviewSchema = reviewBaseSchema.extend({
  goals: z.array(reviewGoalSchema).max(20, 'At most 20 goals').default([]),
  status: z.enum(REVIEW_STATUSES).default('draft'),
});

/** Partial update: the parsed body contains only the keys the client sent. */
export const updateReviewSchema = reviewBaseSchema.partial();

export const reviewListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  cycle: objectIdSchema.optional(),
  employee: objectIdSchema.optional(),
  reviewer: objectIdSchema.optional(),
  status: z.enum(REVIEW_STATUSES).optional(),
});

/* ------------------------------------------------------------------ */
/* Payroll                                                             */
/* ------------------------------------------------------------------ */

const moneySchema = z.coerce
  .number()
  .min(0, 'Amount cannot be negative')
  .max(10_000_000, 'Amount is too large');

export const deductionSchema = z.object({
  label: z.string().trim().min(1, 'Label is required').max(80),
  amount: moneySchema,
});

const payrollFields = z.object({
  employee: objectIdSchema,
  periodStart: dateOnlySchema,
  periodEnd: dateOnlySchema,
  payDate: dateOnlySchema,
  grossPay: moneySchema,
  deductions: z.array(deductionSchema).max(30, 'At most 30 deductions'),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code, for example USD')),
  notes: optionalText(500),
});

export const createPayrollSchema = payrollFields
  .extend({ deductions: z.array(deductionSchema).max(30, 'At most 30 deductions').default([]) })
  .refine((data) => data.periodEnd >= data.periodStart, {
    message: 'Period end must be on or after the period start',
    path: ['periodEnd'],
  })
  .refine(
    (data) => {
      const totalDeductions = data.deductions.reduce((sum, item) => sum + item.amount, 0);
      return data.grossPay - totalDeductions >= 0;
    },
    { message: 'Deductions cannot exceed gross pay', path: ['deductions'] },
  );

// Partial updates skip cross-field checks; the server re-validates totals and dates on merge.
export const updatePayrollSchema = payrollFields.partial();

export const payrollListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  employee: objectIdSchema.optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
});

export const roundMoney = (value: number): number => Math.round(value * 100) / 100;

/* ------------------------------------------------------------------ */
/* Documents and announcements                                         */
/* ------------------------------------------------------------------ */

const roleArraySchema = z
  .array(z.enum(ROLES))
  .min(1, 'Select at least one role')
  .transform((roles) => Array.from(new Set(roles)));

export const documentMetadataSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(150),
  description: optionalText(500),
  category: z.enum(DOCUMENT_CATEGORIES),
  employee: optionalIdSchema,
  allowedRoles: roleArraySchema,
  issueDate: optionalDateOnly,
  expiryDate: optionalDateOnly,
});

export const updateDocumentSchema = documentMetadataSchema.partial();

export const documentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: optionalText(100),
  category: z.enum(DOCUMENT_CATEGORIES).optional(),
  employee: objectIdSchema.optional(),
  scope: z.enum(['auto', 'mine', 'all']).default('auto'),
});

export const announcementSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
    body: z.string().trim().min(10, 'Body must be at least 10 characters').max(5000),
    audienceRoles: roleArraySchema,
    priority: z.enum(ANNOUNCEMENT_PRIORITIES).default('normal'),
    pinned: z.boolean().default(false),
    publishAt: optionalDateTime,
    expiresAt: optionalDateTime,
    isActive: z.boolean().default(true),
  })
  .refine((data) => !data.publishAt || !data.expiresAt || Date.parse(data.expiresAt) > Date.parse(data.publishAt), {
    message: 'Expiry must be after the publish date',
    path: ['expiresAt'],
  });

export const updateAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(150).optional(),
  body: z.string().trim().min(10).max(5000).optional(),
  audienceRoles: roleArraySchema.optional(),
  priority: z.enum(ANNOUNCEMENT_PRIORITIES).optional(),
  pinned: z.boolean().optional(),
  publishAt: optionalDateTime,
  expiresAt: z.union([dateTimeSchema, z.literal(""), z.null()]).optional(),
  isActive: z.boolean().optional(),
});

export const announcementListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  all: z.enum(['true', 'false']).default('false'),
});

/* ------------------------------------------------------------------ */
/* Audit logs                                                          */
/* ------------------------------------------------------------------ */

export const auditLogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: optionalText(100),
  entityType: optionalText(40),
  action: optionalText(60),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
});

/* ------------------------------------------------------------------ */
/* Inferred types                                                      */
/* ------------------------------------------------------------------ */

export type Role = (typeof ROLES)[number];
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number];
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export type LeaveType = (typeof LEAVE_TYPES)[number];
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];
export type ReviewCycleStatus = (typeof REVIEW_CYCLE_STATUSES)[number];
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];
export type AnnouncementPriority = (typeof ANNOUNCEMENT_PRIORITIES)[number];

export type LoginInput = z.input<typeof loginSchema>;
export type UpdateOwnProfileInput = z.input<typeof updateOwnProfileSchema>;
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;
export type CreateUserInput = z.input<typeof createUserSchema>;
export type UpdateUserInput = z.input<typeof updateUserSchema>;
export type CreateEmployeeInput = z.input<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.input<typeof updateEmployeeSchema>;
export type EmployeeSelfUpdateInput = z.input<typeof employeeSelfUpdateSchema>;
export type DepartmentInput = z.input<typeof departmentSchema>;
export type UpdateDepartmentInput = z.input<typeof updateDepartmentSchema>;
export type JobTitleInput = z.input<typeof jobTitleSchema>;
export type UpdateJobTitleInput = z.input<typeof updateJobTitleSchema>;
export type AttendanceCorrectionInput = z.input<typeof attendanceCorrectionSchema>;
export type AttendanceManualInput = z.input<typeof attendanceManualSchema>;
export type CreateLeaveInput = z.input<typeof createLeaveSchema>;
export type LeaveDecisionInput = z.input<typeof leaveDecisionSchema>;
export type ReviewCycleInput = z.input<typeof reviewCycleSchema>;
export type UpdateReviewCycleInput = z.input<typeof updateReviewCycleSchema>;
export type CreateReviewInput = z.input<typeof createReviewSchema>;
export type UpdateReviewInput = z.input<typeof updateReviewSchema>;
export type CreatePayrollInput = z.input<typeof createPayrollSchema>;
export type UpdatePayrollInput = z.input<typeof updatePayrollSchema>;
export type DocumentMetadataInput = z.input<typeof documentMetadataSchema>;
export type UpdateDocumentInput = z.input<typeof updateDocumentSchema>;
export type AnnouncementInput = z.input<typeof announcementSchema>;
export type UpdateAnnouncementInput = z.input<typeof updateAnnouncementSchema>;
