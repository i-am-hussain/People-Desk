import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import {
  createTestContext,
  daysFromNow,
  destroyTestContext,
  login,
  type TestContext,
} from "./helpers.js";
import { AuditLog } from "../src/models/AuditLog.js";

let ctx: TestContext;
let approvedLeaveId = "";
let pendingOwnId = "";

function leavePayload(overrides: Record<string, unknown> = {}) {
  return {
    type: "annual",
    startDate: daysFromNow(10),
    endDate: daysFromNow(12),
    reason: "Family trip to the coast",
    ...overrides,
  };
}

beforeAll(async () => {
  ctx = await createTestContext();
});

afterAll(async () => {
  await destroyTestContext(ctx);
});

describe("Leave management", () => {
  it("lets an employee submit a request and calculates calendar days", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);
    const response = await employee.post("/api/leave").send(leavePayload());

    expect(response.status).toBe(201);
    expect(response.body.data.status).toBe("pending");
    expect(response.body.data.days).toBe(3);
    expect(response.body.data.type).toBe("annual");
    expect(response.body.data.employee.id).toBe(ctx.employees.eng1.id);
    expect(response.body.data.reviewer).toBeNull();
    approvedLeaveId = response.body.data.id;
  });

  it("detects overlapping requests and allows adjacent dates", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);

    const overlapMiddle = await employee.post("/api/leave").send(
      leavePayload({ startDate: daysFromNow(11), endDate: daysFromNow(11) }),
    );
    expect(overlapMiddle.status).toBe(409);
    expect(overlapMiddle.body.error.code).toBe("LEAVE_OVERLAP");

    const overlapStart = await employee.post("/api/leave").send(
      leavePayload({ startDate: daysFromNow(9), endDate: daysFromNow(10) }),
    );
    expect(overlapStart.status).toBe(409);
    expect(overlapStart.body.error.code).toBe("LEAVE_OVERLAP");

    // Adjacent dates do not overlap.
    const adjacent = await employee.post("/api/leave").send(
      leavePayload({ startDate: daysFromNow(13), endDate: daysFromNow(13), type: "casual", reason: "Personal errand" }),
    );
    expect(adjacent.status).toBe(201);
    expect(adjacent.body.data.days).toBe(1);

    const withdrawn = await employee.post(`/api/leave/${adjacent.body.data.id}/withdraw`).send({});
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body.data.status).toBe("withdrawn");

    // A withdrawn request no longer blocks a new request.
    const again = await employee.post("/api/leave").send(
      leavePayload({ startDate: daysFromNow(13), endDate: daysFromNow(13), type: "casual", reason: "Personal errand" }),
    );
    expect(again.status).toBe(201);
    await employee.post(`/api/leave/${again.body.data.id}/withdraw`).send({});
  });

  it("validates dates and reasons on the server", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);

    const endBeforeStart = await employee.post("/api/leave").send(
      leavePayload({ startDate: daysFromNow(5), endDate: daysFromNow(4), reason: "Should fail validation" }),
    );
    expect(endBeforeStart.status).toBe(422);

    const pastStart = await employee.post("/api/leave").send(
      leavePayload({ startDate: daysFromNow(-2), endDate: daysFromNow(-1), reason: "Should fail validation" }),
    );
    expect(pastStart.status).toBe(422);

    const shortReason = await employee.post("/api/leave").send(
      leavePayload({ startDate: daysFromNow(30), endDate: daysFromNow(30), reason: "x" }),
    );
    expect(shortReason.status).toBe(422);

    const tooLong = await employee.post("/api/leave").send(
      leavePayload({ startDate: daysFromNow(40), endDate: daysFromNow(200), reason: "A very long sabbatical request" }),
    );
    expect(tooLong.status).toBe(422);

    const invalidType = await employee.post("/api/leave").send(
      leavePayload({ type: "holiday", startDate: daysFromNow(30), endDate: daysFromNow(30), reason: "Invalid leave type" }),
    );
    expect(invalidType.status).toBe(422);
  });

  it("lets the direct manager approve with a note and blocks a second decision", async () => {
    const manager = await login(ctx.app, ctx.users.manager.email);

    const approved = await manager
      .post(`/api/leave/${approvedLeaveId}/decision`)
      .send({ decision: "approved", note: "Approved - enjoy the trip!" });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe("approved");
    expect(approved.body.data.reviewer.id).toBe(ctx.users.manager.id);
    expect(approved.body.data.decisionNote).toBe("Approved - enjoy the trip!");
    expect(approved.body.data.reviewedAt).toBeTruthy();

    const second = await manager
      .post(`/api/leave/${approvedLeaveId}/decision`)
      .send({ decision: "rejected", note: "Changed my mind" });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("ALREADY_DECIDED");

    const audit = await AuditLog.findOne({ action: "leave.approve", entityId: approvedLeaveId }).lean();
    expect(audit).not.toBeNull();
    expect(audit?.actorName).toBe("Morgan Manager");
    expect((audit?.metadata as { decision?: string }).decision).toBe("approved");
  });

  it("prevents self-approval and decisions by unrelated users", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);
    const employee2 = await login(ctx.app, ctx.users.employee2.email);
    const manager = await login(ctx.app, ctx.users.manager.email);

    const own = await employee.post("/api/leave").send(
      leavePayload({ startDate: daysFromNow(20), endDate: daysFromNow(20), type: "casual", reason: "Personal errand" }),
    );
    expect(own.status).toBe(201);
    pendingOwnId = own.body.data.id;

    // An employee cannot decide their own request.
    const selfDecision = await employee
      .post(`/api/leave/${pendingOwnId}/decision`)
      .send({ decision: "approved" });
    expect(selfDecision.status).toBe(403);
    expect(selfDecision.body.error.code).toBe("CANNOT_REVIEW_OWN");

    // Another employee cannot decide it either.
    const peerDecision = await employee2
      .post(`/api/leave/${pendingOwnId}/decision`)
      .send({ decision: "approved" });
    expect(peerDecision.status).toBe(403);

    // HR cannot approve their own request.
    const hr = await login(ctx.app, ctx.users.hr.email);
    const hrLeave = await hr.post("/api/leave").send(
      leavePayload({ startDate: daysFromNow(25), endDate: daysFromNow(25), type: "annual", reason: "Family visit" }),
    );
    expect(hrLeave.status).toBe(201);
    const hrSelf = await hr.post(`/api/leave/${hrLeave.body.data.id}/decision`).send({ decision: "approved" });
    expect(hrSelf.status).toBe(403);
    expect(hrSelf.body.error.code).toBe("CANNOT_REVIEW_OWN");

    // A manager cannot decide someone outside their team (HR reports to nobody in this fixture).
    const unrelated = await manager
      .post(`/api/leave/${hrLeave.body.data.id}/decision`)
      .send({ decision: "approved" });
    expect(unrelated.status).toBe(403);

    // HR can decide requests from other employees.
    const hrDecides = await hr.post(`/api/leave/${pendingOwnId}/decision`).send({ decision: "approved" });
    expect(hrDecides.status).toBe(200);
    expect(hrDecides.body.data.status).toBe("approved");
  });

  it("allows withdrawing only your own pending requests", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);
    const employee2 = await login(ctx.app, ctx.users.employee2.email);

    const created = await employee.post("/api/leave").send(
      leavePayload({ startDate: daysFromNow(35), endDate: daysFromNow(35), type: "casual", reason: "Appointment" }),
    );
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;

    const otherWithdraw = await employee2.post(`/api/leave/${id}/withdraw`).send({});
    expect(otherWithdraw.status).toBe(403);

    const withdrawn = await employee.post(`/api/leave/${id}/withdraw`).send({});
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body.data.status).toBe("withdrawn");
    expect(withdrawn.body.data.withdrawnAt).toBeTruthy();

    const twice = await employee.post(`/api/leave/${id}/withdraw`).send({});
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe("NOT_PENDING");

    // Approved requests cannot be withdrawn.
    const approvedWithdraw = await employee.post(`/api/leave/${approvedLeaveId}/withdraw`).send({});
    expect(approvedWithdraw.status).toBe(409);
    expect(approvedWithdraw.body.error.code).toBe("NOT_PENDING");
  });

  it("scopes the leave list by role", async () => {
    const employee = await login(ctx.app, ctx.users.employee.email);
    const employee2 = await login(ctx.app, ctx.users.employee2.email);
    const manager = await login(ctx.app, ctx.users.manager.email);
    const hr = await login(ctx.app, ctx.users.hr.email);

    const own = await employee.get("/api/leave");
    expect(own.status).toBe(200);
    expect(own.body.meta.total).toBe(5);
    expect(own.body.data.every((row: { employee: { id: string } }) => row.employee.id === ctx.employees.eng1.id)).toBe(true);

    const otherList = await employee2.get("/api/leave");
    expect(otherList.status).toBe(200);
    expect(otherList.body.meta.total).toBe(0);

    const pokeOther = await employee2.get("/api/leave").query({ employee: ctx.employees.eng1.id });
    expect(pokeOther.status).toBe(403);

    const managerList = await manager.get("/api/leave");
    expect(managerList.status).toBe(200);
    const allowedIds = [ctx.employees.eng1.id, ctx.employees.eng2.id, ctx.employees.manager.id];
    expect(managerList.body.meta.total).toBe(5);
    expect(
      managerList.body.data.every((row: { employee: { id: string } }) => allowedIds.includes(row.employee.id)),
    ).toBe(true);

    const managerMine = await manager.get("/api/leave").query({ scope: "mine" });
    expect(managerMine.body.meta.total).toBe(0);

    const managerOutOfScope = await manager.get("/api/leave").query({ employee: ctx.employees.hr.id });
    expect(managerOutOfScope.status).toBe(403);

    const hrAll = await hr.get("/api/leave");
    expect(hrAll.body.meta.total).toBe(6); // 5 from Elliot + 1 from Harper
    const hrMine = await hr.get("/api/leave").query({ scope: "mine" });
    expect(hrMine.body.meta.total).toBe(1);

    // Single request access follows the same rules.
    expect((await employee2.get(`/api/leave/${approvedLeaveId}`)).status).toBe(403);
    expect((await manager.get(`/api/leave/${approvedLeaveId}`)).status).toBe(200);
    expect((await hr.get(`/api/leave/${approvedLeaveId}`)).status).toBe(200);
  });

  it("returns 404 for unknown leave requests", async () => {
    const hr = await login(ctx.app, ctx.users.hr.email);
    const response = await hr.post("/api/leave/64b000000000000000000000/decision").send({ decision: "approved" });
    expect(response.status).toBe(404);
  });
});
