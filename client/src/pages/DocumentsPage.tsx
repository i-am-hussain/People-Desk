import { useEffect, useState, type FormEvent } from "react";
import { Download, FileText, Pencil, Plus, Search, Trash2 } from "lucide-react";
import type { Role } from "@ems/shared";
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  DEFAULT_MAX_UPLOAD_MB,
  DOCUMENT_CATEGORIES,
  documentMetadataSchema,
  ROLES,
  updateDocumentSchema,
} from "@ems/shared";
import { apiDelete, apiDownload, apiGet, apiPatch, apiPost, errorMessage, type PaginationMeta } from "../lib/api";
import { formatDate, formatFileSize, roleLabel, titleCase } from "../lib/cn";
import { mergeErrors, zodFieldErrors } from "../lib/validation";
import { useApiData, useDebouncedValue } from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Pagination,
  Select,
  TableWrap,
  Textarea,
} from "../components/ui";
import type { DocumentCategory, DocumentRecord, EmployeeOption } from "../types";

const PAGE_SIZE = 8;
const ACCEPTED_FILE_TYPES = ALLOWED_UPLOAD_MIME_TYPES as readonly string[];
const MAX_UPLOAD_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB) || DEFAULT_MAX_UPLOAD_MB;

function RoleCheckboxes({
  value,
  onChange,
  error,
}: {
  value: Role[];
  onChange: (roles: Role[]) => void;
  error?: string;
}) {
  const toggle = (role: Role) => {
    onChange(value.includes(role) ? value.filter((item) => item !== role) : [...value, role]);
  };
  return (
    <fieldset>
      <legend className="label-base">
        Visible to roles <span className="text-rose-600 dark:text-rose-400">*</span>
      </legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ROLES.map((role) => (
          <label
            key={role}
            className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
          >
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
              checked={value.includes(role)}
              onChange={() => toggle(role)}
            />
            {roleLabel(role)}
          </label>
        ))}
      </div>
      {error ? <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p> : null}
      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
        The employee linked to the document can always see it, even if their role is not selected.
      </p>
    </fieldset>
  );
}

function DocumentFormModal({
  open,
  doc,
  employees,
  onClose,
  onSaved,
}: {
  open: boolean;
  doc: DocumentRecord | null;
  employees: EmployeeOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<DocumentCategory>("contract");
  const [employee, setEmployee] = useState("");
  const [roles, setRoles] = useState<Role[]>([...ROLES]);
  const [issueDate, setIssueDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputKey = `${open}-${doc?.id ?? "new"}`;

  useEffect(() => {
    if (!open) return;
    setTitle(doc?.title ?? "");
    setDescription(doc?.description ?? "");
    setCategory(doc?.category ?? "contract");
    setEmployee(doc?.employee?.id ?? "");
    setRoles(doc ? [...doc.allowedRoles] : [...ROLES]);
    setIssueDate(doc?.issueDate ?? "");
    setExpiryDate(doc?.expiryDate ?? "");
    setFile(null);
    setFileError(null);
    setErrors({});
    setFormError(null);
  }, [open, doc]);

  const validateFile = (selected: File | null): string | null => {
    if (!selected) return null;
    if (!ACCEPTED_FILE_TYPES.includes(selected.type)) {
      return "Only PDF, DOCX, PNG and JPEG files are allowed.";
    }
    if (selected.size > MAX_UPLOAD_MB * 1024 * 1024) {
      return `Files must be ${MAX_UPLOAD_MB} MB or smaller.`;
    }
    return null;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setFileError(null);

    if (!doc) {
      const fileProblem = validateFile(file);
      if (fileProblem) {
        setFileError(fileProblem);
        return;
      }
    }

    const metadata = {
      title,
      description,
      category,
      employee: employee || null,
      allowedRoles: roles,
      issueDate: issueDate || undefined,
      expiryDate: expiryDate || undefined,
    };
    const parsed = (doc ? updateDocumentSchema : documentMetadataSchema).safeParse(metadata);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }

    setSaving(true);
    try {
      if (doc) {
        await apiPatch(`/documents/${doc.id}`, parsed.data);
        toast.success("Document updated.");
      } else {
        const formData = new FormData();
        formData.append("title", title.trim());
        formData.append("description", description.trim());
        formData.append("category", category);
        formData.append("employee", employee);
        formData.append("allowedRoles", JSON.stringify(parsed.data.allowedRoles));
        formData.append("issueDate", issueDate);
        formData.append("expiryDate", expiryDate);
        if (file) formData.append("file", file);
        await apiPost("/documents", formData);
        toast.success("Document added.");
      }
      onSaved();
      onClose();
    } catch (caught) {
      const serverErrors = mergeErrors({}, caught);
      if (serverErrors.file) setFileError(serverErrors.file);
      setErrors(serverErrors);
      setFormError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={doc ? "Edit document" : "Add document"}
      description={
        doc
          ? "Update the document metadata and visibility."
          : "Store document details, and optionally upload the file. Allowed: PDF, DOCX, PNG, JPEG up to 5 MB."
      }
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="document-form" loading={saving}>
            {doc ? "Save changes" : "Add document"}
          </Button>
        </>
      }
    >
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form id="document-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Title" htmlFor="docTitle" error={errors.title} required>
          <Input
            id="docTitle"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            invalid={!!errors.title}
            placeholder="Example: Employment contract – Jane Doe"
            required
          />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="docCategory" error={errors.category} required>
            <Select
              id="docCategory"
              value={category}
              onChange={(event) => setCategory(event.target.value as DocumentCategory)}
            >
              {DOCUMENT_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {titleCase(item)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Related employee" htmlFor="docEmployee" error={errors.employee} hint="Leave empty for company-wide documents">
            <Select id="docEmployee" value={employee} onChange={(event) => setEmployee(event.target.value)}>
              <option value="">Company-wide (no specific employee)</option>
              {doc?.employee && !employees.some((item) => item.id === doc.employee?.id) ? (
                <option value={doc.employee.id}>{doc.employee.fullName ?? "Current employee"} (archived)</option>
              ) : null}
              {employees.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.fullName} ({item.employeeId})
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <RoleCheckboxes value={roles} onChange={setRoles} error={errors.allowedRoles} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Issue date" htmlFor="docIssue" error={errors.issueDate}>
            <Input id="docIssue" type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
          </Field>
          <Field label="Expiry date" htmlFor="docExpiry" error={errors.expiryDate}>
            <Input id="docExpiry" type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} />
          </Field>
        </div>
        <Field label="Description" htmlFor="docDescription" error={errors.description}>
          <Textarea
            id="docDescription"
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            invalid={!!errors.description}
          />
        </Field>
        {!doc ? (
          <div>
            <label htmlFor="docFile" className="label-base">
              File
            </label>
            <input
              key={fileInputKey}
              id="docFile"
              type="file"
              accept=".pdf,.docx,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(event) => {
                const selected = event.target.files?.[0] ?? null;
                setFile(selected);
                setFileError(validateFile(selected));
              }}
              className="block w-full text-sm text-slate-600 dark:text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 dark:file:bg-brand-900/30 file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand-700 dark:file:text-brand-300 hover:file:bg-brand-100"
            />
            {fileError ? (
              <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
                {fileError}
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Optional. PDF, DOCX, PNG or JPEG, up to {MAX_UPLOAD_MB} MB. Metadata-only records are allowed.
              </p>
            )}
          </div>
        ) : (
          <p className="rounded-lg bg-slate-50 dark:bg-slate-900 px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
            {doc.file
              ? `Attached file: ${doc.file.originalName} (${formatFileSize(doc.file.size)}). Files cannot be replaced here.`
              : "No file is attached to this document. To attach one, add a new document."}
          </p>
        )}
      </form>
    </Modal>
  );
}

export default function DocumentsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = user?.role === "admin" || user?.role === "hr";

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DocumentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, category]);

  const employees = useApiData<EmployeeOption[]>(
    () =>
      canManage
        ? apiGet<EmployeeOption[]>("/employees/options")
            .then((response) => response.data)
            .catch(() => [])
        : Promise.resolve([]),
    [canManage],
    [],
  );

  const { data, loading, error, reload } = useApiData<{ items: DocumentRecord[]; meta: PaginationMeta }>(
    () =>
      apiGet<DocumentRecord[]>("/documents", {
        page,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
        category: category || undefined,
      }).then((response) => ({
        items: response.data,
        meta: response.meta ?? { page, limit: PAGE_SIZE, total: 0, totalPages: 1 },
      })),
    [page, debouncedSearch, category],
    { items: [], meta: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 } },
  );

  const hasFilters = !!(search || category);

  const download = async (doc: DocumentRecord) => {
    setDownloadingId(doc.id);
    try {
      await apiDownload(`/documents/${doc.id}/download`);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setDownloadingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiDelete(`/documents/${deleteTarget.id}`);
      toast.success("Document deleted.");
      setDeleteTarget(null);
      reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setDeleting(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (doc: DocumentRecord) => {
    setEditing(doc);
    setFormOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Documents"
        description={
          canManage
            ? "Manage employee document metadata, role-based visibility and optional file uploads."
            : "Documents shared with your role or linked to your employee record. Only authorised roles can see each file."
        }
        actions={
          canManage ? (
            <Button icon={Plus} onClick={openCreate}>
              Add document
            </Button>
          ) : null
        }
      />

      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 dark:border-slate-700 p-4">
          <div className="relative min-w-48 flex-1">
            <label htmlFor="docSearch" className="sr-only">
              Search documents
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <Input
              id="docSearch"
              type="search"
              placeholder="Search by title or description"
              className="pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <Field label="Category" htmlFor="docCategoryFilter" className="w-full sm:w-auto">
            <Select
              id="docCategoryFilter"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="sm:w-48"
            >
              <option value="">All categories</option>
              {DOCUMENT_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {titleCase(item)}
                </option>
              ))}
            </Select>
          </Field>
          {hasFilters ? (
            <Button
              variant="ghost"
              size="sm"
              className="mb-0.5"
              onClick={() => {
                setSearch("");
                setCategory("");
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>

        {loading && data.items.length === 0 ? (
          <LoadingState label="Loading documents…" />
        ) : error && data.items.length === 0 ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={hasFilters ? "No documents match your filters" : "No documents yet"}
            description={
              hasFilters
                ? "Try a different search term or category."
                : canManage
                  ? "Add a document to share policies, contracts or certificates."
                  : "Documents shared with you will appear here."
            }
            action={
              canManage && !hasFilters ? (
                <Button icon={Plus} onClick={openCreate}>
                  Add document
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <TableWrap>
              <table className="table-base">
                <thead className="table-head">
                  <tr>
                    <th scope="col" className="table-th">Document</th>
                    <th scope="col" className="table-th hidden md:table-cell">Related to</th>
                    <th scope="col" className="table-th hidden lg:table-cell">Visible to</th>
                    <th scope="col" className="table-th hidden xl:table-cell">Dates</th>
                    <th scope="col" className="table-th">File</th>
                    <th scope="col" className="table-th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.items.map((doc) => (
                    <tr key={doc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                      <td className="table-td">
                        <div className="flex items-start gap-3">
                          <span className="mt-0.5 rounded-lg bg-brand-50 dark:bg-brand-900/30 p-2 text-brand-600 dark:text-brand-400">
                            <FileText className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{doc.title}</p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{titleCase(doc.category)}</p>
                            {doc.description ? (
                              <p className="mt-0.5 max-w-md text-xs text-slate-500 dark:text-slate-400">{doc.description}</p>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="table-td hidden md:table-cell">
                        {doc.employee ? (
                          <>
                            <p className="text-sm text-slate-800 dark:text-slate-200">{doc.employee.fullName ?? "Employee"}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{doc.employee.employeeId ?? ""}</p>
                          </>
                        ) : (
                          <span className="text-xs text-slate-500 dark:text-slate-400">Company-wide</span>
                        )}
                      </td>
                      <td className="table-td hidden lg:table-cell">
                        <div className="flex flex-wrap gap-1">
                          {doc.allowedRoles.map((role) => (
                            <Badge key={role} color="slate">
                              {roleLabel(role)}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="table-td hidden whitespace-nowrap xl:table-cell">
                        <p className="text-xs text-slate-600 dark:text-slate-400">Issued: {formatDate(doc.issueDate)}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Expires: {formatDate(doc.expiryDate)}</p>
                      </td>
                      <td className="table-td">
                        {doc.file ? (
                          <div>
                            <p className="max-w-40 truncate text-xs font-medium text-slate-700 dark:text-slate-300" title={doc.file.originalName}>
                              {doc.file.originalName}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{formatFileSize(doc.file.size)}</p>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 dark:text-slate-500">No file</span>
                        )}
                      </td>
                      <td className="table-td">
                        <div className="flex items-center justify-end gap-1.5">
                          {doc.file ? (
                            <Button
                              variant="outline"
                              size="sm"
                              icon={Download}
                              loading={downloadingId === doc.id}
                              onClick={() => download(doc)}
                              aria-label={`Download ${doc.title}`}
                            >
                              <span className="hidden sm:inline">Download</span>
                            </Button>
                          ) : null}
                          {canManage ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(doc)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                                aria-label={`Edit ${doc.title}`}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(doc)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/30"
                                aria-label={`Delete ${doc.title}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <Pagination meta={data.meta} onPageChange={setPage} itemLabel="documents" />
          </>
        )}
      </Card>

      {canManage ? (
        <DocumentFormModal
          open={formOpen}
          doc={editing}
          employees={employees.data}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSaved={reload}
        />
      ) : null}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete document"
        message={
          deleteTarget ? (
            <>
              Delete <strong>{deleteTarget.title}</strong>? The stored file (if any) is removed as well. This cannot
              be undone.
            </>
          ) : null
        }
        confirmLabel="Delete document"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

