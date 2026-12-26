import type {
  AnnouncementPriority,
  AttendanceStatus,
  DocumentCategory,
  EmploymentStatus,
  LeaveStatus,
  LeaveType,
  ReviewCycleStatus,
  ReviewStatus,
  Role,
} from "@ems/shared";

export type {
  AnnouncementPriority,
  AttendanceStatus,
  DocumentCategory,
  EmploymentStatus,
  LeaveStatus,
  LeaveType,
  ReviewCycleStatus,
  ReviewStatus,
  Role,
};

export interface RefSummary {
  id: string;
  name?: string;
  title?: string;
}

export interface PersonRef {
  id: string;
  employeeId?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  department?: RefSummary | null;
  jobTitle?: RefSummary | null;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: Role;
  employee: { id: string; employeeId?: string; firstName?: string; lastName?: string; fullName?: string } | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserOption {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface EmployeeBasic {
  id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  department: RefSummary | null;
  jobTitle: RefSummary | null;
  employmentStatus: EmploymentStatus;
  archivedAt: string | null;
  hireDate: string | null;
}

export interface EmployeeDetail extends EmployeeBasic {
  manager: {
    id: string;
    employeeId: string;
    firstName: string;
    lastName: string;
    fullName: string;
    jobTitle: RefSummary | null;
  } | null;
  phone?: string;
  address?: string;
  dateOfBirth?: string | null;
  emergencyContact?: { name: string; relationship: string; phone: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeOption {
  id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  employmentStatus: EmploymentStatus;
  department: RefSummary | null;
  jobTitle: RefSummary | null;
}

export interface Department {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
  head: { id: string; fullName: string; employeeId: string; jobTitle: string | null } | null;
  employeeCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface JobTitle {
  id: string;
  title: string;
  description: string;
  isActive: boolean;
  employeeCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface AttendanceCorrection {
  id: string;
  changedBy: { id: string; name: string } | null;
  changedAt: string;
  reason: string;
  before: { clockIn: string | null; clockOut: string | null; status: AttendanceStatus | null };
  after: { clockIn: string | null; clockOut: string | null; status: AttendanceStatus | null };
}

export interface AttendanceRecord {
  id: string;
  employee: PersonRef;
  date: string;
  clockIn: string | null;
  clockOut: string | null;
  status: AttendanceStatus;
  notes: string;
  isIncomplete: boolean;
  minutesLate?: number;
  corrections: AttendanceCorrection[];
  createdAt: string;
  updatedAt: string;
}

export interface LeaveRequest {
  id: string;
  employee: PersonRef;
  type: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: LeaveStatus;
  reviewer: { id: string; name: string } | null;
  reviewedAt: string | null;
  decisionNote: string;
  withdrawnAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewCycle {
  id: string;
  name: string;
  description: string;
  startDate: string;
  endDate: string;
  status: ReviewCycleStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface ReviewGoal {
  id?: string;
  title: string;
  description: string;
  rating: number | null;
}

export interface PerformanceReview {
  id: string;
  cycle: { id: string; name?: string; status?: ReviewCycleStatus; startDate?: string; endDate?: string };
  employee: PersonRef;
  reviewer: { id: string; name: string; email?: string; role?: Role } | null;
  goals: ReviewGoal[];
  overallRating: number | null;
  strengths: string;
  areasForImprovement: string;
  comments: string;
  status: ReviewStatus;
  submittedAt: string | null;
  acknowledgedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PayrollRecord {
  id: string;
  employee: PersonRef;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  grossPay: number;
  deductions: { label: string; amount: number }[];
  totalDeductions: number;
  netPay: number;
  currency: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentRecord {
  id: string;
  title: string;
  description: string;
  category: DocumentCategory;
  employee: PersonRef | null;
  allowedRoles: Role[];
  issueDate: string | null;
  expiryDate: string | null;
  file: { originalName: string; mimeType: string; size: number } | null;
  uploadedBy: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  audienceRoles: Role[];
  priority: AnnouncementPriority;
  pinned: boolean;
  publishAt: string;
  expiresAt: string | null;
  isActive: boolean;
  author: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actor: { id: string; name: string } | null;
  actorName: string;
  actorRole: Role | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

/* ------------------------------ Dashboards ------------------------------ */

export interface AttendanceCounts {
  present: number;
  late: number;
  remote: number;
  absent: number;
  incomplete: number;
  recorded: number;
  notClockedIn: number;
  date: string;
}

export interface AdminDashboard {
  role: "admin" | "hr";
  headcount: { total: number; active: number; probation: number; onLeave: number; archived: number };
  pendingLeave: number;
  upcomingLeave: { count: number; items: LeaveRequest[] };
  attendanceToday: AttendanceCounts;
  todayAttendanceRecords: AttendanceRecord[];
  headcountByDepartment: { departmentId: string; name: string; count: number }[];
  recentActivity: AuditLogEntry[];
  reviews: { awaitingAcknowledgement: number };
  announcements: Announcement[];
}

export interface ManagerDashboard {
  role: "manager";
  team: { total: number; active: number; onLeave: number };
  pendingLeave: number;
  pendingLeaveItems: LeaveRequest[];
  upcomingTeamLeave: { count: number; items: LeaveRequest[] };
  teamAttendanceToday: AttendanceCounts;
  todayAttendanceRecords: AttendanceRecord[];
  reviews: { draftsToComplete: number };
  recentActivity: AuditLogEntry[];
  announcements: Announcement[];
}

export interface EmployeeDashboard {
  role: "employee";
  hasEmployeeProfile: boolean;
  attendanceToday?: AttendanceRecord | null;
  leave?: {
    pending: number;
    approvedDaysByType: { type: LeaveType; days: number }[];
    upcoming: LeaveRequest[];
  };
  attendanceThisMonth?: {
    present: number;
    late: number;
    remote: number;
    absent: number;
    incomplete: number;
    recorded: number;
  };
  reviewsAwaitingAcknowledgement?: number;
  documentCount?: number;
  recentLeave?: LeaveRequest[];
  announcements: Announcement[];
}

export type DashboardData = AdminDashboard | ManagerDashboard | EmployeeDashboard;

export interface RequestListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
