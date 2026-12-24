/**
 * Seed the database with demo data.
 *
 * Usage: npm run seed
 *
 * WARNING: this clears every collection in the target database first.
 * All names, emails, phone numbers and amounts are fictional demo data.
 */
import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import { connectDb, disconnectDb, clearDb } from "../config/db.js";
import { env } from "../config/env.js";
import { inclusiveDays, localDateString } from "../lib/dates.js";
import { roundMoney } from "@ems/shared";
import { recordAudit } from "../lib/audit.js";
import { Department } from "../models/Department.js";
import { JobTitle } from "../models/JobTitle.js";
import { Employee } from "../models/Employee.js";
import { User } from "../models/User.js";
import { Attendance } from "../models/Attendance.js";
import { LeaveRequest } from "../models/LeaveRequest.js";
import { PerformanceReview, ReviewCycle } from "../models/Review.js";
import { PayrollRecord } from "../models/PayrollRecord.js";
import { DocumentModel } from "../models/Document.js";
import { Announcement } from "../models/Announcement.js";
import { AuditLog } from "../models/AuditLog.js";
import type { Role } from "@ems/shared";

/* Deterministic pseudo-random generator so each seed run looks the same. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const now = new Date();

function dayOffset(offset: number): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return localDateString(date);
}

function dateAtNoon(offset: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12, 0, 0, 0);
}

function dateOnlyUtc(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/* ------------------------------------------------------------------ */
/* Reference data                                                      */
/* ------------------------------------------------------------------ */

const DEPARTMENTS: ReadonlyArray<readonly [string, string, string]> = [
  ["Engineering", "Builds and maintains the company's products and platform.", "EMP-0001"],
  ["Human Resources", "People operations, hiring, benefits and employee relations.", "EMP-0008"],
  ["Finance", "Accounting, payroll recordkeeping and financial planning.", "EMP-0011"],
  ["Sales", "New business, account management and customer success.", "EMP-0016"],
  ["Operations", "Workplace, logistics and day-to-day business operations.", "EMP-0021"],
  ["Design", "Product design, brand and marketing creative.", "EMP-0026"],
];

const JOB_TITLES: ReadonlyArray<readonly [string, string]> = [
  ["Software Engineer", "Builds features and fixes defects across the product."],
  ["Senior Software Engineer", "Leads technical design and mentors engineers."],
  ["Engineering Manager", "Leads the engineering team and delivery."],
  ["QA Analyst", "Tests releases and safeguards quality."],
  ["HR Manager", "Leads people operations and HR programs."],
  ["HR Specialist", "Supports hiring, onboarding and HR administration."],
  ["Finance Manager", "Leads accounting and financial reporting."],
  ["Accountant", "Maintains ledgers, invoices and payroll records."],
  ["Sales Manager", "Leads the sales team and pipeline."],
  ["Sales Representative", "Manages leads and customer accounts."],
  ["Customer Success Specialist", "Helps customers get value from the product."],
  ["Operations Manager", "Leads workplace and business operations."],
  ["Operations Coordinator", "Coordinates schedules, vendors and facilities."],
  ["Design Manager", "Leads product design and brand work."],
  ["Product Designer", "Designs product experiences and interfaces."],
  ["Marketing Specialist", "Runs campaigns and content."],
];

interface SeedEmployee {
  employeeId: string;
  firstName: string;
  lastName: string;
  department: string;
  jobTitle: string;
  manager?: string;
  email?: string;
  status?: "active" | "probation" | "on_leave" | "terminated";
  hireDaysAgo: number;
  monthlySalary: number;
  role?: Role;
  password?: string;
}

const EMPLOYEES: SeedEmployee[] = [
  // Engineering
  { employeeId: "EMP-0001", firstName: "Maya", lastName: "Rodriguez", department: "Engineering", jobTitle: "Engineering Manager", hireDaysAgo: 1900, monthlySalary: 9800, email: "manager@example.com", role: "manager", password: "Manager@12345" },
  { employeeId: "EMP-0002", firstName: "Ethan", lastName: "Walker", department: "Engineering", jobTitle: "Software Engineer", manager: "EMP-0001", hireDaysAgo: 620, monthlySalary: 6200, email: "employee@example.com", role: "employee", password: "Employee@12345" },
  { employeeId: "EMP-0003", firstName: "Olivia", lastName: "Chen", department: "Engineering", jobTitle: "Senior Software Engineer", manager: "EMP-0001", hireDaysAgo: 880, monthlySalary: 7800 },
  { employeeId: "EMP-0004", firstName: "Lucas", lastName: "Meyer", department: "Engineering", jobTitle: "Software Engineer", manager: "EMP-0001", hireDaysAgo: 410, monthlySalary: 6000 },
  { employeeId: "EMP-0005", firstName: "Amara", lastName: "Okafor", department: "Engineering", jobTitle: "QA Analyst", manager: "EMP-0001", hireDaysAgo: 700, monthlySalary: 5400 },
  { employeeId: "EMP-0006", firstName: "Jonas", lastName: "Weber", department: "Engineering", jobTitle: "Senior Software Engineer", manager: "EMP-0001", hireDaysAgo: 980, monthlySalary: 8000 },
  { employeeId: "EMP-0007", firstName: "Mei", lastName: "Lin", department: "Engineering", jobTitle: "Software Engineer", manager: "EMP-0001", hireDaysAgo: 45, monthlySalary: 5800, status: "probation" },
  // Human Resources
  { employeeId: "EMP-0008", firstName: "Priya", lastName: "Nair", department: "Human Resources", jobTitle: "HR Manager", hireDaysAgo: 1650, monthlySalary: 8200, email: "hr@example.com", role: "hr", password: "Hr@12345" },
  { employeeId: "EMP-0009", firstName: "Sara", lastName: "Haddad", department: "Human Resources", jobTitle: "HR Specialist", manager: "EMP-0008", hireDaysAgo: 540, monthlySalary: 5000 },
  { employeeId: "EMP-0010", firstName: "Tomas", lastName: "Novak", department: "Human Resources", jobTitle: "HR Specialist", manager: "EMP-0008", hireDaysAgo: 300, monthlySalary: 4800 },
  // Finance
  { employeeId: "EMP-0011", firstName: "Daniel", lastName: "Kim", department: "Finance", jobTitle: "Finance Manager", hireDaysAgo: 1400, monthlySalary: 8600 },
  { employeeId: "EMP-0012", firstName: "Grace", lastName: "Kimani", department: "Finance", jobTitle: "Accountant", manager: "EMP-0011", hireDaysAgo: 760, monthlySalary: 5600 },
  { employeeId: "EMP-0013", firstName: "Felix", lastName: "Braun", department: "Finance", jobTitle: "Accountant", manager: "EMP-0011", hireDaysAgo: 350, monthlySalary: 5200 },
  { employeeId: "EMP-0014", firstName: "Aisha", lastName: "Rahman", department: "Finance", jobTitle: "Accountant", manager: "EMP-0011", hireDaysAgo: 220, monthlySalary: 5100 },
  { employeeId: "EMP-0015", firstName: "Marco", lastName: "Silva", department: "Finance", jobTitle: "Accountant", manager: "EMP-0011", hireDaysAgo: 30, monthlySalary: 4900, status: "probation" },
  // Sales
  { employeeId: "EMP-0016", firstName: "Sofia", lastName: "Bennett", department: "Sales", jobTitle: "Sales Manager", hireDaysAgo: 1500, monthlySalary: 9000 },
  { employeeId: "EMP-0017", firstName: "Chloe", lastName: "Dubois", department: "Sales", jobTitle: "Sales Representative", manager: "EMP-0016", hireDaysAgo: 520, monthlySalary: 5200 },
  { employeeId: "EMP-0018", firstName: "Ryan", lastName: "O'Neal", department: "Sales", jobTitle: "Sales Representative", manager: "EMP-0016", hireDaysAgo: 240, monthlySalary: 5000 },
  { employeeId: "EMP-0019", firstName: "Zoe", lastName: "Martin", department: "Sales", jobTitle: "Sales Representative", manager: "EMP-0016", hireDaysAgo: 470, monthlySalary: 5100 },
  { employeeId: "EMP-0020", firstName: "Ibrahim", lastName: "Diallo", department: "Sales", jobTitle: "Customer Success Specialist", manager: "EMP-0016", hireDaysAgo: 390, monthlySalary: 4900 },
  // Operations
  { employeeId: "EMP-0021", firstName: "Liam", lastName: "O'Connor", department: "Operations", jobTitle: "Operations Manager", hireDaysAgo: 1300, monthlySalary: 8400 },
  { employeeId: "EMP-0022", firstName: "Elena", lastName: "Petrova", department: "Operations", jobTitle: "Operations Coordinator", manager: "EMP-0021", hireDaysAgo: 600, monthlySalary: 4600 },
  { employeeId: "EMP-0023", firstName: "Kenji", lastName: "Watanabe", department: "Operations", jobTitle: "Operations Coordinator", manager: "EMP-0021", hireDaysAgo: 330, monthlySalary: 4500 },
  { employeeId: "EMP-0024", firstName: "Nadia", lastName: "Farouk", department: "Operations", jobTitle: "Operations Coordinator", manager: "EMP-0021", hireDaysAgo: 140, monthlySalary: 4400 },
  { employeeId: "EMP-0025", firstName: "Samuel", lastName: "Adeyemi", department: "Operations", jobTitle: "Operations Coordinator", manager: "EMP-0021", hireDaysAgo: 820, monthlySalary: 4700, status: "on_leave" },
  // Design
  { employeeId: "EMP-0026", firstName: "Hana", lastName: "Suzuki", department: "Design", jobTitle: "Design Manager", hireDaysAgo: 1100, monthlySalary: 8500 },
  { employeeId: "EMP-0027", firstName: "Lucia", lastName: "Romero", department: "Design", jobTitle: "Product Designer", manager: "EMP-0026", hireDaysAgo: 560, monthlySalary: 5600 },
  { employeeId: "EMP-0028", firstName: "Owen", lastName: "Fletcher", department: "Design", jobTitle: "Product Designer", manager: "EMP-0026", hireDaysAgo: 290, monthlySalary: 5400 },
  { employeeId: "EMP-0029", firstName: "Yuki", lastName: "Tanaka", department: "Design", jobTitle: "Product Designer", manager: "EMP-0026", hireDaysAgo: 130, monthlySalary: 5200 },
  { employeeId: "EMP-0030", firstName: "Leila", lastName: "Haddad", department: "Design", jobTitle: "Marketing Specialist", manager: "EMP-0026", hireDaysAgo: 430, monthlySalary: 5000 },
];

const STREETS = ["Maple", "Oak", "Cedar", "Birch", "Elm", "Willow", "Harbor", "Summit", "Lakeview", "Park"];
const EMERGENCY_NAMES = ["Jordan Ellis", "Riley Brooks", "Casey Turner", "Morgan Reed", "Taylor Grant", "Jamie Lawson", "Avery Quinn", "Drew Holloway"];
const RELATIONSHIPS = ["Spouse", "Parent", "Sibling", "Friend"];

async function seed() {
  console.log(`[seed] Target database: ${env.MONGODB_URI.replace(/\/\/[^@]*@/, "//***@")}`);
  await connectDb();

  try {
    await clearDb();

    /* ----------------------------- Departments ----------------------------- */
    const departmentDocs = await Department.insertMany(
      DEPARTMENTS.map(([name, description]) => ({ name, description, isActive: true })),
    );
    const departmentByName = new Map(departmentDocs.map((dept) => [dept.name, dept]));

    /* ----------------------------- Job titles ------------------------------ */
    const jobTitleDocs = await JobTitle.insertMany(
      JOB_TITLES.map(([title, description]) => ({ title, description, isActive: true })),
    );
    const jobTitleByName = new Map(jobTitleDocs.map((job) => [job.title, job]));

    /* --------------------------- Administrator ----------------------------- */
    const adminName = process.env.SEED_ADMIN_NAME ?? "Avery Stone";
    const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "admin@example.com").toLowerCase();
    const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "Admin@12345";
    const admin = await User.create({
      name: adminName,
      email: adminEmail,
      role: "admin",
      passwordHash: await bcrypt.hash(adminPassword, 10),
      isActive: true,
    });

    /* ---------------------------- Employees -------------------------------- */
    const byEmployeeId = new Map<string, (typeof employeeDocs)[number]>();

    // Two passes so managers always exist before their reports reference them.
    const createEmployeeDoc = (input: SeedEmployee, index: number) => {
      const localPart = `${input.firstName}.${input.lastName}`
        .toLowerCase()
        .replace(/[^a-z.]/g, "");
      const email = (input.email ?? `${localPart}@example.com`).toLowerCase();
      const department = departmentByName.get(input.department);
      const jobTitle = jobTitleByName.get(input.jobTitle);
      if (!department || !jobTitle) throw new Error(`Missing reference data for ${input.employeeId}`);

      return {
        employeeId: input.employeeId,
        firstName: input.firstName,
        lastName: input.lastName,
        email,
        phone: `+1 (555) 010-${1000 + index}`,
        address: `${100 + index * 3} ${STREETS[index % STREETS.length]} Ave, Springfield`,
        department: department._id,
        jobTitle: jobTitle._id,
        manager: null as Types.ObjectId | null,
        employmentStatus: input.status ?? "active",
        hireDate: dateOnlyUtc(dayOffset(-input.hireDaysAgo)),
        dateOfBirth: new Date(Date.UTC(1988 + (index % 10), (index * 3) % 12, 1 + (index % 27))),
        emergencyContact: {
          name: EMERGENCY_NAMES[index % EMERGENCY_NAMES.length],
          relationship: RELATIONSHIPS[index % RELATIONSHIPS.length],
          phone: `+1 (555) 019-${2000 + index}`,
        },
        archivedAt: null,
        createdBy: admin._id,
        updatedBy: admin._id,
      };
    };

    const employeeDocs: Awaited<ReturnType<typeof Employee.insertMany>> = [];
    for (let index = 0; index < EMPLOYEES.length; index += 1) {
      const input = EMPLOYEES[index];
      if (input.manager) continue;
      const doc = await Employee.create(createEmployeeDoc(input, index));
      employeeDocs.push(doc);
      byEmployeeId.set(input.employeeId, doc);
    }
    for (let index = 0; index < EMPLOYEES.length; index += 1) {
      const input = EMPLOYEES[index];
      if (!input.manager) continue;
      const manager = byEmployeeId.get(input.manager);
      const payload = createEmployeeDoc(input, index);
      payload.manager = manager?._id ?? null;
      const doc = await Employee.create(payload);
      employeeDocs.push(doc);
      byEmployeeId.set(input.employeeId, doc);
    }
    const emp = (employeeId: string) => {
      const doc = byEmployeeId.get(employeeId);
      if (!doc) throw new Error(`Unknown employee ${employeeId}`);
      return doc;
    };

    // Department heads
    for (const [name, , headEmployeeId] of DEPARTMENTS) {
      await Department.updateOne(
        { _id: departmentByName.get(name)!._id },
        { $set: { head: emp(headEmployeeId)._id } },
      );
    }

    /* ------------------------- Demo user accounts -------------------------- */
    const demoUsers = new Map<string, { id: string; name: string; role: Role }>();
    demoUsers.set("admin", { id: String(admin._id), name: admin.name, role: "admin" });

    for (const input of EMPLOYEES) {
      if (!input.role || !input.email || !input.password) continue;
      const employee = emp(input.employeeId);
      const user = await User.create({
        name: `${input.firstName} ${input.lastName}`,
        email: input.email,
        role: input.role,
        employee: employee._id,
        passwordHash: await bcrypt.hash(input.password, 10),
        isActive: true,
        lastLoginAt: new Date(now.getTime() - 3600000),
      });
      demoUsers.set(input.role, { id: String(user._id), name: user.name, role: input.role });
    }
    const managerUser = demoUsers.get("manager")!;
    const hrUser = demoUsers.get("hr")!;
    const employeeUser = demoUsers.get("employee")!;

    /* ----------------------------- Leave data ------------------------------ */
    interface SeedLeave {
      employee: string;
      type: "annual" | "sick" | "casual" | "unpaid" | "parental" | "other";
      start: number;
      end: number;
      reason: string;
      status: "pending" | "approved" | "rejected" | "withdrawn";
      reviewer?: { id: string; name: string; role: Role };
      note?: string;
      createdDaysAgo: number;
    }

    const LEAVES: SeedLeave[] = [
      { employee: "EMP-0002", type: "annual", start: -21, end: -20, reason: "Family trip out of town", status: "approved", reviewer: managerUser, note: "Approved. Enjoy the trip.", createdDaysAgo: 30 },
      { employee: "EMP-0002", type: "annual", start: 14, end: 16, reason: "Autumn break with family", status: "approved", reviewer: managerUser, note: "Approved, please hand over open tickets.", createdDaysAgo: 6 },
      { employee: "EMP-0002", type: "casual", start: 20, end: 21, reason: "Personal errand and moving day", status: "pending", createdDaysAgo: 1 },
      { employee: "EMP-0003", type: "annual", start: 10, end: 12, reason: "Family wedding in Lisbon", status: "pending", createdDaysAgo: 2 },
      { employee: "EMP-0004", type: "sick", start: 2, end: 3, reason: "Recovering from flu", status: "pending", createdDaysAgo: 0 },
      { employee: "EMP-0007", type: "casual", start: 7, end: 7, reason: "Personal appointment", status: "pending", createdDaysAgo: 1 },
      { employee: "EMP-0006", type: "annual", start: 21, end: 25, reason: "Year-end vacation", status: "approved", reviewer: managerUser, note: "Approved.", createdDaysAgo: 8 },
      { employee: "EMP-0005", type: "casual", start: -10, end: -10, reason: "Apartment inspection", status: "approved", reviewer: managerUser, note: "Approved.", createdDaysAgo: 14 },
      { employee: "EMP-0009", type: "annual", start: 5, end: 7, reason: "Family visit", status: "pending", createdDaysAgo: 1 },
      { employee: "EMP-0012", type: "annual", start: 15, end: 19, reason: "Holiday with family", status: "pending", createdDaysAgo: 3 },
      { employee: "EMP-0012", type: "sick", start: -7, end: -7, reason: "Migraine", status: "approved", reviewer: hrUser, note: "Get well soon.", createdDaysAgo: 9 },
      { employee: "EMP-0018", type: "annual", start: 9, end: 11, reason: "Long weekend trip", status: "pending", createdDaysAgo: 2 },
      { employee: "EMP-0018", type: "unpaid", start: -2, end: -1, reason: "Personal matters", status: "rejected", reviewer: hrUser, note: "Please reschedule: quarter-end coverage is required.", createdDaysAgo: 7 },
      { employee: "EMP-0023", type: "annual", start: 30, end: 34, reason: "Visiting family abroad", status: "approved", reviewer: hrUser, note: "Approved.", createdDaysAgo: 10 },
      { employee: "EMP-0027", type: "sick", start: 1, end: 1, reason: "Dental procedure", status: "pending", createdDaysAgo: 0 },
      { employee: "EMP-0019", type: "annual", start: -14, end: -12, reason: "Short break", status: "withdrawn", createdDaysAgo: 18 },
      { employee: "EMP-0022", type: "parental", start: 40, end: 49, reason: "Parental leave", status: "approved", reviewer: hrUser, note: "Congratulations! Approved.", createdDaysAgo: 5 },
    ];

    const leaveDocs = [];
    const approvedLeaveDates = new Map<string, Set<string>>();
    for (const leave of LEAVES) {
      const startDate = dayOffset(leave.start);
      const endDate = dayOffset(leave.end);
      const employee = emp(leave.employee);
      const doc = await LeaveRequest.create({
        employee: employee._id,
        type: leave.type,
        startDate,
        endDate,
        days: inclusiveDays(startDate, endDate),
        reason: leave.reason,
        status: leave.status,
        reviewer: leave.reviewer?.id ?? null,
        reviewedAt: leave.reviewer ? dateAtNoon(-leave.createdDaysAgo + 1) : null,
        decisionNote: leave.note ?? "",
        withdrawnAt: leave.status === "withdrawn" ? dateAtNoon(-leave.createdDaysAgo + 2) : null,
        createdBy: employeeUser.id,
        createdAt: dateAtNoon(-leave.createdDaysAgo),
        updatedAt: dateAtNoon(-leave.createdDaysAgo),
      });
      leaveDocs.push(doc);
      if (leave.status === "approved") {
        const key = String(employee._id);
        if (!approvedLeaveDates.has(key)) approvedLeaveDates.set(key, new Set());
        for (let offset = leave.start; offset <= leave.end; offset += 1) {
          approvedLeaveDates.get(key)!.add(dayOffset(offset));
        }
      }
    }

    /* ----------------------------- Attendance ------------------------------ */
    const rng = mulberry32(20261224);
    const attendanceDocs: Record<string, unknown>[] = [];
    const isWeekend = (date: Date) => date.getDay() === 0 || date.getDay() === 6;

    const makeTimes = (offset: number, index: number, date: Date) => {
      const base = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 8, 50 + ((index * 7) % 45), 0, 0);
      return base;
    };

    // Past 16 calendar days (weekdays only), excluding approved leave days.
    for (let offset = -16; offset <= -1; offset += 1) {
      const date = dateAtNoon(offset);
      if (isWeekend(date)) continue;
      const dateStr = localDateString(date);

      EMPLOYEES.forEach((input, index) => {
        const employee = emp(input.employeeId);
        if (approvedLeaveDates.get(String(employee._id))?.has(dateStr)) return;
        const roll = rng();
        if (roll < 0.035) {
          attendanceDocs.push({
            employee: employee._id,
            date: dateStr,
            clockIn: null,
            clockOut: null,
            status: "absent",
            notes: "Unplanned absence (demo data)",
            createdBy: hrUser.id,
            updatedBy: hrUser.id,
          });
          return;
        }
        const remote = roll > 0.9;
        const clockIn = makeTimes(offset, index, date);
        const clockOut = new Date(clockIn.getTime() + (8 * 60 + Math.round(rng() * 70)) * 60000);
        const late = !remote && clockIn.getHours() * 60 + clockIn.getMinutes() > 9 * 60 + 15;
        attendanceDocs.push({
          employee: employee._id,
          date: dateStr,
          clockIn,
          clockOut,
          status: remote ? "remote" : late ? "late" : "present",
          notes: remote ? "Working from home (demo data)" : "",
          createdBy: employeeUser.id,
          updatedBy: employeeUser.id,
        });
      });
    }

    // Today: some employees have already clocked in; Maya and Ethan have not (so the demo can clock in).
    const todayParticipants = [3, 4, 5, 6, 8, 9, 12, 13, 17, 18, 22, 23, 27, 28, 29];
    const incompleteToday = new Set([5, 27]); // Jonas Weber and Owen Fletcher are still clocked in.
    for (const index of todayParticipants) {
      const input = EMPLOYEES[index];
      const employee = emp(input.employeeId);
      const standardStart = now.getHours() >= 10;
      const clockIn = standardStart
        ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), 8, 50 + ((index * 7) % 45), 0, 0)
        : new Date(now.getTime() - (35 + ((index * 3) % 40)) * 60000);
      const candidateOut = new Date(clockIn.getTime() + (8 * 60 + ((index * 11) % 50)) * 60000);
      const hasClockOut = !incompleteToday.has(index) && candidateOut.getTime() <= now.getTime();
      const remote = index === 27;
      const late = !remote && clockIn.getHours() * 60 + clockIn.getMinutes() > 9 * 60 + 15;
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      attendanceDocs.push({
        employee: employee._id,
        date: localDateString(date),
        clockIn,
        clockOut: hasClockOut ? candidateOut : null,
        status: remote ? "remote" : late ? "late" : "present",
        notes: remote ? "Working from home (demo data)" : "",
        createdBy: employeeUser.id,
        updatedBy: employeeUser.id,
      });
    }

    // One historical correction so the correction history is visible.
    const tomas = emp("EMP-0010");
    const correctedDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 12, 0, 0);
    let correctedDateStr = localDateString(correctedDate);
    while (isWeekend(new Date(correctedDate))) {
      correctedDate.setDate(correctedDate.getDate() - 1);
      correctedDateStr = localDateString(correctedDate);
    }
    const existingTomas = attendanceDocs.find(
      (record) => String(record.employee) === String(tomas._id) && record.date === correctedDateStr,
    );
    const originalIn = new Date(correctedDate.getFullYear(), correctedDate.getMonth(), correctedDate.getDate(), 9, 32, 0);
    const originalOut = new Date(correctedDate.getFullYear(), correctedDate.getMonth(), correctedDate.getDate(), 17, 5, 0);
    const fixedIn = new Date(correctedDate.getFullYear(), correctedDate.getMonth(), correctedDate.getDate(), 8, 58, 0);
    if (existingTomas) {
      existingTomas.clockIn = fixedIn;
      existingTomas.clockOut = originalOut;
      existingTomas.status = "present";
      existingTomas.corrections = [
        {
          changedBy: hrUser.id,
          changedAt: dateAtNoon(-2),
          reason: "Badge reader was offline; verified with the team lead.",
          before: { clockIn: originalIn, clockOut: originalOut, status: "late" },
          after: { clockIn: fixedIn, clockOut: originalOut, status: "present" },
        },
      ];
    }

    await Attendance.insertMany(attendanceDocs);

    /* ------------------------ Review cycles and reviews -------------------- */
    const year = now.getFullYear();
    const currentCycle = await ReviewCycle.create({
      name: `Annual Performance Review ${year}`,
      description: "Year-end review of goals, results and development areas.",
      startDate: `${year}-11-01`,
      endDate: `${year + 1}-01-31`,
      status: "active",
      createdBy: hrUser.id,
    });
    const midCycle = await ReviewCycle.create({
      name: `Mid-Year Check-in ${year}`,
      description: "Lightweight mid-year progress conversation.",
      startDate: `${year}-05-01`,
      endDate: `${year}-07-31`,
      status: "closed",
      createdBy: hrUser.id,
    });

    interface SeedReview {
      cycle: Types.ObjectId;
      employee: Types.ObjectId;
      reviewer: string;
      status: "draft" | "submitted" | "acknowledged" | "completed";
      rating: number | null;
      goals: { title: string; description: string; rating: number | null }[];
      strengths: string;
      areas: string;
      comments: string;
      daysAgo: number;
    }

    const reviewTemplates: SeedReview[] = [
      {
        cycle: currentCycle._id,
        employee: emp("EMP-0002")._id,
        reviewer: managerUser.id,
        status: "submitted",
        rating: 4,
        goals: [
          { title: "Ship the billing service migration", description: "Complete the migration with zero downtime.", rating: 4 },
          { title: "Improve API test coverage", description: "Raise coverage for core endpoints above 85%.", rating: 4 },
          { title: "Mentor a junior engineer", description: "Weekly pairing sessions with the new hire.", rating: 3 },
        ],
        strengths: "Ethan delivers reliably and communicates blockers early. His work on the billing migration reduced incident volume.",
        areas: "Delegate more of the day-to-day code reviews so senior engineers can focus on design.",
        comments: "Strong year overall. Keep building mentoring habits.",
        daysAgo: 2,
      },
      {
        cycle: currentCycle._id,
        employee: emp("EMP-0003")._id,
        reviewer: managerUser.id,
        status: "acknowledged",
        rating: 5,
        goals: [
          { title: "Lead the reporting redesign", description: "Deliver the new reporting pipeline.", rating: 5 },
          { title: "Set the frontend architecture", description: "Document standards for the team.", rating: 4 },
        ],
        strengths: "Olivia is a technical leader. She raises the quality bar for the whole team.",
        areas: "Share roadmap context with stakeholders earlier in the quarter.",
        comments: "Outstanding year. Consider a senior tech lead track.",
        daysAgo: 5,
      },
      {
        cycle: currentCycle._id,
        employee: emp("EMP-0004")._id,
        reviewer: managerUser.id,
        status: "draft",
        rating: null,
        goals: [
          { title: "Onboard onto the payments module", description: "Own two features end to end.", rating: null },
          { title: "Improve release checklist", description: "Cut regression bugs by half.", rating: null },
        ],
        strengths: "",
        areas: "",
        comments: "",
        daysAgo: 1,
      },
      {
        cycle: currentCycle._id,
        employee: emp("EMP-0007")._id,
        reviewer: managerUser.id,
        status: "draft",
        rating: null,
        goals: [{ title: "Complete probation goals", description: "Finish onboarding milestones.", rating: null }],
        strengths: "",
        areas: "",
        comments: "",
        daysAgo: 0,
      },
      {
        cycle: currentCycle._id,
        employee: emp("EMP-0009")._id,
        reviewer: hrUser.id,
        status: "submitted",
        rating: 4,
        goals: [
          { title: "Run the hiring pipeline for 6 roles", description: "Fill roles within 45 days on average.", rating: 4 },
          { title: "Refresh onboarding materials", description: "Update the handbook and checklists.", rating: 4 },
        ],
        strengths: "Sara keeps candidates informed and improved our time-to-hire.",
        areas: "Build a stronger relationship with hiring managers in Sales.",
        comments: "Solid year. Thank you.",
        daysAgo: 3,
      },
      {
        cycle: currentCycle._id,
        employee: emp("EMP-0012")._id,
        reviewer: hrUser.id,
        status: "completed",
        rating: 4,
        goals: [{ title: "Close monthly books on time", description: "All months closed by day 5.", rating: 4 }],
        strengths: "Grace is precise and dependable with month-end close.",
        areas: "Document recurring journal entries for backup coverage.",
        comments: "Great year.",
        daysAgo: 8,
      },
      {
        cycle: midCycle._id,
        employee: emp("EMP-0002")._id,
        reviewer: managerUser.id,
        status: "completed",
        rating: 4,
        goals: [{ title: "Billing migration halfway milestone", description: "Migrate 50% of invoices.", rating: 4 }],
        strengths: "On track with the migration plan.",
        areas: "Keep estimates conservative.",
        comments: "Good progress at mid-year.",
        daysAgo: 150,
      },
      {
        cycle: midCycle._id,
        employee: emp("EMP-0003")._id,
        reviewer: managerUser.id,
        status: "completed",
        rating: 5,
        goals: [{ title: "Reporting architecture proposal", description: "Get sign-off from stakeholders.", rating: 5 }],
        strengths: "Excellent proposal and stakeholder communication.",
        areas: "None at this time.",
        comments: "Outstanding first half.",
        daysAgo: 150,
      },
    ];

    for (const template of reviewTemplates) {
      const submittedAt = ["submitted", "acknowledged", "completed"].includes(template.status)
        ? dateAtNoon(-template.daysAgo)
        : null;
      const acknowledgedAt = template.status === "acknowledged" || (template.status === "completed" && template.cycle === currentCycle._id)
        ? dateAtNoon(-Math.max(0, template.daysAgo - 2))
        : null;
      await PerformanceReview.create({
        cycle: template.cycle,
        employee: template.employee,
        reviewer: template.reviewer,
        goals: template.goals,
        overallRating: template.rating,
        strengths: template.strengths,
        areasForImprovement: template.areas,
        comments: template.comments,
        status: template.status,
        submittedAt,
        acknowledgedAt,
        createdBy: template.reviewer === hrUser.id ? hrUser.id : managerUser.id,
        createdAt: dateAtNoon(-template.daysAgo - 1),
        updatedAt: dateAtNoon(-template.daysAgo),
      });
    }

    /* ------------------------------- Payroll ------------------------------- */
    const payrollDocs: Record<string, unknown>[] = [];
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    for (const monthBack of [2, 1]) {
      const periodDate = new Date(now.getFullYear(), now.getMonth() - monthBack, 1);
      const periodYear = periodDate.getFullYear();
      const periodMonth = periodDate.getMonth();
      const lastDay = new Date(periodYear, periodMonth + 1, 0).getDate();
      const periodStart = `${periodYear}-${String(periodMonth + 1).padStart(2, "0")}-01`;
      const periodEnd = `${periodYear}-${String(periodMonth + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      const payDate = periodEnd;

      EMPLOYEES.forEach((input, index) => {
        if (input.hireDaysAgo < monthBack * 30) return; // Not employed yet for this period.
        const grossPay = roundMoney(input.monthlySalary + (index % 4) * 75);
        const deductions = [
          { label: "Health insurance", amount: 220 + (index % 3) * 15 },
          { label: "Retirement plan", amount: roundMoney(Math.round(grossPay * 0.05)) },
          { label: "Other deductions", amount: 60 },
        ];
        const totalDeductions = roundMoney(deductions.reduce((sum, item) => sum + item.amount, 0));
        payrollDocs.push({
          employee: emp(input.employeeId)._id,
          periodStart,
          periodEnd,
          payDate,
          grossPay,
          deductions,
          totalDeductions,
          netPay: roundMoney(grossPay - totalDeductions),
          currency: "USD",
          notes: `Regular monthly payroll for ${monthNames[periodMonth]} ${periodYear} (demo data)`,
          createdBy: hrUser.id,
          updatedBy: hrUser.id,
        });
      });
    }
    await PayrollRecord.insertMany(payrollDocs);

    /* ------------------------ Documents and announcements ------------------ */
    await DocumentModel.insertMany([
      {
        title: "Employee handbook 2026",
        description: "Company policies, code of conduct and benefits overview.",
        category: "policy",
        employee: null,
        allowedRoles: ["admin", "hr", "manager", "employee"],
        issueDate: `${year}-01-15`,
        expiryDate: null,
        file: null,
        uploadedBy: hrUser.id,
      },
      {
        title: "Employment contract – Ethan Walker",
        description: "Signed employment contract and role description.",
        category: "contract",
        employee: emp("EMP-0002")._id,
        allowedRoles: ["admin", "hr", "manager", "employee"],
        issueDate: dayOffset(-620),
        expiryDate: null,
        file: null,
        uploadedBy: hrUser.id,
      },
      {
        title: "ID verification copy – Olivia Chen",
        description: "Right-to-work verification record. HR and administrators only.",
        category: "identity",
        employee: emp("EMP-0003")._id,
        allowedRoles: ["admin", "hr"],
        issueDate: dayOffset(-880),
        expiryDate: null,
        file: null,
        uploadedBy: hrUser.id,
      },
      {
        title: "Offer letter – Mei Lin",
        description: "Countersigned offer letter for the Software Engineer role.",
        category: "offer_letter",
        employee: emp("EMP-0007")._id,
        allowedRoles: ["admin", "hr", "manager"],
        issueDate: dayOffset(-50),
        expiryDate: null,
        file: null,
        uploadedBy: hrUser.id,
      },
      {
        title: "Professional certification – Grace Kimani",
        description: "Management accounting certificate.",
        category: "certificate",
        employee: emp("EMP-0012")._id,
        allowedRoles: ["admin", "hr", "employee"],
        issueDate: dayOffset(-400),
        expiryDate: dayOffset(400),
        file: null,
        uploadedBy: hrUser.id,
      },
      {
        title: "Remote work policy",
        description: "Guidelines for hybrid and remote work arrangements.",
        category: "policy",
        employee: null,
        allowedRoles: ["admin", "hr", "manager", "employee"],
        issueDate: `${year}-03-01`,
        expiryDate: null,
        file: null,
        uploadedBy: hrUser.id,
      },
      {
        title: "Performance review summary – Ethan Walker",
        description: "Signed summary from the previous review cycle.",
        category: "review",
        employee: emp("EMP-0002")._id,
        allowedRoles: ["admin", "hr", "manager", "employee"],
        issueDate: dayOffset(-150),
        expiryDate: null,
        file: null,
        uploadedBy: managerUser.id,
      },
    ]);

    await Announcement.insertMany([
      {
        title: "Office closed for the winter holidays",
        body: "The office will be closed for the winter holidays. Operations will run on a reduced schedule. Please submit any planned leave requests at least two weeks in advance so managers can plan coverage.",
        audienceRoles: ["admin", "hr", "manager", "employee"],
        priority: "high",
        pinned: true,
        publishAt: dateAtNoon(-3),
        expiresAt: dateAtNoon(21),
        isActive: true,
        author: hrUser.id,
      },
      {
        title: "Benefits open enrollment is now open",
        body: "Open enrollment for health and retirement benefits runs for the next three weeks. Review your current selections in the benefits portal and submit changes before the deadline. Contact the HR team if you need help.",
        audienceRoles: ["admin", "hr", "manager", "employee"],
        priority: "normal",
        pinned: false,
        publishAt: dateAtNoon(-6),
        expiresAt: null,
        isActive: true,
        author: hrUser.id,
      },
      {
        title: `Annual performance review cycle is open`,
        body: `The ${year} annual review cycle is now open. Review your goals with your manager and complete your self-assessment before the end of the cycle. Managers should submit review drafts ahead of the calibration meeting.`,
        audienceRoles: ["admin", "hr", "manager", "employee"],
        priority: "normal",
        pinned: false,
        publishAt: dateAtNoon(-9),
        expiresAt: null,
        isActive: true,
        author: hrUser.id,
      },
      {
        title: "Managers: submit review drafts by the 15th",
        body: "Please submit all review drafts for your direct reports before the 15th so HR can prepare calibration. Use the Performance page to track which reviews are still in draft.",
        audienceRoles: ["admin", "hr", "manager"],
        priority: "normal",
        pinned: false,
        publishAt: dateAtNoon(-2),
        expiresAt: null,
        isActive: true,
        author: hrUser.id,
      },
    ]);

    /* ------------------------------ Audit history -------------------------- */
    await AuditLog.insertMany([
      {
        actor: admin._id,
        actorName: admin.name,
        actorRole: "admin",
        action: "user.create_admin",
        entityType: "user",
        entityId: admin._id,
        summary: `${admin.name} created the administrator account`,
        metadata: null,
        createdAt: dateAtNoon(-60),
      },
      {
        actor: hrUser.id,
        actorName: hrUser.name,
        actorRole: "hr",
        action: "employee.create",
        entityType: "employee",
        entityId: emp("EMP-0007")._id,
        summary: `${hrUser.name} added Mei Lin (EMP-0007)`,
        metadata: { employeeId: String(emp("EMP-0007")._id) },
        createdAt: dateAtNoon(-45),
      },
      {
        actor: hrUser.id,
        actorName: hrUser.name,
        actorRole: "hr",
        action: "document.create",
        entityType: "document",
        entityId: null,
        summary: `${hrUser.name} added the document "Employment contract – Ethan Walker"`,
        metadata: { employeeId: String(emp("EMP-0002")._id) },
        createdAt: dateAtNoon(-12),
      },
      {
        actor: hrUser.id,
        actorName: hrUser.name,
        actorRole: "hr",
        action: "payroll.create",
        entityType: "payroll",
        entityId: null,
        summary: `${hrUser.name} added a payroll record for Ethan Walker`,
        metadata: { employeeId: String(emp("EMP-0002")._id) },
        createdAt: dateAtNoon(-11),
      },
      {
        actor: hrUser.id,
        actorName: hrUser.name,
        actorRole: "hr",
        action: "employee.update",
        entityType: "employee",
        entityId: emp("EMP-0007")._id,
        summary: `${hrUser.name} updated Mei Lin (jobTitle, manager)`,
        metadata: { employeeId: String(emp("EMP-0007")._id), fields: ["jobTitle", "manager"] },
        createdAt: dateAtNoon(-8),
      },
      {
        actor: hrUser.id,
        actorName: hrUser.name,
        actorRole: "hr",
        action: "announcement.create",
        entityType: "announcement",
        entityId: null,
        summary: `${hrUser.name} published the announcement "Benefits open enrollment is now open"`,
        metadata: null,
        createdAt: dateAtNoon(-6),
      },
      {
        actor: employeeUser.id,
        actorName: employeeUser.name,
        actorRole: "employee",
        action: "leave.create",
        entityType: "leave",
        entityId: leaveDocs[1]?._id ?? null,
        summary: `${employeeUser.name} requested 3 day(s) of annual leave`,
        metadata: { employeeId: String(emp("EMP-0002")._id) },
        createdAt: dateAtNoon(-6),
      },
      {
        actor: managerUser.id,
        actorName: managerUser.name,
        actorRole: "manager",
        action: "leave.approve",
        entityType: "leave",
        entityId: leaveDocs[1]?._id ?? null,
        summary: `${managerUser.name} approved Ethan Walker's annual leave`,
        metadata: { employeeId: String(emp("EMP-0002")._id), decision: "approved" },
        createdAt: dateAtNoon(-5),
      },
      {
        actor: managerUser.id,
        actorName: managerUser.name,
        actorRole: "manager",
        action: "leave.approve",
        entityType: "leave",
        entityId: leaveDocs[0]?._id ?? null,
        summary: `${managerUser.name} approved Ethan Walker's annual leave (past trip)`,
        metadata: { employeeId: String(emp("EMP-0002")._id), decision: "approved" },
        createdAt: dateAtNoon(-29),
      },
      {
        actor: hrUser.id,
        actorName: hrUser.name,
        actorRole: "hr",
        action: "attendance.correct",
        entityType: "attendance",
        entityId: null,
        summary: `${hrUser.name} corrected attendance for Tomas Novak: badge reader was offline`,
        metadata: { employeeId: String(emp("EMP-0010")._id) },
        createdAt: dateAtNoon(-2),
      },
      {
        actor: managerUser.id,
        actorName: managerUser.name,
        actorRole: "manager",
        action: "review.submit",
        entityType: "review",
        entityId: null,
        summary: `${managerUser.name} submitted a performance review for Ethan Walker`,
        metadata: { employeeId: String(emp("EMP-0002")._id) },
        createdAt: dateAtNoon(-2),
      },
      {
        actor: employeeUser.id,
        actorName: employeeUser.name,
        actorRole: "employee",
        action: "leave.create",
        entityType: "leave",
        entityId: leaveDocs[2]?._id ?? null,
        summary: `${employeeUser.name} requested 2 day(s) of casual leave`,
        metadata: { employeeId: String(emp("EMP-0002")._id) },
        createdAt: dateAtNoon(-1),
      },
      {
        actor: employeeUser.id,
        actorName: employeeUser.name,
        actorRole: "employee",
        action: "leave.create",
        entityType: "leave",
        entityId: leaveDocs[3]?._id ?? null,
        summary: `Olivia Chen requested 3 day(s) of annual leave`,
        metadata: { employeeId: String(emp("EMP-0003")._id) },
        createdAt: dateAtNoon(-2),
      },
    ]);

    /* ------------------------------ Summary -------------------------------- */
    console.log("[seed] Done. Demo data created:");
    console.log(`  - ${departmentDocs.length} departments, ${jobTitleDocs.length} job titles`);
    console.log(`  - ${EMPLOYEES.length} employees, ${demoUsers.size} user accounts`);
    console.log(`  - ${leaveDocs.length} leave requests, ${attendanceDocs.length} attendance records`);
    console.log(`  - ${reviewTemplates.length} performance reviews in 2 cycles`);
    console.log(`  - ${payrollDocs.length} payroll records, 7 documents, 4 announcements`);
    console.log("\n[seed] Demo sign-in accounts (email / password):");
    console.log(`  Admin:    ${adminEmail} / ${adminPassword}`);
    console.log(`  HR:       hr@example.com / Hr@12345`);
    console.log(`  Manager:  manager@example.com / Manager@12345  (Maya Rodriguez, Engineering) `);
    console.log(`  Employee: employee@example.com / Employee@12345  (Ethan Walker, Engineering)`);
    console.log("\n[seed] Change these passwords before using the system with real data.");

    await recordAudit({
      actor: { id: String(admin._id), name: admin.name, role: "admin" },
      action: "system.seed",
      entityType: "system",
      summary: "Demo data was seeded into the database",
    });
  } finally {
    await disconnectDb();
  }
}

seed().catch((error) => {
  console.error("[seed] Failed:", error);
  process.exit(1);
});
