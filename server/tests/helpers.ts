import bcrypt from "bcryptjs";
import request from "supertest";
import type { Express } from "express";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Types } from "mongoose";
import type { Role } from "@ems/shared";
import { connectDb, disconnectDb } from "../src/config/db.js";
import { createApp } from "../src/app.js";
import { Department } from "../src/models/Department.js";
import { JobTitle } from "../src/models/JobTitle.js";
import { Employee } from "../src/models/Employee.js";
import { User } from "../src/models/User.js";
import { Attendance } from "../src/models/Attendance.js";
import { LeaveRequest } from "../src/models/LeaveRequest.js";
import { PerformanceReview, ReviewCycle } from "../src/models/Review.js";
import { PayrollRecord } from "../src/models/PayrollRecord.js";
import { DocumentModel } from "../src/models/Document.js";
import { Announcement } from "../src/models/Announcement.js";
import { AuditLog } from "../src/models/AuditLog.js";

export const PASSWORD = "TestPass123";

export interface TestContext {
  app: Express;
  mongod: MongoMemoryServer;
  departments: Record<string, { id: string; name: string }>;
  jobTitles: Record<string, { id: string; title: string }>;
  employees: Record<string, TestEmployee>;
  users: Record<string, TestUser & { password: string }>;
}

export interface TestEmployee {
  id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface TestUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  employeeId: string | null;
}

export async function clearCollections(): Promise<void> {
  await Promise.all([
    User.deleteMany({}),
    Employee.deleteMany({}),
    Department.deleteMany({}),
    JobTitle.deleteMany({}),
    Attendance.deleteMany({}),
    LeaveRequest.deleteMany({}),
    PerformanceReview.deleteMany({}),
    ReviewCycle.deleteMany({}),
    PayrollRecord.deleteMany({}),
    DocumentModel.deleteMany({}),
    Announcement.deleteMany({}),
    AuditLog.deleteMany({}),
  ]);
}

/**
 * Start an isolated in-memory MongoDB, build the app and create a realistic
 * set of people:
 *
 *   admin      (no employee record)
 *   hr         -> HR Manager (EMP-HR)
 *   manager    -> Engineering Manager (EMP-MGR)    manages EMP-ENG1, EMP-ENG2
 *   employee   -> Engineer (EMP-ENG1)
 *   employee2  -> Engineer (EMP-ENG2)  (different login, same manager)
 *   employee3  -> Sales Rep (EMP-SALES1) reports to Sales Manager (no login)
 */
export async function createTestContext(): Promise<TestContext> {
  const mongod = await MongoMemoryServer.create();
  await connectDb(mongod.getUri("ems_test"));
  const app = createApp();

  await clearCollections();

  const engineering = await Department.create({ name: "Engineering", description: "Builds the product" });
  const humanResources = await Department.create({ name: "Human Resources", description: "People team" });
  const sales = await Department.create({ name: "Sales", description: "Sells the product" });

  const engineer = await JobTitle.create({ title: "Software Engineer" });
  const engManager = await JobTitle.create({ title: "Engineering Manager" });
  const hrManager = await JobTitle.create({ title: "HR Manager" });
  const salesManager = await JobTitle.create({ title: "Sales Manager" });
  const salesRep = await JobTitle.create({ title: "Sales Representative" });

  const today = new Date();
  const hireDate = new Date(Date.UTC(today.getUTCFullYear() - 2, 0, 15));

  const managerEmployee = await Employee.create({
    employeeId: "EMP-MGR",
    firstName: "Morgan",
    lastName: "Manager",
    email: "morgan.manager@example.com",
    phone: "+1 555 010 0001",
    department: engineering._id,
    jobTitle: engManager._id,
    hireDate,
  });
  const hrEmployee = await Employee.create({
    employeeId: "EMP-HR",
    firstName: "Harper",
    lastName: "Hr",
    email: "harper.hr@example.com",
    phone: "+1 555 010 0002",
    department: humanResources._id,
    jobTitle: hrManager._id,
    hireDate,
  });
  const eng1 = await Employee.create({
    employeeId: "EMP-ENG1",
    firstName: "Elliot",
    lastName: "Engineer",
    email: "elliot.engineer@example.com",
    phone: "+1 555 010 0003",
    department: engineering._id,
    jobTitle: engineer._id,
    manager: managerEmployee._id,
    hireDate,
    emergencyContact: { name: "Riley Engineer", relationship: "Sibling", phone: "+1 555 019 0003" },
  });
  const eng2 = await Employee.create({
    employeeId: "EMP-ENG2",
    firstName: "Erin",
    lastName: "Engineer",
    email: "erin.engineer@example.com",
    phone: "+1 555 010 0004",
    department: engineering._id,
    jobTitle: engineer._id,
    manager: managerEmployee._id,
    hireDate,
  });
  const salesManagerEmployee = await Employee.create({
    employeeId: "EMP-SALMGR",
    firstName: "Skyler",
    lastName: "Salesman",
    email: "skyler.sales@example.com",
    phone: "+1 555 010 0005",
    department: sales._id,
    jobTitle: salesManager._id,
    hireDate,
  });
  const sales1 = await Employee.create({
    employeeId: "EMP-SALES1",
    firstName: "Sasha",
    lastName: "Seller",
    email: "sasha.seller@example.com",
    phone: "+1 555 010 0006",
    department: sales._id,
    jobTitle: salesRep._id,
    manager: salesManagerEmployee._id,
    hireDate,
  });

  const passwordHash = await bcrypt.hash(PASSWORD, 4);

  const admin = await User.create({ name: "Ada Admin", email: "admin@test.example", role: "admin", passwordHash });
  const hr = await User.create({
    name: "Harper Hr",
    email: "hr@test.example",
    role: "hr",
    passwordHash,
    employee: hrEmployee._id,
  });
  const manager = await User.create({
    name: "Morgan Manager",
    email: "manager@test.example",
    role: "manager",
    passwordHash,
    employee: managerEmployee._id,
  });
  const employee = await User.create({
    name: "Elliot Engineer",
    email: "employee@test.example",
    role: "employee",
    passwordHash,
    employee: eng1._id,
  });
  const employee2 = await User.create({
    name: "Erin Engineer",
    email: "employee2@test.example",
    role: "employee",
    passwordHash,
    employee: eng2._id,
  });

  return {
    app,
    mongod,
    departments: {
      engineering: { id: String(engineering._id), name: "Engineering" },
      hr: { id: String(humanResources._id), name: "Human Resources" },
      sales: { id: String(sales._id), name: "Sales" },
    },
    jobTitles: {
      engineer: { id: String(engineer._id), title: "Software Engineer" },
      engManager: { id: String(engManager._id), title: "Engineering Manager" },
      hrManager: { id: String(hrManager._id), title: "HR Manager" },
      salesRep: { id: String(salesRep._id), title: "Sales Representative" },
    },
    employees: {
      manager: {
        id: String(managerEmployee._id),
        employeeId: "EMP-MGR",
        firstName: "Morgan",
        lastName: "Manager",
        email: "morgan.manager@example.com",
      },
      hr: {
        id: String(hrEmployee._id),
        employeeId: "EMP-HR",
        firstName: "Harper",
        lastName: "Hr",
        email: "harper.hr@example.com",
      },
      eng1: {
        id: String(eng1._id),
        employeeId: "EMP-ENG1",
        firstName: "Elliot",
        lastName: "Engineer",
        email: "elliot.engineer@example.com",
      },
      eng2: {
        id: String(eng2._id),
        employeeId: "EMP-ENG2",
        firstName: "Erin",
        lastName: "Engineer",
        email: "erin.engineer@example.com",
      },
      salesManager: {
        id: String(salesManagerEmployee._id),
        employeeId: "EMP-SALMGR",
        firstName: "Skyler",
        lastName: "Salesman",
        email: "skyler.sales@example.com",
      },
      sales1: {
        id: String(sales1._id),
        employeeId: "EMP-SALES1",
        firstName: "Sasha",
        lastName: "Seller",
        email: "sasha.seller@example.com",
      },
    },
    users: {
      admin: { id: String(admin._id), email: "admin@test.example", name: "Ada Admin", role: "admin", employeeId: null, password: PASSWORD },
      hr: { id: String(hr._id), email: "hr@test.example", name: "Harper Hr", role: "hr", employeeId: String(hrEmployee._id), password: PASSWORD },
      manager: { id: String(manager._id), email: "manager@test.example", name: "Morgan Manager", role: "manager", employeeId: String(managerEmployee._id), password: PASSWORD },
      employee: { id: String(employee._id), email: "employee@test.example", name: "Elliot Engineer", role: "employee", employeeId: String(eng1._id), password: PASSWORD },
      employee2: { id: String(employee2._id), email: "employee2@test.example", name: "Erin Engineer", role: "employee", employeeId: String(eng2._id), password: PASSWORD },
    },
  };
}

export async function destroyTestContext(context: TestContext): Promise<void> {
  await disconnectDb();
  await context.mongod.stop();
}

/** A supertest agent that keeps cookies, so it behaves like one browser session. */
export type Agent = ReturnType<typeof request.agent>;

export async function login(app: Express, email: string, password = PASSWORD): Promise<Agent> {
  const agent = request.agent(app);
  const response = await agent.post("/api/auth/login").send({ email, password });
  if (response.status !== 200) {
    throw new Error(`Login failed for ${email}: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return agent;
}

export function daysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export const oid = () => new Types.ObjectId().toString();
