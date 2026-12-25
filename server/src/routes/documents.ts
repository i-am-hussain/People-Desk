import { Router } from "express";
import { Types } from "mongoose";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import {
  documentListQuerySchema,
  documentMetadataSchema,
  updateDocumentSchema,
} from "@ems/shared";

type DocumentMetadataInput = z.output<typeof documentMetadataSchema>;
import { authenticate, requireRole } from "../middleware/auth.js";
import { normalizeDocumentBody, validate } from "../middleware/validate.js";
import { uploadDocumentFile, removeStoredFile, resolveStoredFile } from "../middleware/upload.js";
import { bodyOf, paginationMeta, paramOf, queryOf, sendData } from "../lib/http.js";
import { forbidden, notFound, unprocessable } from "../lib/errors.js";
import { escapeRegex } from "../lib/query.js";
import { recordAudit } from "../lib/audit.js";
import { isAdminOrHr, refId } from "../lib/permissions.js";
import { documentView } from "../lib/serialize.js";
import { DocumentModel } from "../models/Document.js";
import { Employee } from "../models/Employee.js";
import type { AuthUser } from "../types.js";

const router = Router();
router.use(authenticate);

type ListQuery = ReturnType<typeof documentListQuerySchema.parse>;
type DocumentUpdate = ReturnType<typeof updateDocumentSchema.parse>;

const DOCUMENT_POPULATE = [
  { path: "employee", select: "employeeId firstName lastName" },
  { path: "uploadedBy", select: "name" },
];

/** Non-admin/HR users see documents shared with their role or owned by their employee record. */
function accessFilter(user: AuthUser): Record<string, unknown> | null {
  if (isAdminOrHr(user)) return null;
  const or: Record<string, unknown>[] = [{ allowedRoles: user.role }];
  if (user.employeeId) or.push({ employee: user.employeeId });
  return { $or: or };
}

function canAccessDocument(
  user: AuthUser,
  doc: { employee?: unknown; allowedRoles?: string[] },
): boolean {
  if (isAdminOrHr(user)) return true;
  if (user.employeeId && refId(doc.employee) === user.employeeId) return true;
  return Array.isArray(doc.allowedRoles) && doc.allowedRoles.includes(user.role);
}

async function assertEmployee(employeeId: string | null | undefined) {
  if (!employeeId) return;
  const employee = await Employee.findById(employeeId).select("_id").lean();
  if (!employee) {
    throw unprocessable("Select a valid employee.", [
      { path: "employee", message: "Employee was not found." },
    ]);
  }
}

/* ------------------------------------------------------------------ */
/* List                                                                */
/* ------------------------------------------------------------------ */

router.get("/", validate(documentListQuerySchema, "query"), async (req, res) => {
  const user = req.user as AuthUser;
  const query = queryOf<ListQuery>(req);
  const conditions: Record<string, unknown>[] = [];

  const scope = accessFilter(user);
  const emptyPage = () => sendData(res, [], paginationMeta(query.page, query.limit, 0));

  if (scope) {
    if (user.role === "employee" && !user.employeeId) {
      conditions.push({ allowedRoles: user.role });
    } else {
      conditions.push(scope);
    }
  }

  if (query.scope === "mine") {
    if (!user.employeeId) return emptyPage();
    conditions.push({ employee: user.employeeId });
  }
  if (query.employee) {
    if (!isAdminOrHr(user) && query.employee !== user.employeeId) {
      throw forbidden("You can only filter documents for yourself.");
    }
    conditions.push({ employee: query.employee });
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    conditions.push({ $or: [{ title: regex }, { description: regex }] });
  }
  if (query.category) conditions.push({ category: query.category });

  const filter = conditions.length ? { $and: conditions } : {};
  const [documents, total] = await Promise.all([
    DocumentModel.find(filter)
      .populate(DOCUMENT_POPULATE)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    DocumentModel.countDocuments(filter),
  ]);

  sendData(res, documents.map(documentView), paginationMeta(query.page, query.limit, total));
});

/* ------------------------------------------------------------------ */
/* Create (multipart/form-data with optional "file")                   */
/* ------------------------------------------------------------------ */

router.post("/", requireRole("admin", "hr"), uploadDocumentFile, normalizeDocumentBody, async (req, res) => {
  const user = req.user as AuthUser;
  const parsed = documentMetadataSchema.safeParse(req.body);
  if (!parsed.success) {
    if (req.file) removeStoredFile(req.file.filename);
    throw unprocessable(
      "Please fix the highlighted fields.",
      parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    );
  }
  const input: DocumentMetadataInput = parsed.data;
  await assertEmployee(input.employee);

  let document;
  try {
    document = await DocumentModel.create({
      title: input.title.trim(),
      description: input.description?.trim() ?? "",
      category: input.category,
      employee: input.employee ?? null,
      allowedRoles: input.allowedRoles,
      issueDate: input.issueDate || null,
      expiryDate: input.expiryDate || null,
      file: req.file
        ? {
            originalName: req.file.originalname,
            storedName: randomUUID(),
            mimeType: req.file.mimetype,
            size: req.file.size,
            data: req.file.buffer,
          }
        : null,
      uploadedBy: user.id,
    });
  } catch (error) {
    if (req.file) removeStoredFile(req.file.filename);
    throw error;
  }

  await recordAudit({
    actor: user,
    action: "document.create",
    entityType: "document",
    entityId: String(document._id),
    summary: `${user.name} added the document "${document.title}"`,
    metadata: { employeeId: input.employee ?? null, documentId: String(document._id) },
  });

  const populated = await DocumentModel.findById(document._id).populate(DOCUMENT_POPULATE).lean();
  sendData(res, documentView(populated), null, 201);
});

/* ------------------------------------------------------------------ */
/* Read, update, download, delete                                      */
/* ------------------------------------------------------------------ */

router.get("/:id/download", async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, "id");
  if (!Types.ObjectId.isValid(id)) throw notFound("Document");

  const document = await DocumentModel.findById(id).select("+file.data");
  if (!document) throw notFound("Document");
  if (!canAccessDocument(user, document)) throw forbidden("You do not have access to this document.");
  if (!document.file?.storedName) throw notFound("Attached file");

  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (document.file.data) {
    res.type(document.file.mimeType);
    res.attachment(document.file.originalName).send(document.file.data);
    return;
  }

  const filePath = resolveStoredFile(document.file.storedName);
  if (!filePath) throw notFound("Attached file");
  res.download(filePath, document.file.originalName);
});

router.get("/:id", async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, "id");
  if (!Types.ObjectId.isValid(id)) throw notFound("Document");

  const document = await DocumentModel.findById(id).populate(DOCUMENT_POPULATE).lean();
  if (!document) throw notFound("Document");
  if (!canAccessDocument(user, document)) throw forbidden("You do not have access to this document.");

  sendData(res, documentView(document));
});

router.patch("/:id", requireRole("admin", "hr"), validate(updateDocumentSchema), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, "id");
  const input = bodyOf<DocumentUpdate>(req);
  if (!Types.ObjectId.isValid(id)) throw notFound("Document");

  const document = await DocumentModel.findById(id).lean();
  if (!document) throw notFound("Document");
  if (input.employee !== undefined) await assertEmployee(input.employee);

  const updates: Record<string, unknown> = {};
  if (input.title !== undefined) updates.title = input.title.trim();
  if (input.description !== undefined) updates.description = input.description?.trim() ?? "";
  if (input.category !== undefined) updates.category = input.category;
  if (input.employee !== undefined) updates.employee = input.employee;
  if (input.allowedRoles !== undefined) updates.allowedRoles = input.allowedRoles;
  if (input.issueDate !== undefined) updates.issueDate = input.issueDate || null;
  if (input.expiryDate !== undefined) updates.expiryDate = input.expiryDate || null;

  await DocumentModel.updateOne({ _id: id }, { $set: updates });
  await recordAudit({
    actor: user,
    action: "document.update",
    entityType: "document",
    entityId: id,
    summary: `${user.name} updated the document "${updates.title ?? document.title}"`,
    metadata: { employeeId: input.employee ?? refId(document.employee) ?? null, documentId: id },
  });

  const populated = await DocumentModel.findById(id).populate(DOCUMENT_POPULATE).lean();
  sendData(res, documentView(populated));
});

router.delete("/:id", requireRole("admin", "hr"), async (req, res) => {
  const user = req.user as AuthUser;
  const id = paramOf(req, "id");
  if (!Types.ObjectId.isValid(id)) throw notFound("Document");

  const document = await DocumentModel.findById(id).lean();
  if (!document) throw notFound("Document");

  removeStoredFile(document.file?.storedName);
  await DocumentModel.deleteOne({ _id: id });

  await recordAudit({
    actor: user,
    action: "document.delete",
    entityType: "document",
    entityId: id,
    summary: `${user.name} deleted the document "${document.title}"`,
    metadata: { employeeId: refId(document.employee) || null, documentId: id },
  });
  sendData(res, null);
});


export default router;
