import { Router } from "express";
import { auditLogQuerySchema } from "@ems/shared";
import { authenticate, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { paginationMeta, queryOf, sendData } from "../lib/http.js";
import { escapeRegex } from "../lib/query.js";
import { auditView } from "../lib/serialize.js";
import { AuditLog } from "../models/AuditLog.js";

const router = Router();
router.use(authenticate, requireRole("admin", "hr"));

type ListQuery = ReturnType<typeof auditLogQuerySchema.parse>;

router.get("/", validate(auditLogQuerySchema, "query"), async (req, res) => {
  const query = queryOf<ListQuery>(req);
  const conditions: Record<string, unknown>[] = [];

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    conditions.push({ $or: [{ summary: regex }, { actorName: regex }, { action: regex }] });
  }
  if (query.entityType) conditions.push({ entityType: query.entityType });
  if (query.action) conditions.push({ action: new RegExp(`^${escapeRegex(query.action)}`) });
  if (query.from) conditions.push({ createdAt: { $gte: new Date(`${query.from}T00:00:00.000Z`) } });
  if (query.to) conditions.push({ createdAt: { $lte: new Date(`${query.to}T23:59:59.999Z`) } });

  const filter = conditions.length ? { $and: conditions } : {};
  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  sendData(res, logs.map(auditView), paginationMeta(query.page, query.limit, total));
});

export default router;
