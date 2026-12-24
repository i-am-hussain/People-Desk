import { Router } from "express";
import { Types } from "mongoose";
import type { z } from "zod";
import {
  createLeaveSchema,
  leaveDecisionSchema,
  leaveListQuerySchema,
  type LeaveStatus,
} from "@ems/shared";
import { authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  bodyOf,
  paginationMeta,
  paramOf,
  queryOf,
  sendData,
} from "../lib/http.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { inclusiveDays } from "../lib/dates.js";
import { recordAudit } from "../lib/audit.js";
import {
  getTeamEmployeeIds,
  isAdminOrHr,
  isDirectManager,
  isManager,
  isSelf,
  refId,
} from "../lib/permissions.js";
import { leaveView } from "../lib/serialize.js";
import { LeaveRequest } from "../models/LeaveRequest.js";
import { Employee } from "../models/Employee.js";
import type { AuthUser } from "../types.js";

const router = Router();
router.use(authenticate);

type ListQuery = z.output<typeof leaveListQuerySchema>;
type CreateInput = z.output<typeof createLeaveSchema>;
type DecisionInput = z.output<typeof leaveDecisionSchema>;

const LEAVE_POPULATE = [
  {
    path: "employee",
    select: "employeeId firstName lastName department jobTitle",
    populate: [
      { path: "department", select: "name" },
      { path: "jobTitle", select: "title" },
    ],
  },
  { path: "reviewer", select: "name" },
];

async function requireOwnEmployee(user: AuthUser) {
  if (!user.employeeId) {
    throw badRequest(
      "Your account is not linked to an employee record. Ask an administrator to link it.",
      "NO_EMPLOYEE_PROFILE",
    );
  }
  const employee = await Employee.findById(user.employeeId)
    .select("archivedAt firstName lastName")
    .lean();
  if (!employee)
    throw badRequest(
      "Your linked employee record was not found.",
      "NO_EMPLOYEE_PROFILE",
    );
  if (employee.archivedAt)
    throw forbidden("Archived employees cannot request leave.");
  return employee;
}

/* ------------------------------------------------------------------ */
/* List                                                                */
/* ------------------------------------------------------------------ */

router.get("/", validate(leaveListQuerySchema, "query"), async (req, res) => {
  const user = req.user as AuthUser;
  const query = queryOf<ListQuery>(req);
  const conditions: Record<string, unknown>[] = [];

  const emptyPage = () =>
    sendData(res, [], paginationMeta(query.page, query.limit, 0));

  if (isAdminOrHr(user)) {
    if (query.scope === "mine") {
      if (!user.employeeId) return emptyPage();
      conditions.push({ employee: user.employeeId });
    } else if (query.employee) {
      conditions.push({ employee: query.employee });
    }
  } else if (isManager(user)) {
    const team = await getTeamEmployeeIds(user.employeeId);
    const allowed = [
      ...new Set([...team, ...(user.employeeId ? [user.employeeId] : [])]),
    ];
    if (query.scope === "mine") {
      if (!user.employeeId) return emptyPage();
      conditions.push({ employee: user.employeeId });
    } else if (query.employee) {
      if (!allowed.includes(query.employee))
        throw forbidden("You can only view leave requests for your team.");
      conditions.push({ employee: query.employee });
    } else {
      conditions.push({ employee: { $in: allowed } });
    }
  } else {
    if (!user.employeeId) return emptyPage();
    if (query.employee && query.employee !== user.employeeId) {
      throw forbidden("You can only view your own leave requests.");
    }
    conditions.push({ employee: user.employeeId });
  }

  if (query.status) conditions.push({ status: query.status });
  if (query.type) conditions.push({ type: query.type });
  // from/to select requests that overlap the given window.
  if (query.from) conditions.push({ endDate: { $gte: query.from } });
  if (query.to) conditions.push({ startDate: { $lte: query.to } });

  const filter = conditions.length ? { $and: conditions } : {};
  const [requests, total] = await Promise.all([
    LeaveRequest.find(filter)
      .populate(LEAVE_POPULATE)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    LeaveRequest.countDocuments(filter),
  ]);

  sendData(
    res,
    requests.map(leaveView),
    paginationMeta(query.page, query.limit, total),
  );
});

/* ------------------------------------------------------------------ */
/* Read one                                                            */
/* ------------------------------------------------------------------ */

router.get("/:id", async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, "id");
  if (!Types.ObjectId.isValid(id)) throw notFound("Leave request");

  const request = await LeaveRequest.findById(id)
    .populate(LEAVE_POPULATE)
    .lean();
  if (!request) throw notFound("Leave request");

  let allowed = isAdminOrHr(user) || isSelf(user, refId(request.employee));
  if (!allowed && isManager(user)) {
    const team = await getTeamEmployeeIds(user.employeeId);
    allowed = team.includes(refId(request.employee));
  }
  if (!allowed)
    throw forbidden("You do not have access to this leave request.");

  sendData(res, leaveView(request));
});

/* ------------------------------------------------------------------ */
/* Submit and withdraw                                                 */
/* ------------------------------------------------------------------ */

router.post("/", validate(createLeaveSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const employee = await requireOwnEmployee(user);
  const input = bodyOf<CreateInput>(req);

  const overlapping = await LeaveRequest.findOne({
    employee: employee._id,
    status: { $in: ["pending", "approved"] },
    startDate: { $lte: input.endDate },
    endDate: { $gte: input.startDate },
  }).lean();

  if (overlapping) {
    throw conflict(
      `This request overlaps with your ${overlapping.status} request from ${overlapping.startDate} to ${overlapping.endDate}.`,
      "LEAVE_OVERLAP",
      {
        overlappingId: String(overlapping._id),
        status: overlapping.status,
        startDate: overlapping.startDate,
        endDate: overlapping.endDate,
      },
    );
  }

  const request = await LeaveRequest.create({
    employee: employee._id,
    type: input.type,
    startDate: input.startDate,
    endDate: input.endDate,
    days: inclusiveDays(input.startDate, input.endDate),
    reason: input.reason.trim(),
    status: "pending",
    createdBy: user.id,
  });

  await recordAudit({
    actor: user,
    action: "leave.create",
    entityType: "leave",
    entityId: String(request._id),
    summary: `${employee.firstName} ${employee.lastName} requested ${request.days} day(s) of ${request.type} leave (${request.startDate} to ${request.endDate})`,
    metadata: {
      employeeId: String(employee._id),
      leaveId: String(request._id),
      type: request.type,
    },
  });

  const populated = await LeaveRequest.findById(request._id)
    .populate(LEAVE_POPULATE)
    .lean();
  sendData(res, leaveView(populated), null, 201);
});

router.post("/:id/withdraw", async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, "id");
  if (!Types.ObjectId.isValid(id)) throw notFound("Leave request");

  const request = await LeaveRequest.findById(id).lean();
  if (!request) throw notFound("Leave request");
  if (!isSelf(user, refId(request.employee))) {
    throw forbidden("You can only withdraw your own leave requests.");
  }
  if (request.status !== "pending") {
    throw conflict("Only pending requests can be withdrawn.", "NOT_PENDING");
  }

  await LeaveRequest.updateOne(
    { _id: id },
    { $set: { status: "withdrawn", withdrawnAt: new Date() } },
  );

  await recordAudit({
    actor: user,
    action: "leave.withdraw",
    entityType: "leave",
    entityId: id,
    summary: `${user.name} withdrew their leave request (${request.startDate} to ${request.endDate})`,
    metadata: { employeeId: refId(request.employee), leaveId: id },
  });

  const populated = await LeaveRequest.findById(id)
    .populate(LEAVE_POPULATE)
    .lean();
  sendData(res, leaveView(populated));
});

/* ------------------------------------------------------------------ */
/* Approve or reject                                                   */
/* ------------------------------------------------------------------ */

router.post(
  "/:id/decision",
  validate(leaveDecisionSchema),
  async (req, res) => {
    const user = req.user as AuthUser;
    const id = paramOf(req, "id");
    const input = bodyOf<DecisionInput>(req);
    if (!Types.ObjectId.isValid(id)) throw notFound("Leave request");

    const request = await LeaveRequest.findById(id).lean();
    if (!request) throw notFound("Leave request");

    if (isSelf(user, refId(request.employee))) {
      throw forbidden(
        "You cannot approve or reject your own leave request.",
        "CANNOT_REVIEW_OWN",
      );
    }

    const requester = await Employee.findById(request.employee)
      .select("manager firstName lastName")
      .lean();
    if (!requester) throw notFound("Employee");
    const managerAllowed = isDirectManager(user, {
      manager: requester.manager ?? null,
    });

    if (!isAdminOrHr(user) && !managerAllowed) {
      throw forbidden(
        "Only HR, administrators or the requester’s manager can decide this request.",
      );
    }
    if (request.status !== "pending") {
      throw conflict(
        `This request has already been ${request.status}.`,
        "ALREADY_DECIDED",
      );
    }

    const nextStatus: LeaveStatus = input.decision;
    await LeaveRequest.updateOne(
      { _id: id, status: "pending" },
      {
        $set: {
          status: nextStatus,
          reviewer: user.id,
          reviewedAt: new Date(),
          decisionNote: input.note?.trim() ?? "",
        },
      },
    );

    await recordAudit({
      actor: user,
      action: nextStatus === "approved" ? "leave.approve" : "leave.reject",
      entityType: "leave",
      entityId: id,
      summary: `${user.name} ${nextStatus} ${requester.firstName} ${requester.lastName}'s ${request.type} leave (${request.startDate} to ${request.endDate})`,
      metadata: {
        employeeId: String(requester._id),
        leaveId: id,
        decision: nextStatus,
        note: input.note?.trim() ?? "",
      },
    });

    const populated = await LeaveRequest.findById(id)
      .populate(LEAVE_POPULATE)
      .lean();
    sendData(res, leaveView(populated));
  },
);

export default router;
