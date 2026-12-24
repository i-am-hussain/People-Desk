import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import {
  PASSWORD,
  createTestContext,
  daysFromNow,
  destroyTestContext,
  login,
  type TestContext,
} from "./helpers.js";
import { AuditLog } from "../src/models/AuditLog.js";

let ctx: TestContext;
let noraId = "";

function newEmployeePayload(overrides: Record<string, unknown> = {}) {
  return {
    employeeId: "EMP-100",
    firstName: "Nora",
    lastName: "New",
    email: "nora.new@example.com",
    phone: "+1 555 010 0100",
    address: "50 Market Street, Springfield",
    department: ctx.departments.engineering.id,
    jobTitle: ctx.jobTitles.engineer.id,
    manager: ctx.employees.manager.id,
    employmentStatus: "active",
    hireDate: daysFromNow(-30),
    dateOfBirth: "1992-04-12",
    emergencyContact: { name: "Pat New", relationship: "Parent", phone: "+1 555 019 0100" },
    ...overrides,
  };
}

beforeAll(async () => {
  ctx = await createTestContext();
});

afterAll(async () => {
  await destroyTestContext(ctx);
});

describe("Employee CRUD", () => {
  it("requires authentication", async () => {
    const response = await request(ctx.app).get("/api/employees");
    expect(response.status).toBe(401);
  });

  it("lets HR create an employee with full details", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);
    const response = await hr.post("/api/employees").send(newEmployeePayload());

    expect(response.status).toBe(201);
    expect(response.body.data.employeeId).toBe("EMP-100");
    expect(response.body.data.fullName).toBe("Nora New");
    expect(response.body.data.phone).toBe("+1 555 010 0100");
    expect(response.body.data.emergencyContact.name).toBe("Pat New");
    expect(response.body.data.manager.fullName).toBe("Morgan Manager");
    expect(response.body.data.department.name).toBe("Engineering");
    expect(response.body.data.hireDate).toBe(daysFromNow(-30));
    noraId = response.body.data.id;
  });

  it("prevents duplicate employee IDs and duplicate emails", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);

    const duplicateId = await hr.post("/api/employees").send(
      newEmployeePayload({ employeeId: "EMP-100", email: "other.person@example.com" }),
    );
    expect(duplicateId.status).toBe(409);
    expect(duplicateId.body.error.code).toBe("DUPLICATE_EMPLOYEE_ID");

    const duplicateIdCasing = await hr.post("/api/employees").send(
      newEmployeePayload({ employeeId: "emp-100", email: "other.person@example.com" }),
    );
    expect(duplicateIdCasing.status).toBe(409);
    expect(duplicateIdCasing.body.error.code).toBe("DUPLICATE_EMPLOYEE_ID");

    const duplicateEmail = await hr.post("/api/employees").send(
      newEmployeePayload({ employeeId: "EMP-101", email: "NORA.NEW@example.com" }),
    );
    expect(duplicateEmail.status).toBe(409);
    expect(duplicateEmail.body.error.code).toBe("DUPLICATE_EMAIL");
  });

  it("validates employee input on the server", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);

    const badEmail = await hr.post("/api/employees").send(
      newEmployeePayload({ employeeId: "EMP-102", email: "not-an-email" }),
    );
    expect(badEmail.status).toBe(422);
    expect(badEmail.body.error.details.map((item: { path: string }) => item.path)).toContain("email");

    const futureHire = await hr.post("/api/employees").send(
      newEmployeePayload({ employeeId: "EMP-103", email: "future@example.com", hireDate: daysFromNow(5) }),
    );
    expect(futureHire.status).toBe(422);

    const impossibleDate = await hr.post("/api/employees").send(
      newEmployeePayload({ employeeId: "EMP-104", email: "impossible@example.com", hireDate: "2024-02-31" }),
    );
    expect(impossibleDate.status).toBe(422);

    const unknownDepartment = await hr.post("/api/employees").send(
      newEmployeePayload({
        employeeId: "EMP-105",
        email: "nodept@example.com",
        department: "64b000000000000000000000",
      }),
    );
    expect(unknownDepartment.status).toBe(422);

    const missingFields = await hr.post("/api/employees").send({ firstName: "Only" });
    expect(missingFields.status).toBe(422);
  });

  it("lists employees with pagination, search, filters and sorting", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);

    const page1 = await hr.get("/api/employees").query({ page: 1, limit: 2, sort: "name", order: "asc" });
    expect(page1.status).toBe(200);
    expect(page1.body.meta.total).toBe(7);
    expect(page1.body.meta.totalPages).toBe(4);
    expect(page1.body.data).toHaveLength(2);
    // Sorted by last name: Engineer (Elliot), Engineer (Erin), Hr, Manager, New, Salesman, Seller.
    expect(page1.body.data[0].lastName).toBe("Engineer");
    expect(page1.body.data[0].firstName).toBe("Elliot");

    const page4 = await hr.get("/api/employees").query({ page: 4, limit: 2, sort: "name", order: "asc" });
    expect(page4.body.data).toHaveLength(1);
    expect(page4.body.data[0].lastName).toBe("Seller");

    const search = await hr.get("/api/employees").query({ search: "nora" });
    expect(search.body.meta.total).toBe(1);
    expect(search.body.data[0].employeeId).toBe("EMP-100");

    const byId = await hr.get("/api/employees").query({ search: "emp-eng2" });
    expect(byId.body.data[0].fullName).toBe("Erin Engineer");

    const filtered = await hr.get("/api/employees").query({ department: ctx.departments.engineering.id });
    expect(filtered.body.meta.total).toBeGreaterThanOrEqual(3);
    expect(
      filtered.body.data.every(
        (row: { department: { id: string } }) => row.department.id === ctx.departments.engineering.id,
      ),
    ).toBe(true);

    const sortedDesc = await hr.get("/api/employees").query({ sort: "employeeId", order: "desc", limit: 1 });
    expect(sortedDesc.body.data[0].employeeId).toBe("EMP-SALMGR");

    const invalidQuery = await hr.get("/api/employees").query({ sort: "passwordHash" });
    expect(invalidQuery.status).toBe(422);
  });

  it("shows only basic directory fields to employees", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);
    const list = await employee.get("/api/employees");
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(7);
    for (const row of list.body.data) {
      expect(row).not.toHaveProperty("phone");
      expect(row).not.toHaveProperty("address");
      expect(row).not.toHaveProperty("dateOfBirth");
      expect(row).not.toHaveProperty("emergencyContact");
    }
  });

  it("enforces profile access for employees, managers and HR", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);
    const employee2 = await login(ctx.app, ctx.users.employee2.email);
    const manager = await login(ctx.app, ctx.users.manager.email);

    // Own record: full details.
    const own = await employee.get(`/api/employees/${ctx.employees.eng1.id}`);
    expect(own.status).toBe(200);
    expect(own.body.data.phone).toBe("+1 555 010 0003");
    expect(own.body.data.emergencyContact.name).toBe("Riley Engineer");

    // Another employee's record by URL: forbidden.
    const other = await employee.get(`/api/employees/${ctx.employees.eng2.id}`);
    expect(other.status).toBe(403);
    expect(other.body.error.code).toBe("FORBIDDEN");

    const anotherTeam = await employee.get(`/api/employees/${ctx.employees.sales1.id}`);
    expect(anotherTeam.status).toBe(403);

    // Managers: direct reports only.
    const report = await manager.get(`/api/employees/${ctx.employees.eng1.id}`);
    expect(report.status).toBe(200);
    expect(report.body.data.phone).toBe("+1 555 010 0003");

    const notReport = await manager.get(`/api/employees/${ctx.employees.sales1.id}`);
    expect(notReport.status).toBe(403);

    const managerList = await manager.get("/api/employees");
    expect(managerList.body.meta.total).toBe(3); // eng1, eng2, nora (all report to Morgan)
    expect(managerList.body.data.every((row: { manager: unknown }) => row)).toBe(true);
    // Team list hides private fields; the detail page shows them to the manager.
    expect(managerList.body.data[0]).not.toHaveProperty("phone");

    // HR sees everything, including private fields.
    const hr = await login(ctx.app, ctx.users.hr.email);
    const hrView = await hr.get(`/api/employees/${ctx.employees.sales1.id}`);
    expect(hrView.status).toBe(200);
    expect(hrView.body.data.phone).toBe("+1 555 010 0006");

    // A missing employee is a 404.
    const missing = await hr.get("/api/employees/64b000000000000000000000");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");
  });

  it("restricts employee updates to permitted roles and fields", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);
    const employee2 = await login(ctx.app, ctx.users.employee2.email);
    const manager = await login(ctx.app, ctx.users.manager.email);
    const hr = await login(ctx.app, ctx.users.hr.email);

    // Self-service contact update works.
    const selfUpdate = await employee.patch(`/api/employees/${ctx.employees.eng1.id}`).send({
      phone: "+1 555 010 9999",
      address: "1 New Road, Springfield",
      emergencyContact: { name: "Riley Engineer", relationship: "Sibling", phone: "+1 555 019 9999" },
    });
    expect(selfUpdate.status).toBe(200);
    expect(selfUpdate.body.data.phone).toBe("+1 555 010 9999");
    expect(selfUpdate.body.data.emergencyContact.phone).toBe("+1 555 019 9999");

    // Self-service cannot change employment fields.
    const escalate = await employee
      .patch(`/api/employees/${ctx.employees.eng1.id}`)
      .send({ employmentStatus: "terminated" });
    expect(escalate.status).toBe(403);
    expect(escalate.body.error.code).toBe("SELF_UPDATE_FIELDS");

    const changeJob = await employee
      .patch(`/api/employees/${ctx.employees.eng1.id}`)
      .send({ jobTitle: ctx.jobTitles.salesRep.id, phone: "+1 555 010 9999" });
    expect(changeJob.status).toBe(403);

    // Cannot edit somebody else's record.
    const editOther = await employee2
      .patch(`/api/employees/${ctx.employees.eng1.id}`)
      .send({ phone: "+1 555 010 1111" });
    expect(editOther.status).toBe(403);

    // Managers cannot edit team records (only view them).
    const managerEdit = await manager
      .patch(`/api/employees/${ctx.employees.eng1.id}`)
      .send({ phone: "+1 555 010 2222" });
    expect(managerEdit.status).toBe(403);

    // Employees and managers cannot create employees.
    const employeeCreate = await employee.post("/api/employees").send(newEmployeePayload({ employeeId: "EMP-900", email: "x@example.com" }));
    expect(employeeCreate.status).toBe(403);
    const managerCreate = await manager.post("/api/employees").send(newEmployeePayload({ employeeId: "EMP-901", email: "y@example.com" }));
    expect(managerCreate.status).toBe(403);

    // HR can change employment details and the change is audited.
    const hrUpdate = await hr
      .patch(`/api/employees/${noraId}`)
      .send({ jobTitle: ctx.jobTitles.salesRep.id, employmentStatus: "probation", manager: null });
    expect(hrUpdate.status).toBe(200);
    expect(hrUpdate.body.data.jobTitle.title).toBe("Sales Representative");
    expect(hrUpdate.body.data.employmentStatus).toBe("probation");
    expect(hrUpdate.body.data.manager).toBeNull();

    const audit = await AuditLog.findOne({ action: "employee.update", entityId: noraId }).lean();
    expect(audit).not.toBeNull();
    expect(audit?.actorName).toBe("Harper Hr");
    expect((audit?.metadata as { fields?: string[] }).fields).toEqual(
      expect.arrayContaining(["jobTitle", "employmentStatus", "manager"]),
    );

    // Duplicate email on update is blocked.
    const duplicate = await hr.patch(`/api/employees/${noraId}`).send({ email: ctx.employees.eng1.email });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("DUPLICATE_EMAIL");
  });

  it("blocks circular reporting lines", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);
    const circular = await hr
      .patch(`/api/employees/${ctx.employees.manager.id}`)
      .send({ manager: ctx.employees.eng1.id });
    expect(circular.status).toBe(422);
    expect(circular.body.error.message).toMatch(/cannot report to one of their own reports/i);

    const selfManager = await hr
      .patch(`/api/employees/${ctx.employees.eng1.id}`)
      .send({ manager: ctx.employees.eng1.id });
    expect(selfManager.status).toBe(422);
  });

  it("archives and restores employees, and deactivates linked accounts", async () => {
    const admin = await login(ctx.app, ctx.users.admin.email);
    const hr = await login(ctx.app, ctx.users.hr.email);

    const created = await hr.post("/api/employees").send(
      newEmployeePayload({ employeeId: "EMP-200", email: "archivable@example.com", firstName: "Archie", lastName: "Vable" }),
    );
    expect(created.status).toBe(201);
    const employeeId = created.body.data.id as string;

    const account = await admin.post("/api/users").send({
      name: "Archie Vable",
      email: "archie.login@example.com",
      password: "ArchiePass123",
      role: "employee",
      employee: employeeId,
    });
    expect(account.status).toBe(201);

    const linkedAgent = await login(ctx.app, "archie.login@example.com", "ArchiePass123");
    expect((await linkedAgent.get("/api/auth/me")).status).toBe(200);

    const archived = await hr.post(`/api/employees/${employeeId}/archive`).send({});
    expect(archived.status).toBe(200);
    expect(archived.body.data.archivedAt).toBeTruthy();
    expect(archived.body.data.employmentStatus).toBe("terminated");

    // Linked account is deactivated and its session is revoked.
    const blocked = await linkedAgent.get("/api/auth/me");
    expect(blocked.status).toBe(401);
    expect(["ACCOUNT_DISABLED", "SESSION_REVOKED", "INVALID_SESSION"]).toContain(blocked.body.error.code);

    const relogin = await request(ctx.app)
      .post("/api/auth/login")
      .send({ email: "archie.login@example.com", password: "ArchiePass123" });
    expect(relogin.status).toBe(401);
    expect(relogin.body.error.code).toBe("ACCOUNT_DISABLED");

    // Hidden from the default list, visible with archived=true.
    const defaultList = await hr.get("/api/employees").query({ search: "Archie" });
    expect(defaultList.body.meta.total).toBe(0);
    const archivedList = await hr.get("/api/employees").query({ search: "Archie", archived: "true" });
    expect(archivedList.body.meta.total).toBe(1);

    // Cannot archive twice.
    const again = await hr.post(`/api/employees/${employeeId}/archive`).send({});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ALREADY_ARCHIVED");

    // Restore makes the record active again.
    const restored = await hr.post(`/api/employees/${employeeId}/restore`).send({});
    expect(restored.status).toBe(200);
    expect(restored.body.data.archivedAt).toBeNull();
    expect(restored.body.data.employmentStatus).toBe("active");

    const archiveAudit = await AuditLog.findOne({ action: "employee.archive", entityId: employeeId }).lean();
    expect(archiveAudit).not.toBeNull();

    // Employee accounts cannot archive or restore.
    const employee = await login(ctx.app, ctx.users.employee.email);
    expect((await employee.post(`/api/employees/${employeeId}/archive`).send({})).status).toBe(403);
    expect((await employee.post(`/api/employees/${employeeId}/restore`).send({})).status).toBe(403);
  });

  it("only lets administrators create user accounts", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);
    const response = await hr.post("/api/users").send({
      name: "Should Fail",
      email: "should.fail@example.com",
      password: "Password123",
      role: "employee",
    });
    expect(response.status).toBe(403);
  });
});
