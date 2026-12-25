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

beforeAll(async () => {
  ctx = await createTestContext();
});

afterAll(async () => {
  await destroyTestContext(ctx);
});

describe("Attendance", () => {
  let employeeAttendanceId = "";
  let manualAttendanceId = "";
  let manualDate = "";

  it("lets an employee clock in and out once per day and flags incomplete entries", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);

    const clockIn = await employee.post("/api/attendance/clock-in").send({});
    expect(clockIn.status).toBe(201);
    expect(clockIn.body.data.clockIn).toBeTruthy();
    expect(clockIn.body.data.clockOut).toBeNull();
    expect(clockIn.body.data.isIncomplete).toBe(true);
    expect(["present", "late"]).toContain(clockIn.body.data.status);
    employeeAttendanceId = clockIn.body.data.id;

    const secondClockIn = await employee.post("/api/attendance/clock-in").send({});
    expect(secondClockIn.status).toBe(409);
    expect(secondClockIn.body.error.code).toBe("ALREADY_CLOCKED_IN");

    const clockOut = await employee.post("/api/attendance/clock-out").send({});
    expect(clockOut.status).toBe(200);
    expect(clockOut.body.data.clockOut).toBeTruthy();
    expect(clockOut.body.data.isIncomplete).toBe(false);

    const secondClockOut = await employee.post("/api/attendance/clock-out").send({});
    expect(secondClockOut.status).toBe(409);
    expect(secondClockOut.body.error.code).toBe("ALREADY_CLOCKED_OUT");

    // Cannot clock out without clocking in.
    const employee2 = await login(ctx.app, ctx.users.employee2.email);
    const noOpen = await employee2.post("/api/attendance/clock-out").send({});
    expect(noOpen.status).toBe(409);
    expect(noOpen.body.error.code).toBe("NO_OPEN_ATTENDANCE");
  });

  it("lets HR add a manual record and blocks duplicates", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);
    const employee2 = await login(ctx.app, ctx.users.employee2.email);
    manualDate = daysFromNow(-1);

    const created = await hr.post("/api/attendance/manual").send({
      employee: ctx.employees.eng2.id,
      date: manualDate,
      clockIn: `${manualDate}T09:00`,
      clockOut: `${manualDate}T17:00`,
      status: "present",
      notes: "Badge system was down",
    });
    expect(created.status).toBe(201);
    expect(created.body.data.employee.id).toBe(ctx.employees.eng2.id);
    expect(created.body.data.isIncomplete).toBe(false);
    manualAttendanceId = created.body.data.id;

    const duplicate = await hr.post("/api/attendance/manual").send({
      employee: ctx.employees.eng2.id,
      date: manualDate,
      clockIn: `${manualDate}T09:00`,
      status: "present",
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("ATTENDANCE_EXISTS");

    const future = await hr.post("/api/attendance/manual").send({
      employee: ctx.employees.eng2.id,
      date: daysFromNow(2),
      clockIn: `${daysFromNow(2)}T09:00`,
      status: "present",
    });
    expect(future.status).toBe(422);

    // Absent records do not need times.
    const absent = await hr.post("/api/attendance/manual").send({
      employee: ctx.employees.eng2.id,
      date: daysFromNow(-2),
      status: "absent",
      notes: "Unplanned absence",
    });
    expect(absent.status).toBe(201);
    expect(absent.body.data.clockIn).toBeNull();

    // Employees cannot add manual records.
    const forbidden = await employee2.post("/api/attendance/manual").send({
      employee: ctx.employees.eng2.id,
      date: daysFromNow(-3),
      clockIn: `${daysFromNow(-3)}T09:00`,
      status: "present",
    });
    expect(forbidden.status).toBe(403);

    // Employee2 can see their own records.
    const ownList = await employee2.get("/api/attendance").query({ from: daysFromNow(-3), to: daysFromNow(0) });
    expect(ownList.status).toBe(200);
    expect(ownList.body.meta.total).toBe(2);
  });

  it("lets HR correct a record with a reason and keeps the history", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);
    const manager = await login(ctx.app, ctx.users.manager.email);

    const corrected = await hr.patch(`/api/attendance/${manualAttendanceId}`).send({
      clockIn: `${manualDate}T09:20`,
      clockOut: `${manualDate}T17:00`,
      status: "late",
      reason: "Corrected from the paper sign-in sheet",
    });
    expect(corrected.status).toBe(200);
    expect(corrected.body.data.status).toBe("late");
    expect(corrected.body.data.corrections).toHaveLength(1);
    expect(corrected.body.data.corrections[0].reason).toBe("Corrected from the paper sign-in sheet");
    expect(corrected.body.data.corrections[0].changedBy.name).toBe("Harper Hr");
    expect(corrected.body.data.corrections[0].before.status).toBe("present");
    expect(corrected.body.data.corrections[0].after.status).toBe("late");

    const noChanges = await hr.patch(`/api/attendance/${manualAttendanceId}`).send({
      clockIn: `${manualDate}T09:20`,
      clockOut: `${manualDate}T17:00`,
      status: "late",
      reason: "Nothing actually changed",
    });
    expect(noChanges.status).toBe(400);
    expect(noChanges.body.error.code).toBe("NO_CHANGES");

    const missingReason = await hr.patch(`/api/attendance/${manualAttendanceId}`).send({
      status: "present",
      reason: "",
    });
    expect(missingReason.status).toBe(422);

    const badOrder = await hr.patch(`/api/attendance/${manualAttendanceId}`).send({
      clockIn: `${manualDate}T18:00`,
      clockOut: `${manualDate}T09:00`,
      reason: "Clock-out before clock-in",
    });
    expect(badOrder.status).toBe(422);

    const managerAttempt = await manager.patch(`/api/attendance/${manualAttendanceId}`).send({
      status: "present",
      reason: "Managers should not be able to do this",
    });
    expect(managerAttempt.status).toBe(403);

    const audit = await AuditLog.findOne({ action: "attendance.correct", entityId: manualAttendanceId }).lean();
    expect(audit).not.toBeNull();
  });

  it("scopes attendance lists by role", async () => {
    const employee2 = await login(ctx.app, ctx.users.employee2.email);
    const manager = await login(ctx.app, ctx.users.manager.email);
    const hr = await login(ctx.app, ctx.users.hr.email);

    const poke = await employee2.get("/api/attendance").query({ employee: ctx.employees.eng1.id });
    expect(poke.status).toBe(403);

    const employeeOwn = await employee2.get("/api/attendance");
    expect(employeeOwn.body.data.every((row: { employee: { id: string } }) => row.employee.id === ctx.employees.eng2.id)).toBe(true);

    const managerList = await manager.get("/api/attendance").query({ limit: 100 });
    expect(managerList.status).toBe(200);
    const allowed = [ctx.employees.eng1.id, ctx.employees.eng2.id, ctx.employees.manager.id];
    expect(managerList.body.data.length).toBeGreaterThan(0);
    expect(managerList.body.data.every((row: { employee: { id: string } }) => allowed.includes(row.employee.id))).toBe(true);

    const managerOut = await manager.get("/api/attendance").query({ employee: ctx.employees.sales1.id });
    expect(managerOut.status).toBe(403);

    const hrIncomplete = await hr.get("/api/attendance").query({ incomplete: "true" });
    expect(hrIncomplete.status).toBe(200);
    expect(hrIncomplete.body.data.every((row: { isIncomplete: boolean }) => row.isIncomplete)).toBe(true);

    // Unknown attendance ID returns 404 from the correction endpoint only for HR.
    const missing = await hr.patch("/api/attendance/64b000000000000000000000").send({
      status: "present",
      reason: "Missing record",
    });
    expect(missing.status).toBe(404);

    void employeeAttendanceId;
  });
});

describe("Payroll recordkeeping", () => {
  let engPayrollId = "";
  let salesPayrollId = "";

  it("lets HR create a payroll record and calculates net pay", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);

    const created = await hr.post("/api/payroll").send({
      employee: ctx.employees.eng1.id,
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
      payDate: "2026-01-31",
      grossPay: 5000,
      deductions: [
        { label: "Health insurance", amount: 200 },
        { label: "Retirement plan", amount: 100 },
      ],
      currency: "usd",
      notes: "January payroll",
    });
    expect(created.status).toBe(201);
    expect(created.body.data.grossPay).toBe(5000);
    expect(created.body.data.totalDeductions).toBe(300);
    expect(created.body.data.netPay).toBe(4700);
    expect(created.body.data.currency).toBe("USD");
    expect(created.body.data.employee.id).toBe(ctx.employees.eng1.id);
    engPayrollId = created.body.data.id;

    const sales = await hr.post("/api/payroll").send({
      employee: ctx.employees.sales1.id,
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
      payDate: "2026-01-31",
      grossPay: 4000,
      deductions: [],
      currency: "USD",
    });
    expect(sales.status).toBe(201);
    salesPayrollId = sales.body.data.id;
  });

  it("rejects duplicates and invalid amounts", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);
    const base = {
      employee: ctx.employees.eng1.id,
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
      payDate: "2026-01-31",
      grossPay: 5000,
      deductions: [],
      currency: "USD",
    };

    const duplicate = await hr.post("/api/payroll").send(base);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("PAYROLL_EXISTS");

    const tooMuch = await hr.post("/api/payroll").send({
      ...base,
      periodStart: "2026-02-01",
      periodEnd: "2026-02-28",
      payDate: "2026-02-28",
      grossPay: 100,
      deductions: [{ label: "Loan repayment", amount: 500 }],
    });
    expect(tooMuch.status).toBe(422);

    const negative = await hr.post("/api/payroll").send({
      ...base,
      periodStart: "2026-03-01",
      periodEnd: "2026-03-31",
      payDate: "2026-03-31",
      grossPay: -10,
    });
    expect(negative.status).toBe(422);

    const badPeriod = await hr.post("/api/payroll").send({
      ...base,
      periodStart: "2026-04-30",
      periodEnd: "2026-04-01",
      payDate: "2026-04-30",
    });
    expect(badPeriod.status).toBe(422);
  });

  it("restricts payroll to HR, administrators and the employee concerned", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);
    const employee2 = await login(ctx.app, ctx.users.employee2.email);
    const manager = await login(ctx.app, ctx.users.manager.email);
    const admin = await login(ctx.app, ctx.users.admin.email);

    // Employee sees only their own records.
    const ownList = await employee.get("/api/payroll");
    expect(ownList.status).toBe(200);
    expect(ownList.body.meta.total).toBe(1);
    expect(ownList.body.data[0].employee.id).toBe(ctx.employees.eng1.id);

    // Another employee's record cannot be read by URL or filter.
    const otherRecord = await employee.get(`/api/payroll/${salesPayrollId}`);
    expect(otherRecord.status).toBe(403);
    const otherFilter = await employee.get("/api/payroll").query({ employee: ctx.employees.sales1.id });
    expect(otherFilter.status).toBe(403);
    expect((await employee2.get("/api/payroll")).body.meta.total).toBe(0);

    // Managers have no payroll access at all.
    const managerList = await manager.get("/api/payroll");
    expect(managerList.status).toBe(403);
    const managerRecord = await manager.get(`/api/payroll/${engPayrollId}`);
    expect(managerRecord.status).toBe(403);

    // Employees cannot create, edit or delete payroll records.
    expect(
      (
        await employee.post("/api/payroll").send({
          employee: ctx.employees.eng1.id,
          periodStart: "2026-05-01",
          periodEnd: "2026-05-31",
          payDate: "2026-05-31",
          grossPay: 1,
          currency: "USD",
        })
      ).status,
    ).toBe(403);
    expect((await employee.patch(`/api/payroll/${engPayrollId}`).send({ grossPay: 1 })).status).toBe(403);
    expect((await employee.delete(`/api/payroll/${engPayrollId}`)).status).toBe(403);

    // Managers cannot create payroll either.
    expect(
      (
        await manager.post("/api/payroll").send({
          employee: ctx.employees.eng1.id,
          periodStart: "2026-05-01",
          periodEnd: "2026-05-31",
          payDate: "2026-05-31",
          grossPay: 1,
          currency: "USD",
        })
      ).status,
    ).toBe(403);

    // HR and administrators can read and update every record.
    expect((await admin.get(`/api/payroll/${engPayrollId}`)).status).toBe(200);
    const hr = await login(ctx.app, ctx.users.hr.email);
    const updated = await hr.patch(`/api/payroll/${engPayrollId}`).send({ grossPay: 5200, deductions: [{ label: "Health insurance", amount: 200 }] });
    expect(updated.status).toBe(200);
    expect(updated.body.data.netPay).toBe(5000);
    expect((await hr.get("/api/payroll")).body.meta.total).toBe(2);

    const deleted = await hr.delete(`/api/payroll/${salesPayrollId}`);
    expect(deleted.status).toBe(200);
    expect((await hr.get(`/api/payroll/${salesPayrollId}`)).status).toBe(404);
  });
});

describe("Performance reviews", () => {
  let cycleId = "";
  let submittedReviewId = "";

  it("lets HR create a review cycle and a submitted review", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);

    const cycle = await hr.post("/api/review-cycles").send({
      name: "Annual Review 2026",
      description: "Year-end review",
      startDate: "2026-11-01",
      endDate: "2027-01-31",
      status: "active",
    });
    expect(cycle.status).toBe(201);
    cycleId = cycle.body.data.id;

    const review = await hr.post("/api/reviews").send({
      cycle: cycleId,
      employee: ctx.employees.eng1.id,
      reviewer: ctx.users.manager.id,
      goals: [
        { title: "Ship the billing migration", description: "Zero downtime", rating: 4 },
        { title: "Mentor a junior engineer", description: "", rating: 3 },
      ],
      overallRating: 4,
      strengths: "Reliable delivery",
      areasForImprovement: "Delegate more",
      comments: "Strong year",
      status: "submitted",
    });
    expect(review.status).toBe(201);
    expect(review.body.data.status).toBe("submitted");
    expect(review.body.data.reviewer.id).toBe(ctx.users.manager.id);
    expect(review.body.data.goals).toHaveLength(2);
    submittedReviewId = review.body.data.id;

    const duplicate = await hr.post("/api/reviews").send({
      cycle: cycleId,
      employee: ctx.employees.eng1.id,
      reviewer: ctx.users.manager.id,
      goals: [],
      status: "draft",
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("REVIEW_EXISTS");
  });

  it("lets managers create reviews only for direct reports, with themselves as reviewer", async () => {
    const manager = await login(ctx.app, ctx.users.manager.email);

    const forReport = await manager.post("/api/reviews").send({
      cycle: cycleId,
      employee: ctx.employees.eng2.id,
      reviewer: ctx.users.hr.id, // ignored: the server forces the manager as reviewer
      goals: [{ title: "Onboard onto payments", description: "", rating: null }],
      status: "draft",
    });
    expect(forReport.status).toBe(201);
    expect(forReport.body.data.reviewer.id).toBe(ctx.users.manager.id);
    expect(forReport.body.data.status).toBe("draft");

    const forOutsider = await manager.post("/api/reviews").send({
      cycle: cycleId,
      employee: ctx.employees.sales1.id,
      goals: [],
      status: "draft",
    });
    expect(forOutsider.status).toBe(403);

    // Employees cannot create reviews.
    const employee = await login(ctx.app, ctx.users.employee.email);
    const byEmployee = await employee.post("/api/reviews").send({
      cycle: cycleId,
      employee: ctx.employees.eng1.id,
      goals: [],
      status: "submitted",
    });
    expect(byEmployee.status).toBe(403);
  });

  it("keeps drafts private and limits visibility to the employee and authorised roles", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);
    const employee2 = await login(ctx.app, ctx.users.employee2.email);
    const manager = await login(ctx.app, ctx.users.manager.email);
    const hr = await login(ctx.app, ctx.users.hr.email);

    // Employee sees their own submitted review and can read it.
    const ownList = await employee.get("/api/reviews");
    expect(ownList.status).toBe(200);
    expect(ownList.body.meta.total).toBe(1);
    expect(ownList.body.data[0].id).toBe(submittedReviewId);

    const ownView = await employee.get(`/api/reviews/${submittedReviewId}`);
    expect(ownView.status).toBe(200);

    // Another employee sees nothing and gets 403 by URL.
    const otherList = await employee2.get("/api/reviews");
    expect(otherList.body.meta.total).toBe(0);
    expect((await employee2.get(`/api/reviews/${submittedReviewId}`)).status).toBe(403);

    // Manager sees the reviews they are the reviewer of: the HR-created one and their own draft.
    const managerList = await manager.get("/api/reviews");
    expect(managerList.body.meta.total).toBe(2);
    const draft = managerList.body.data.find((row: { status: string }) => row.status === "draft") as { id: string };
    expect(draft).toBeTruthy();

    // Employee2 cannot see the draft review written about them yet.
    const draftForEmployee = await employee2.get(`/api/reviews/${draft.id}`);
    expect(draftForEmployee.status).toBe(403);

    // Employee2 cannot see the review HR wrote about Elliot.
    expect((await employee2.get(`/api/reviews/${submittedReviewId}`)).status).toBe(403);

    // HR sees all reviews.
    const hrList = await hr.get("/api/reviews");
    expect(hrList.body.meta.total).toBe(2);
  });

  it("handles acknowledgement, locking and completion", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);
    const employee2 = await login(ctx.app, ctx.users.employee2.email);
    const manager = await login(ctx.app, ctx.users.manager.email);

    // The employee can only acknowledge a submitted review.
    const editAttempt = await employee.patch(`/api/reviews/${submittedReviewId}`).send({ comments: "I disagree" });
    expect(editAttempt.status).toBe(403);
    expect(editAttempt.body.error.code).toBe("ACKNOWLEDGE_ONLY");

    const acknowledged = await employee.patch(`/api/reviews/${submittedReviewId}`).send({ status: "acknowledged" });
    expect(acknowledged.status).toBe(200);
    expect(acknowledged.body.data.status).toBe("acknowledged");
    expect(acknowledged.body.data.acknowledgedAt).toBeTruthy();

    // Acknowledged reviews are locked for the reviewer.
    const reviewerEdit = await manager.patch(`/api/reviews/${submittedReviewId}`).send({ comments: "Edited later" });
    expect(reviewerEdit.status).toBe(409);
    expect(reviewerEdit.body.error.code).toBe("REVIEW_LOCKED");

    // A second acknowledgement is rejected.
    const again = await employee.patch(`/api/reviews/${submittedReviewId}`).send({ status: "acknowledged" });
    expect(again.status).toBe(409);

    // Draft -> submit -> acknowledge -> complete for employee2.
    const managerList = await manager.get("/api/reviews").query({ status: "draft" });
    const draftId = managerList.body.data[0].id as string;

    const submitted = await manager.patch(`/api/reviews/${draftId}`).send({ status: "submitted", overallRating: 3 });
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.status).toBe("submitted");
    expect(submitted.body.data.submittedAt).toBeTruthy();

    const ack2 = await employee2.patch(`/api/reviews/${draftId}`).send({ status: "acknowledged" });
    expect(ack2.status).toBe(200);

    const completed = await manager.patch(`/api/reviews/${draftId}`).send({ status: "completed" });
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe("completed");

    // Employees cannot delete reviews; HR can.
    const employeeAgent = await login(ctx.app, ctx.users.employee.email);
    expect((await employeeAgent.delete(`/api/reviews/${draftId}`)).status).toBe(403);
    const hr = await login(ctx.app, ctx.users.hr.email);
    const deleted = await hr.delete(`/api/reviews/${draftId}`);
    expect(deleted.status).toBe(200);
  });

  it("blocks new reviews in a closed cycle and protects cycles with reviews", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);

    const closed = await hr.patch(`/api/review-cycles/${cycleId}`).send({ status: "closed" });
    expect(closed.status).toBe(200);

    const blocked = await hr.post("/api/reviews").send({
      cycle: cycleId,
      employee: ctx.employees.sales1.id,
      reviewer: ctx.users.hr.id,
      goals: [],
      status: "draft",
    });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("CYCLE_CLOSED");

    const deleteCycle = await hr.delete(`/api/review-cycles/${cycleId}`);
    expect(deleteCycle.status).toBe(409);
    expect(deleteCycle.body.error.code).toBe("CYCLE_HAS_REVIEWS");

    // Managers cannot manage cycles.
    const manager = await login(ctx.app, ctx.users.manager.email);
    expect(
      (
        await manager.post("/api/review-cycles").send({
          name: "Manager cycle",
          startDate: "2026-01-01",
          endDate: "2026-02-01",
        })
      ).status,
    ).toBe(403);
  });
});

describe("Documents and announcements", () => {
  let allRolesDocId = "";
  let managerDocId = "";

  it("lets HR upload a document with a file and validates file type and size", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);

    const created = await hr
      .post("/api/documents")
      .field("title", "Employee handbook 2026")
      .field("description", "Policies and benefits")
      .field("category", "policy")
      .field("allowedRoles", JSON.stringify(["admin", "hr", "manager", "employee"]))
      .field("issueDate", "2026-01-15")
      .field("expiryDate", "")
      .attach("file", Buffer.from("%PDF-1.4 demo file content"), {
        filename: "handbook.pdf",
        contentType: "application/pdf",
      });
    expect(created.status).toBe(201);
    expect(created.body.data.title).toBe("Employee handbook 2026");
    expect(created.body.data.file.originalName).toBe("handbook.pdf");
    expect(created.body.data.allowedRoles).toEqual(["admin", "hr", "manager", "employee"]);
    expect(created.body.data.employee).toBeNull();
    allRolesDocId = created.body.data.id;

    const wrongType = await hr
      .post("/api/documents")
      .field("title", "Bad file")
      .field("category", "other")
      .field("allowedRoles", JSON.stringify(["admin"]))
      .attach("file", Buffer.from("MZ executable"), {
        filename: "setup.exe",
        contentType: "application/x-msdownload",
      });
    expect(wrongType.status).toBe(400);
    expect(wrongType.body.error.code).toBe("INVALID_FILE_TYPE");

    const mismatchedExtension = await hr
      .post("/api/documents")
      .field("title", "Misleading file name")
      .field("category", "other")
      .field("allowedRoles", JSON.stringify(["admin"]))
      .attach("file", Buffer.from("%PDF-1.4 test"), {
        filename: "invoice.exe",
        contentType: "application/pdf",
      });
    expect(mismatchedExtension.status).toBe(400);
    expect(mismatchedExtension.body.error.code).toBe("INVALID_FILE_TYPE");

    // MAX_UPLOAD_MB is 1 in tests.
    const tooBig = await hr
      .post("/api/documents")
      .field("title", "Too big")
      .field("category", "other")
      .field("allowedRoles", JSON.stringify(["admin"]))
      .attach("file", Buffer.alloc(1024 * 1024 + 10, 1), {
        filename: "big.pdf",
        contentType: "application/pdf",
      });
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error.code).toBe("FILE_TOO_LARGE");

    const missingRoles = await hr
      .post("/api/documents")
      .field("title", "No audience")
      .field("category", "other")
      .field("allowedRoles", JSON.stringify([]));
    expect(missingRoles.status).toBe(422);

    // Create a document visible only to managers and HR, linked to Elliot.
    const managerDoc = await hr.post("/api/documents").send({
      title: "Manager briefing",
      category: "policy",
      employee: ctx.employees.eng1.id,
      allowedRoles: ["admin", "hr", "manager"],
    });
    expect(managerDoc.status).toBe(201);
    managerDocId = managerDoc.body.data.id;

    // Employees cannot add documents.
    const employee = await login(ctx.app, ctx.users.employee.email);
    const forbidden = await employee.post("/api/documents").send({
      title: "Self uploaded",
      category: "other",
      allowedRoles: ["employee"],
    });
    expect(forbidden.status).toBe(403);
  });

  it("applies role-based visibility and protects downloads", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);
    const employee2 = await login(ctx.app, ctx.users.employee2.email);
    const manager = await login(ctx.app, ctx.users.manager.email);

    // Everyone sees the all-roles handbook and can download it.
    const employeeList = await employee.get("/api/documents");
    expect(employeeList.status).toBe(200);
    const ids = employeeList.body.data.map((row: { id: string }) => row.id);
    expect(ids).toContain(allRolesDocId);
    // Elliot is the owner of the manager briefing, so he can see it.
    expect(ids).toContain(managerDocId);

    const download = await employee.get(`/api/documents/${allRolesDocId}/download`);
    expect(download.status).toBe(200);
    expect(download.headers["content-disposition"]).toMatch(/handbook\.pdf/);
    expect(download.body.toString()).toBe("%PDF-1.4 demo file content");

    // Erin is not the owner and not a manager: she cannot see the manager briefing.
    const erinList = await employee2.get("/api/documents");
    const erinIds = erinList.body.data.map((row: { id: string }) => row.id);
    expect(erinIds).toContain(allRolesDocId);
    expect(erinIds).not.toContain(managerDocId);
    expect((await employee2.get(`/api/documents/${managerDocId}`)).status).toBe(403);

    // Managers see the manager briefing through their role.
    const managerList = await manager.get("/api/documents");
    expect(managerList.body.data.map((row: { id: string }) => row.id)).toContain(managerDocId);

    // Documents without files cannot be downloaded.
    const noFile = await employee.get(`/api/documents/${managerDocId}/download`);
    expect(noFile.status).toBe(404);
  });

  it("lets HR delete a document and its file", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);
    const employee = await login(ctx.app, ctx.users.employee.email);

    const deleted = await hr.delete(`/api/documents/${allRolesDocId}`);
    expect(deleted.status).toBe(200);
    expect((await employee.get(`/api/documents/${allRolesDocId}`)).status).toBe(404);
    expect((await employee.get(`/api/documents/${allRolesDocId}/download`)).status).toBe(404);

    // Employees cannot delete documents.
    expect((await employee.delete(`/api/documents/${managerDocId}`)).status).toBe(403);
  });

  it("shows announcements only to their audience and respects scheduling", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);

    const managerOnly = await hr.post("/api/announcements").send({
      title: "Managers: submit review drafts",
      body: "Please submit all review drafts before the calibration meeting.",
      audienceRoles: ["manager", "admin"],
      priority: "normal",
      pinned: false,
      publishAt: "",
      expiresAt: "",
      isActive: true,
    });
    expect(managerOnly.status).toBe(201);
    expect(managerOnly.body.data.audienceRoles).toEqual(["manager", "admin"]);

    const future = await hr.post("/api/announcements").send({
      title: "Scheduled news",
      body: "This announcement is scheduled for the future and should stay hidden.",
      audienceRoles: ["admin", "hr", "manager", "employee"],
      priority: "normal",
      pinned: false,
      publishAt: new Date(Date.now() + 86400000).toISOString(),
      expiresAt: "",
      isActive: true,
    });
    expect(future.status).toBe(201);

    const manager = await login(ctx.app, ctx.users.manager.email);
    const employee = await login(ctx.app, ctx.users.employee.email);

    const managerTitles = (await manager.get("/api/announcements")).body.data.map((row: { title: string }) => row.title);
    expect(managerTitles).toContain("Managers: submit review drafts");
    expect(managerTitles).not.toContain("Scheduled news");

    const employeeTitles = (await employee.get("/api/announcements")).body.data.map((row: { title: string }) => row.title);
    expect(employeeTitles).not.toContain("Managers: submit review drafts");
    expect(employeeTitles).not.toContain("Scheduled news");

    const hrTitles = (await hr.get("/api/announcements")).body.data.map((row: { title: string }) => row.title);
    expect(hrTitles).toContain("Scheduled news");

    // Employees cannot publish announcements.
    const forbidden = await employee.post("/api/announcements").send({
      title: "Employee announcement",
      body: "This should not be allowed by the server.",
      audienceRoles: ["employee"],
    });
    expect(forbidden.status).toBe(403);

    // Validation: empty audience or short body is rejected.
    const invalid = await hr.post("/api/announcements").send({
      title: "No audience",
      body: "Body long enough to pass the minimum length check.",
      audienceRoles: [],
    });
    expect(invalid.status).toBe(422);

    // Updating and deleting work for HR.
    const updated = await hr.patch(`/api/announcements/${managerOnly.body.data.id}`).send({ pinned: true, priority: "high" });
    expect(updated.status).toBe(200);
    expect(updated.body.data.pinned).toBe(true);
    expect(updated.body.data.priority).toBe("high");

    const removed = await hr.delete(`/api/announcements/${managerOnly.body.data.id}`);
    expect(removed.status).toBe(200);
  });
});

describe("Users, audit log and dashboards", () => {
  it("lets only administrators manage users and roles", async () => {
    const admin = await login(ctx.app, ctx.users.admin.email);
    const hr = await login(ctx.app, ctx.users.hr.email);
    const manager = await login(ctx.app, ctx.users.manager.email);
    const employee = await login(ctx.app, ctx.users.employee.email);

    // HR can read the user list for reviewer selection, but cannot change users.
    expect((await hr.get("/api/users")).status).toBe(200);
    expect((await hr.get("/api/users/options")).status).toBe(200);
    expect((await manager.get("/api/users")).status).toBe(403);
    expect((await employee.get("/api/users/options")).status).toBe(403);

    const created = await admin.post("/api/users").send({
      name: "New Manager",
      email: "new.manager@test.example",
      password: "ManagerPass123",
      role: "manager",
      employee: null,
    });
    expect(created.status).toBe(201);
    const newUserId = created.body.data.user.id as string;
    expect(JSON.stringify(created.body)).not.toContain("passwordHash");

    const duplicate = await admin.post("/api/users").send({
      name: "Duplicate",
      email: "NEW.MANAGER@test.example",
      password: "ManagerPass123",
      role: "employee",
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("EMAIL_TAKEN");

    // Employee can be linked only once.
    const linkedTwice = await admin.post("/api/users").send({
      name: "Second Link",
      email: "second.link@test.example",
      password: "ManagerPass123",
      role: "employee",
      employee: ctx.employees.eng1.id,
    });
    expect(linkedTwice.status).toBe(409);
    expect(linkedTwice.body.error.code).toBe("EMPLOYEE_ALREADY_LINKED");

    const roleChange = await admin.patch(`/api/users/${newUserId}`).send({ role: "hr" });
    expect(roleChange.status).toBe(200);
    expect(roleChange.body.data.user.role).toBe("hr");
    const audit = await AuditLog.findOne({ action: "user.role_change", entityId: newUserId }).lean();
    expect(audit).not.toBeNull();

    // HR and managers cannot change roles or create users.
    expect((await hr.patch(`/api/users/${newUserId}`).send({ role: "admin" })).status).toBe(403);
    expect((await manager.delete(`/api/users/${newUserId}`)).status).toBe(403);
    expect((await hr.post(`/api/users/${newUserId}/reset-password`).send({ newPassword: "HackedPass123" })).status).toBe(403);

    // Administrators cannot demote or deactivate themselves.
    const selfDemote = await admin.patch(`/api/users/${ctx.users.admin.id}`).send({ role: "hr" });
    expect(selfDemote.status).toBe(409);
    expect(selfDemote.body.error.code).toBe("CANNOT_MODIFY_SELF");
    expect((await admin.delete(`/api/users/${ctx.users.admin.id}`)).status).toBe(409);

    // Deactivating a user revokes their sessions and blocks sign-in.
    const targetAgent = await login(ctx.app, "new.manager@test.example", "ManagerPass123");
    expect((await targetAgent.get("/api/auth/me")).status).toBe(200);
    const deactivated = await admin.delete(`/api/users/${newUserId}`);
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.data.user.isActive).toBe(false);
    expect((await targetAgent.get("/api/auth/me")).status).toBe(401);
    const relogin = await request(ctx.app)
      .post("/api/auth/login")
      .send({ email: "new.manager@test.example", password: "ManagerPass123" });
    expect(relogin.status).toBe(401);
    expect(relogin.body.error.code).toBe("ACCOUNT_DISABLED");

    // Reactivation allows sign-in again.
    const reactivated = await admin.patch(`/api/users/${newUserId}`).send({ isActive: true });
    expect(reactivated.status).toBe(200);
    await login(ctx.app, "new.manager@test.example", "ManagerPass123");

    // Password reset works and is audited.
    const reset = await admin.post(`/api/users/${newUserId}/reset-password`).send({ newPassword: "ResetPass456" });
    expect(reset.status).toBe(200);
    await login(ctx.app, "new.manager@test.example", "ResetPass456");
    const oldPassword = await request(ctx.app)
      .post("/api/auth/login")
      .send({ email: "new.manager@test.example", password: "ManagerPass123" });
    expect(oldPassword.status).toBe(401);
  });

  it("restricts the audit log to administrators and HR", async () => {
    const admin = await login(ctx.app, ctx.users.admin.email);
    const hr = await login(ctx.app, ctx.users.hr.email);
    const manager = await login(ctx.app, ctx.users.manager.email);
    const employee = await login(ctx.app, ctx.users.employee.email);

    const hrLogs = await hr.get("/api/audit-logs").query({ limit: 100 });
    expect(hrLogs.status).toBe(200);
    expect(hrLogs.body.meta.total).toBeGreaterThan(0);
    const actions = hrLogs.body.data.map((row: { action: string }) => row.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "attendance.correct",
        "payroll.update",
        "user.role_change",
        "user.reset_password",
        "announcement.update",
      ]),
    );

    const filtered = await admin.get("/api/audit-logs").query({ entityType: "payroll" });
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.every((row: { entityType: string }) => row.entityType === "payroll")).toBe(true);

    expect((await manager.get("/api/audit-logs")).status).toBe(403);
    expect((await employee.get("/api/audit-logs")).status).toBe(403);
  });

  it("returns role-shaped dashboard data from stored records", async () => {
    const admin = await login(ctx.app, ctx.users.admin.email);
    const manager = await login(ctx.app, ctx.users.manager.email);
    const employee = await login(ctx.app, ctx.users.employee.email);
    const employeeWithoutProfile = await login(ctx.app, "new.manager@test.example", "ResetPass456");

    const adminDashboard = await admin.get("/api/dashboard");
    expect(adminDashboard.status).toBe(200);
    expect(adminDashboard.body.data.role).toBe("admin");
    expect(adminDashboard.body.data.headcount.total).toBe(6);
    expect(adminDashboard.body.data.headcount.active).toBe(6);
    expect(adminDashboard.body.data.headcount.archived).toBe(0);
    expect(adminDashboard.body.data.headcountByDepartment.length).toBeGreaterThan(0);
    expect(adminDashboard.body.data.attendanceToday.recorded).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(adminDashboard.body.data.recentActivity)).toBe(true);
    expect(adminDashboard.body.data.recentActivity.length).toBeGreaterThan(0);

    const managerDashboard = await manager.get("/api/dashboard");
    expect(managerDashboard.status).toBe(200);
    expect(managerDashboard.body.data.role).toBe("manager");
    expect(managerDashboard.body.data.team.total).toBe(2);
    expect(managerDashboard.body.data.teamAttendanceToday.date).toBeTruthy();
    expect(Array.isArray(managerDashboard.body.data.recentActivity)).toBe(true);

    const employeeDashboard = await employee.get("/api/dashboard");
    expect(employeeDashboard.status).toBe(200);
    expect(employeeDashboard.body.data.role).toBe("employee");
    expect(employeeDashboard.body.data.hasEmployeeProfile).toBe(true);
    expect(employeeDashboard.body.data.attendanceToday).toBeTruthy();
    expect(employeeDashboard.body.data.documentCount).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(employeeDashboard.body.data.announcements)).toBe(true);

    // An employee-role account with no linked employee record gets a clear flag instead of a crash.
    const noProfileAccount = await admin.post("/api/users").send({
      name: "No Profile",
      email: "no.profile@test.example",
      password: "NoProfilePass123",
      role: "employee",
      employee: null,
    });
    expect(noProfileAccount.status).toBe(201);
    const noProfileAgent = await login(ctx.app, "no.profile@test.example", "NoProfilePass123");
    const noProfile = await noProfileAgent.get("/api/dashboard");
    expect(noProfile.status).toBe(200);
    expect(noProfile.body.data.role).toBe("employee");
    expect(noProfile.body.data.hasEmployeeProfile).toBe(false);

    // An HR account with no linked employee record still gets the admin/HR dashboard.
    const hrNoEmployee = await employeeWithoutProfile.get("/api/dashboard");
    expect(hrNoEmployee.status).toBe(200);
    expect(hrNoEmployee.body.data.role).toBe("hr");
    expect(hrNoEmployee.body.data.headcount.total).toBe(6);

    // HR sees the same admin-shaped dashboard.
    const hr = await login(ctx.app, ctx.users.hr.email, PASSWORD);
    const hrDashboard = await hr.get("/api/dashboard");
    expect(hrDashboard.body.data.role).toBe("hr");
    expect(hrDashboard.body.data.headcount.total).toBe(6);
  });

  it("returns a consistent error format for unknown routes and bad JSON", async () => {
    const unknown = await request(ctx.app).get("/api/does-not-exist");
    expect(unknown.status).toBe(404);
    expect(unknown.body.success).toBe(false);
    expect(unknown.body.error.code).toBe("ROUTE_NOT_FOUND");

    const employee = await login(ctx.app, ctx.users.employee.email);
    const badJson = await employee
      .post("/api/leave")
      .set("Content-Type", "application/json")
      .send("{ this is not json");
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe("INVALID_JSON");
  });
});
