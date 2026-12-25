import { Router } from "express";
import { Types } from "mongoose";
import type { z } from "zod";
import { reviewCycleSchema, updateReviewCycleSchema } from "@ems/shared";

type ReviewCycleInput = z.output<typeof reviewCycleSchema>;
type UpdateReviewCycleInput = z.output<typeof updateReviewCycleSchema>;
import { authenticate, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { bodyOf, paramOf, sendData } from "../lib/http.js";
import { conflict, notFound } from "../lib/errors.js";
import { escapeRegex } from "../lib/query.js";
import { recordAudit } from "../lib/audit.js";
import { isAdminOrHr } from "../lib/permissions.js";
import { PerformanceReview, ReviewCycle } from "../models/Review.js";

const router = Router();
router.use(authenticate);

function cycleView(cycle: Record<string, unknown> & { _id: unknown }) {
  return {
    id: String(cycle._id),
    name: cycle.name,
    description: cycle.description ?? "",
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    status: cycle.status,
    createdAt: cycle.createdAt,
    updatedAt: cycle.updatedAt,
  };
}

async function assertUniqueName(name: string, excludeId?: string) {
  const filter: Record<string, unknown> = {
    name: new RegExp(`^${escapeRegex(name.trim())}$`, "i"),
  };
  if (excludeId) filter._id = { $ne: excludeId };
  const existing = await ReviewCycle.findOne(filter).select("_id").lean();
  if (existing) {
    throw conflict(
      "A review cycle with this name already exists.",
      "DUPLICATE_NAME",
      { fields: ["name"] },
    );
  }
}

router.get("/", async (req, res) => {
  const user = req.user!;
  const filter: Record<string, unknown> = isAdminOrHr(user)
    ? {}
    : { status: { $in: ["active", "closed"] } };
  const cycles = await ReviewCycle.find(filter).sort({ startDate: -1 }).lean();
  sendData(
    res,
    cycles.map((cycle) => cycleView(cycle as never)),
  );
});

router.post(
  "/",
  requireRole("admin", "hr"),
  validate(reviewCycleSchema),
  async (req, res) => {
    const user = req.user!;
    const input = bodyOf<ReviewCycleInput>(req);
    await assertUniqueName(input.name);

    const cycle = await ReviewCycle.create({
      name: input.name.trim(),
      description: input.description?.trim() ?? "",
      startDate: input.startDate,
      endDate: input.endDate,
      status: input.status,
      createdBy: user.id,
    });

    await recordAudit({
      actor: user,
      action: "review_cycle.create",
      entityType: "review_cycle",
      entityId: String(cycle._id),
      summary: `${user.name} created the review cycle "${cycle.name}" (${cycle.startDate} to ${cycle.endDate})`,
    });

    sendData(res, cycleView(cycle.toObject() as never), null, 201);
  },
);

router.patch(
  "/:id",
  requireRole("admin", "hr"),
  validate(updateReviewCycleSchema),
  async (req, res) => {
    const user = req.user!;
    const id = paramOf(req, "id");
    const input = bodyOf<UpdateReviewCycleInput>(req);
    if (!Types.ObjectId.isValid(id)) throw notFound("Review cycle");
    const cycle = await ReviewCycle.findById(id).lean();
    if (!cycle) throw notFound("Review cycle");

    const startDate = input.startDate ?? cycle.startDate;
    const endDate = input.endDate ?? cycle.endDate;
    if (endDate < startDate) {
      throw conflict(
        "End date must be on or after the start date.",
        "INVALID_DATES",
      );
    }
    if (input.name !== undefined) await assertUniqueName(input.name, id);

    const updates: Record<string, unknown> = {};
    if (input.name !== undefined) updates.name = input.name.trim();
    if (input.description !== undefined)
      updates.description = input.description?.trim() ?? "";
    if (input.startDate !== undefined) updates.startDate = input.startDate;
    if (input.endDate !== undefined) updates.endDate = input.endDate;
    if (input.status !== undefined) updates.status = input.status;

    const updated = await ReviewCycle.findByIdAndUpdate(
      id,
      { $set: updates },
      { returnDocument: "after" },
    ).lean();
    await recordAudit({
      actor: user,
      action: "review_cycle.update",
      entityType: "review_cycle",
      entityId: id,
      summary: `${user.name} updated the review cycle "${cycle.name}"${input.status ? ` (status: ${input.status})` : ""}`,
    });
    sendData(res, cycleView(updated as never));
  },
);

router.delete("/:id", requireRole("admin", "hr"), async (req, res) => {
  const user = req.user!;
  const id = paramOf(req, "id");
  if (!Types.ObjectId.isValid(id)) throw notFound("Review cycle");
  const cycle = await ReviewCycle.findById(id).lean();
  if (!cycle) throw notFound("Review cycle");

  const reviews = await PerformanceReview.countDocuments({ cycle: id });
  if (reviews > 0) {
    throw conflict(
      `This cycle has ${reviews} review record${reviews === 1 ? "" : "s"} and cannot be deleted.`,
      "CYCLE_HAS_REVIEWS",
    );
  }

  await ReviewCycle.deleteOne({ _id: id });
  await recordAudit({
    actor: user,
    action: "review_cycle.delete",
    entityType: "review_cycle",
    entityId: id,
    summary: `${user.name} deleted the review cycle "${cycle.name}"`,
  });
  sendData(res, null);
});

export default router;
