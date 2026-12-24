import { Router } from "express";
import { Types } from "mongoose";
import type { z } from "zod";
import {
  createPayrollSchema,
  payrollListQuerySchema,
  roundMoney,
  updatePayrollSchema,
} from "@ems/shared";
import { authenticate, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { bodyOf, paginationMeta, paramOf, queryOf, sendData } from "../lib/http.js";
import { conflict, forbidden, notFound, unprocessable } from "../lib/errors.js";
import { recordAudit } from "../lib/audit.js";
import { isAdminOrHr, isSelf, refId } from "../lib/permissions.js";
import { payrollView } from "../lib/serialize.js";
import { PayrollRecord } from "../models/PayrollRecord.js";
import { Employee } from "../models/Employee.js";
import type { AuthUser } from "../types.js";

const router = Router();
router.use(authenticate);

type ListQuery = z.output<typeof payrollListQuerySchema>;
type CreateInput = z.output<typeof createPayrollSchema>;
type UpdateInput = z.output<typeof updatePayrollSchema>;

const PAYROLL_POPULATE = [
  {
    path: "employee",
    select: "employeeId firstName lastName department jobTitle",
    populate: [
      { path: "department", select: "name" },
      { path: "jobTitle", select: "title" },
    ],
  },
];

interface PayrollAmounts {
  grossPay: number;
  deductions: { label: string; amount: number }[];
  totalDeductions: number;
  netPay: number;
}

function computeAmounts(grossPay: number, deductions: { label: string; amount: number }[]): PayrollAmounts {
  const cleanDeductions = deductions.map((item) => ({
    label: item.label.trim(),
    amount: roundMoney(item.amount),
  }));
  const totalDeductions = roundMoney(cleanDeductions.reduce((sum, item) => sum + item.amount, 0));
  const gross = roundMoney(grossPay);
  const netPay = roundMoney(gross - totalDeductions);
  if (netPay < 0) {
    throw unprocessable("Deductions cannot exceed gross pay.", [
      { path: "deductions", message: "Deductions cannot exceed gross pay." },
    ]);
  }
  return { grossPay: gross, deductions: cleanDeductions, totalDeductions, netPay };
}

async function assertEmployeeExists(employeeId: string) {
  const employee = await Employee.findById(employeeId).select("firstName lastName").lean();
  if (!employee) {
    throw unprocessable("Select a valid employee.", [{ path: "employee", message: "Employee was not found." }]);
  }
  return employee;
}

/* ------------------------------------------------------------------ */
/* List                                                                */
/* ------------------------------------------------------------------ */

router.get("/", validate(payrollListQuerySchema, "query"), async (req, res) => {
  const user = req.user as AuthUser;
  const query = queryOf<ListQuery>(req);
  const conditions: Record<string, unknown>[] = [];

  const emptyPage = () => sendData(res, [], paginationMeta(query.page, query.limit, 0));

  if (isAdminOrHr(user)) {
    if (query.employee) conditions.push({ employee: query.employee });
  } else if (user.role === "employee") {
    if (!user.employeeId) return emptyPage();
    if (query.employee && query.employee !== user.employeeId) {
      throw forbidden("You can only view your own payroll records.");
    }
    conditions.push({ employee: user.employeeId });
  } else {
    throw forbidden("Payroll records are restricted to HR, administrators and the employee concerned.");
  }

  if (query.from) conditions.push({ payDate: { $gte: query.from } });
  if (query.to) conditions.push({ payDate: { $lte: query.to } });

  const filter = conditions.length ? { $and: conditions } : {};
  const [records, total] = await Promise.all([
    PayrollRecord.find(filter)
      .populate(PAYROLL_POPULATE)
      .sort({ payDate: -1, createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    PayrollRecord.countDocuments(filter),
  ]);

  sendData(res, records.map(payrollView), paginationMeta(query.page, query.limit, total));
});

router.get("/:id", async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, "id");
  if (!Types.ObjectId.isValid(id)) throw notFound("Payroll record");

  const record = await PayrollRecord.findById(id).populate(PAYROLL_POPULATE).lean();
  if (!record) throw notFound("Payroll record");

  if (!isAdminOrHr(user) && !isSelf(user, refId(record.employee))) {
    throw forbidden("You do not have access to this payroll record.");
  }
  sendData(res, payrollView(record));
});

/* ------------------------------------------------------------------ */
/* Create / update / delete (admin and HR only)                        */
/* ------------------------------------------------------------------ */

router.post("/", requireRole("admin", "hr"), validate(createPayrollSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const input = bodyOf<CreateInput>(req);
  const employee = await assertEmployeeExists(input.employee);

  const duplicate = await PayrollRecord.findOne({
    employee: input.employee,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
  })
    .select("_id")
    .lean();
  if (duplicate) {
    throw conflict("A payroll record already exists for this employee and pay period.", "PAYROLL_EXISTS");
  }

  const amounts = computeAmounts(input.grossPay, input.deductions);
  const record = await PayrollRecord.create({
    employee: input.employee,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    payDate: input.payDate,
    currency: input.currency.toUpperCase(),
    notes: input.notes?.trim() ?? "",
    ...amounts,
    createdBy: user.id,
    updatedBy: user.id,
  });

  await recordAudit({
    actor: user,
    action: "payroll.create",
    entityType: "payroll",
    entityId: String(record._id),
    summary: `${user.name} added a payroll record for ${employee.firstName} ${employee.lastName} (${input.periodStart} to ${input.periodEnd})`,
    metadata: { employeeId: input.employee, payrollId: String(record._id) },
  });

  const populated = await PayrollRecord.findById(record._id).populate(PAYROLL_POPULATE).lean();
  sendData(res, payrollView(populated), null, 201);
});

router.patch("/:id", requireRole("admin", "hr"), validate(updatePayrollSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, "id");
  const input = bodyOf<UpdateInput>(req);
  if (!Types.ObjectId.isValid(id)) throw notFound("Payroll record");

  const record = await PayrollRecord.findById(id).lean();
  if (!record) throw notFound("Payroll record");

  const nextEmployee = input.employee ?? String(record.employee);
  const periodStart = input.periodStart ?? record.periodStart;
  const periodEnd = input.periodEnd ?? record.periodEnd;
  const payDate = input.payDate ?? record.payDate;
  const grossPay = input.grossPay ?? record.grossPay;
  const deductions = input.deductions ?? record.deductions.map((item) => ({ label: item.label, amount: item.amount }));

  if (periodEnd < periodStart) {
    throw unprocessable("Period end must be on or after the period start.", [
      { path: "periodEnd", message: "Period end must be on or after the period start." },
    ]);
  }
  if (input.employee && input.employee !== String(record.employee)) {
    await assertEmployeeExists(input.employee);
  }
  if (
    nextEmployee !== String(record.employee) ||
    periodStart !== record.periodStart ||
    periodEnd !== record.periodEnd
  ) {
    const duplicate = await PayrollRecord.findOne({
      employee: nextEmployee,
      periodStart,
      periodEnd,
      _id: { $ne: id },
    })
      .select("_id")
      .lean();
    if (duplicate) {
      throw conflict("A payroll record already exists for this employee and pay period.", "PAYROLL_EXISTS");
    }
  }

  const amounts = computeAmounts(grossPay, deductions);
  await PayrollRecord.updateOne(
    { _id: id },
    {
      $set: {
        employee: nextEmployee,
        periodStart,
        periodEnd,
        payDate,
        currency: (input.currency ?? record.currency).toUpperCase(),
        notes: input.notes !== undefined ? (input.notes?.trim() ?? "") : record.notes,
        ...amounts,
        updatedBy: user.id,
      },
    },
  );

  await recordAudit({
    actor: user,
    action: "payroll.update",
    entityType: "payroll",
    entityId: id,
    summary: `${user.name} updated a payroll record (${periodStart} to ${periodEnd})`,
    metadata: { employeeId: nextEmployee, payrollId: id },
  });

  const populated = await PayrollRecord.findById(id).populate(PAYROLL_POPULATE).lean();
  sendData(res, payrollView(populated));
});

router.delete("/:id", requireRole("admin", "hr"), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, "id");
  if (!Types.ObjectId.isValid(id)) throw notFound("Payroll record");

  const record = await PayrollRecord.findById(id).lean();
  if (!record) throw notFound("Payroll record");

  await PayrollRecord.deleteOne({ _id: id });
  await recordAudit({
    actor: user,
    action: "payroll.delete",
    entityType: "payroll",
    entityId: id,
    summary: `${user.name} deleted a payroll record for the period ${record.periodStart} to ${record.periodEnd}`,
    metadata: { employeeId: String(record.employee), payrollId: id },
  });
  sendData(res, null);
});

export default router;
