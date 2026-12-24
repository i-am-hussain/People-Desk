import { Router } from "express";
import { Types } from "mongoose";
import type { z } from "zod";
import type { Role } from "@ems/shared";
import {
  announcementListQuerySchema,
  announcementSchema,
  updateAnnouncementSchema,
} from "@ems/shared";

type AnnouncementInput = z.output<typeof announcementSchema>;
type UpdateAnnouncementInput = z.output<typeof updateAnnouncementSchema>;
import { authenticate, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { bodyOf, paginationMeta, paramOf, queryOf, sendData } from "../lib/http.js";
import { notFound } from "../lib/errors.js";
import { recordAudit } from "../lib/audit.js";
import { isAdminOrHr } from "../lib/permissions.js";
import { announcementView } from "../lib/serialize.js";
import { Announcement } from "../models/Announcement.js";
import type { AuthUser } from "../types.js";

const router = Router();
router.use(authenticate);

type ListQuery = ReturnType<typeof announcementListQuerySchema.parse>;

const AUTHOR_POPULATE = { path: "author", select: "name" };

/** Filter for announcements visible to a given role right now. */
export function visibleAnnouncementFilter(role: Role, now = new Date()): Record<string, unknown> {
  return {
    isActive: true,
    publishAt: { $lte: now },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    audienceRoles: role,
  };
}

router.get("/", validate(announcementListQuerySchema, "query"), async (req, res) => {
  const user = req.user as AuthUser;
  const query = queryOf<ListQuery>(req);

  const filter = isAdminOrHr(user) ? {} : visibleAnnouncementFilter(user.role);
  const [announcements, total] = await Promise.all([
    Announcement.find(filter)
      .populate(AUTHOR_POPULATE)
      .sort({ pinned: -1, publishAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Announcement.countDocuments(filter),
  ]);

  sendData(res, announcements.map(announcementView), paginationMeta(query.page, query.limit, total));
});

router.post("/", requireRole("admin", "hr"), validate(announcementSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const input = bodyOf<AnnouncementInput>(req);

  const announcement = await Announcement.create({
    title: input.title.trim(),
    body: input.body.trim(),
    audienceRoles: input.audienceRoles,
    priority: input.priority,
    pinned: input.pinned,
    publishAt: input.publishAt ? new Date(input.publishAt) : new Date(),
    expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
    isActive: input.isActive,
    author: user.id,
  });

  await recordAudit({
    actor: user,
    action: "announcement.create",
    entityType: "announcement",
    entityId: String(announcement._id),
    summary: `${user.name} published the announcement "${announcement.title}"`,
    metadata: { audienceRoles: input.audienceRoles },
  });

  const populated = await Announcement.findById(announcement._id).populate(AUTHOR_POPULATE).lean();
  sendData(res, announcementView(populated), null, 201);
});

router.patch("/:id", requireRole("admin", "hr"), validate(updateAnnouncementSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, "id");
  const input = bodyOf<UpdateAnnouncementInput>(req);
  if (!Types.ObjectId.isValid(id)) throw notFound("Announcement");

  const announcement = await Announcement.findById(id).lean();
  if (!announcement) throw notFound("Announcement");

  const updates: Record<string, unknown> = {};
  if (input.title !== undefined) updates.title = input.title.trim();
  if (input.body !== undefined) updates.body = input.body.trim();
  if (input.audienceRoles !== undefined) updates.audienceRoles = input.audienceRoles;
  if (input.priority !== undefined) updates.priority = input.priority;
  if (input.pinned !== undefined) updates.pinned = input.pinned;
  if (input.isActive !== undefined) updates.isActive = input.isActive;
  if (input.publishAt !== undefined) {
    if (input.publishAt) updates.publishAt = new Date(input.publishAt);
  }
  if (input.expiresAt !== undefined) {
    updates.expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
  }

  const nextPublish = (updates.publishAt as Date | undefined) ?? announcement.publishAt;
  const nextExpiry = updates.expiresAt !== undefined ? (updates.expiresAt as Date | null) : announcement.expiresAt;
  if (nextPublish && nextExpiry && nextExpiry.getTime() <= nextPublish.getTime()) {
    const { unprocessable } = await import("../lib/errors.js");
    throw unprocessable("Expiry must be after the publish date.", [
      { path: "expiresAt", message: "Expiry must be after the publish date." },
    ]);
  }

  await Announcement.updateOne({ _id: id }, { $set: updates });
  await recordAudit({
    actor: user,
    action: "announcement.update",
    entityType: "announcement",
    entityId: id,
    summary: `${user.name} updated the announcement "${updates.title ?? announcement.title}"`,
  });

  const populated = await Announcement.findById(id).populate(AUTHOR_POPULATE).lean();
  sendData(res, announcementView(populated));
});

router.delete("/:id", requireRole("admin", "hr"), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, "id");
  if (!Types.ObjectId.isValid(id)) throw notFound("Announcement");

  const announcement = await Announcement.findById(id).lean();
  if (!announcement) throw notFound("Announcement");

  await Announcement.deleteOne({ _id: id });
  await recordAudit({
    actor: user,
    action: "announcement.delete",
    entityType: "announcement",
    entityId: id,
    summary: `${user.name} deleted the announcement "${announcement.title}"`,
  });
  sendData(res, null);
});

export default router;
