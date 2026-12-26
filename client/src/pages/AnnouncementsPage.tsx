import { useEffect, useState, type FormEvent } from "react";
import { Megaphone, Pencil, Pin, Plus, Trash2 } from "lucide-react";
import type { Role } from "@ems/shared";
import { ROLES, announcementSchema } from "@ems/shared";
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage, type PaginationMeta } from "../lib/api";
import { formatDate, formatDateTime, roleLabel, toDateTimeLocal } from "../lib/cn";
import { mergeErrors, zodFieldErrors } from "../lib/validation";
import { useApiData } from "../hooks/useApiData";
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
  Textarea,
  type BadgeColor,
} from "../components/ui";
import type { Announcement } from "../types";

const PAGE_SIZE = 6;

function deliveryStatus(announcement: Announcement): { label: string; color: BadgeColor } {
  const now = Date.now();
  if (!announcement.isActive) return { label: "Inactive", color: "slate" };
  if (new Date(announcement.publishAt).getTime() > now) return { label: "Scheduled", color: "amber" };
  if (announcement.expiresAt && new Date(announcement.expiresAt).getTime() <= now) return { label: "Expired", color: "slate" };
  return { label: "Published", color: "green" };
}

function AnnouncementFormModal({
  open,
  announcement,
  onClose,
  onSaved,
}: {
  open: boolean;
  announcement: Announcement | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [roles, setRoles] = useState<Role[]>([...ROLES]);
  const [priority, setPriority] = useState<"normal" | "high">("normal");
  const [pinned, setPinned] = useState(false);
  const [publishAt, setPublishAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(announcement?.title ?? "");
    setBody(announcement?.body ?? "");
    setRoles(announcement ? [...announcement.audienceRoles] : [...ROLES]);
    setPriority(announcement?.priority ?? "normal");
    setPinned(announcement?.pinned ?? false);
    setPublishAt(announcement ? toDateTimeLocal(announcement.publishAt) : "");
    setExpiresAt(announcement?.expiresAt ? toDateTimeLocal(announcement.expiresAt) : "");
    setIsActive(announcement?.isActive ?? true);
    setErrors({});
    setFormError(null);
  }, [open, announcement]);

  const toggleRole = (role: Role) => {
    setRoles((current) =>
      current.includes(role) ? current.filter((item) => item !== role) : [...current, role],
    );
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const payload = {
      title,
      body,
      audienceRoles: roles,
      priority,
      pinned,
      publishAt: publishAt ? new Date(publishAt).toISOString() : "",
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : "",
      isActive,
    };
    const parsed = announcementSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      const data = {
        ...parsed.data,
        publishAt: parsed.data.publishAt || undefined,
        expiresAt: parsed.data.expiresAt || undefined,
      };
      if (announcement) {
        await apiPatch(`/announcements/${announcement.id}`, data);
        toast.success("Announcement updated.");
      } else {
        await apiPost("/announcements", data);
        toast.success("Announcement published.");
      }
      onSaved();
      onClose();
    } catch (caught) {
      setErrors(mergeErrors({}, caught));
      setFormError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={announcement ? "Edit announcement" : "New announcement"}
      description="Choose which roles can see the announcement and when it is published."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="announcement-form" loading={saving}>
            {announcement ? "Save changes" : "Publish announcement"}
          </Button>
        </>
      }
    >
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form id="announcement-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Title" htmlFor="announcementTitle" error={errors.title} required>
          <Input
            id="announcementTitle"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            invalid={!!errors.title}
            required
          />
        </Field>
        <Field label="Message" htmlFor="announcementBody" error={errors.body} required>
          <Textarea
            id="announcementBody"
            rows={5}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            invalid={!!errors.body}
            required
          />
        </Field>
        <fieldset>
          <legend className="label-base">
            Audience roles <span className="text-rose-600 dark:text-rose-400">*</span>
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
                  checked={roles.includes(role)}
                  onChange={() => toggleRole(role)}
                />
                {roleLabel(role)}
              </label>
            ))}
          </div>
          {errors.audienceRoles ? (
            <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">{errors.audienceRoles}</p>
          ) : null}
        </fieldset>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Priority" htmlFor="announcementPriority" error={errors.priority}>
            <Select
              id="announcementPriority"
              value={priority}
              onChange={(event) => setPriority(event.target.value as "normal" | "high")}
            >
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </Select>
          </Field>
          <Field label="Publish at" htmlFor="announcementPublish" error={errors.publishAt} hint="Leave empty to publish now">
            <Input
              id="announcementPublish"
              type="datetime-local"
              value={publishAt}
              onChange={(event) => setPublishAt(event.target.value)}
              invalid={!!errors.publishAt}
            />
          </Field>
          <Field label="Expires at" htmlFor="announcementExpires" error={errors.expiresAt} hint="Optional">
            <Input
              id="announcementExpires"
              type="datetime-local"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
              invalid={!!errors.expiresAt}
            />
          </Field>
        </div>
        <div className="flex flex-wrap gap-6">
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
              checked={pinned}
              onChange={(event) => setPinned(event.target.checked)}
            />
            Pin to the top
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
            />
            Active (uncheck to hide from everyone)
          </label>
        </div>
      </form>
    </Modal>
  );
}

export default function AnnouncementsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = user?.role === "admin" || user?.role === "hr";

  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { data, loading, error, reload } = useApiData<{ items: Announcement[]; meta: PaginationMeta }>(
    () =>
      apiGet<Announcement[]>("/announcements", { page, limit: PAGE_SIZE }).then((response) => ({
        items: response.data,
        meta: response.meta ?? { page, limit: PAGE_SIZE, total: 0, totalPages: 1 },
      })),
    [page],
    { items: [], meta: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 } },
  );

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (announcement: Announcement) => {
    setEditing(announcement);
    setFormOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiDelete(`/announcements/${deleteTarget.id}`);
      toast.success("Announcement deleted.");
      setDeleteTarget(null);
      reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Announcements"
        description={
          canManage
            ? "Share company news. Each announcement is shown only to the roles you choose."
            : "Company news and updates for your role."
        }
        actions={
          canManage ? (
            <Button icon={Plus} onClick={openCreate}>
              New announcement
            </Button>
          ) : null
        }
      />

      {loading && data.items.length === 0 ? (
        <Card>
          <LoadingState label="Loading announcements…" />
        </Card>
      ) : error && data.items.length === 0 ? (
        <Card>
          <ErrorState message={error.message} onRetry={reload} />
        </Card>
      ) : data.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={Megaphone}
            title="No announcements yet"
            description={
              canManage
                ? "Publish an announcement to share news with your team."
                : "Announcements for your role will appear here."
            }
            action={
              canManage ? (
                <Button icon={Plus} onClick={openCreate}>
                  New announcement
                </Button>
              ) : null
            }
          />
        </Card>
      ) : (
        <>
          <div className="space-y-4">
            {data.items.map((announcement) => {
              const status = deliveryStatus(announcement);
              return (
                <Card key={announcement.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {announcement.pinned ? (
                          <Badge color="brand">
                            <Pin className="h-3 w-3" aria-hidden="true" /> Pinned
                          </Badge>
                        ) : null}
                        {announcement.priority === "high" ? <Badge color="amber">High priority</Badge> : null}
                        {announcement.audienceRoles.map((role) => (
                          <Badge key={role} color="slate">
                            {roleLabel(role)}
                          </Badge>
                        ))}
                        {canManage ? <Badge color={status.color}>{status.label}</Badge> : null}
                      </div>
                      <h2 className="mt-2 text-lg font-semibold text-slate-900 dark:text-slate-100">{announcement.title}</h2>
                      <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-slate-600 dark:text-slate-400">
                        {announcement.body}
                      </p>
                      <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
                        {announcement.author?.name ?? "People team"} · Published {formatDateTime(announcement.publishAt)}
                        {announcement.expiresAt ? ` · Expires ${formatDate(announcement.expiresAt)}` : ""}
                      </p>
                    </div>
                    {canManage ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(announcement)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          aria-label={`Edit ${announcement.title}`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(announcement)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/30"
                          aria-label={`Delete ${announcement.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                        </button>
                      </div>
                    ) : null}
                  </div>
                </Card>
              );
            })}
          </div>
          <Card className="mt-4">
            <Pagination meta={data.meta} onPageChange={setPage} itemLabel="announcements" />
          </Card>
        </>
      )}

      {canManage ? (
        <AnnouncementFormModal
          open={formOpen}
          announcement={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSaved={reload}
        />
      ) : null}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete announcement"
        message={
          deleteTarget ? (
            <>
              Delete <strong>{deleteTarget.title}</strong>? Employees will no longer see it. This cannot be undone.
            </>
          ) : null
        }
        confirmLabel="Delete announcement"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
