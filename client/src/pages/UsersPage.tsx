import { useEffect, useState, type FormEvent } from "react";
import { KeyRound, Pencil, Plus, Search, ShieldCheck, UserCheck, UserX } from "lucide-react";
import type { Role } from "@ems/shared";
import { ROLES, createUserSchema, resetPasswordSchema, updateUserSchema } from "@ems/shared";
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage, type PaginationMeta } from "../lib/api";
import { formatDateTime, roleLabel } from "../lib/cn";
import { mergeErrors, zodFieldErrors } from "../lib/validation";
import { useApiData, useDebouncedValue } from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  Alert,
  Avatar,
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
} from "../components/ui";
import type { EmployeeOption, UserAccount } from "../types";

const PAGE_SIZE = 8;

interface UserFormState {
  name: string;
  email: string;
  role: Role;
  employee: string;
  isActive: boolean;
  password: string;
}

const EMPTY_USER_FORM: UserFormState = {
  name: "",
  email: "",
  role: "employee",
  employee: "",
  isActive: true,
  password: "",
};

function UserFormModal({
  open,
  editing,
  employees,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: UserAccount | null;
  employees: EmployeeOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<UserFormState>(EMPTY_USER_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      editing
        ? {
            name: editing.name,
            email: editing.email,
            role: editing.role,
            employee: editing.employee?.id ?? "",
            isActive: editing.isActive,
            password: "",
          }
        : EMPTY_USER_FORM,
    );
    setErrors({});
    setFormError(null);
  }, [open, editing]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const payload = {
      name: form.name,
      email: form.email,
      role: form.role,
      employee: form.employee || null,
      ...(editing ? { isActive: form.isActive } : { password: form.password }),
    };
    const parsed = (editing ? updateUserSchema : createUserSchema).safeParse(payload);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await apiPatch(`/users/${editing.id}`, parsed.data);
        toast.success("User account updated.");
      } else {
        await apiPost("/users", parsed.data);
        toast.success("User account created.");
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
      title={editing ? "Edit user account" : "New user account"}
      description={
        editing
          ? "Change the role, linked employee or account status. Role changes are written to the audit log."
          : "Create sign-in credentials and choose what the account can access."
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="user-form" loading={saving}>
            {editing ? "Save changes" : "Create account"}
          </Button>
        </>
      }
    >
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form id="user-form" onSubmit={submit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="userName" error={errors.name} required>
            <Input
              id="userName"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              invalid={!!errors.name}
              autoComplete="off"
              required
            />
          </Field>
          <Field label="Work email" htmlFor="userEmail" error={errors.email} required>
            <Input
              id="userEmail"
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              invalid={!!errors.email}
              autoComplete="off"
              required
            />
          </Field>
        </div>
        {!editing ? (
          <Field
            label="Temporary password"
            htmlFor="userPassword"
            error={errors.password}
            required
            hint="At least 8 characters with a letter and a number. Share it securely; the user can change it later."
          >
            <Input
              id="userPassword"
              type="text"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              invalid={!!errors.password}
              autoComplete="new-password"
              required
            />
          </Field>
        ) : null}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Role" htmlFor="userRole" error={errors.role} required>
            <Select
              id="userRole"
              value={form.role}
              onChange={(event) => setForm({ ...form, role: event.target.value as Role })}
            >
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {roleLabel(role)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Linked employee record"
            htmlFor="userEmployee"
            error={errors.employee}
            hint="Required for self-service: attendance, leave requests and own payroll"
          >
            <Select
              id="userEmployee"
              value={form.employee}
              onChange={(event) => setForm({ ...form, employee: event.target.value })}
            >
              <option value="">Not linked</option>
              {editing?.employee && !employees.some((item) => item.id === editing.employee?.id) ? (
                <option value={editing.employee.id}>
                  {editing.employee.fullName ?? "Current employee"} (unavailable)
                </option>
              ) : null}
              {employees.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.fullName} ({item.employeeId})
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {editing ? (
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
              checked={form.isActive}
              onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
            />
            Account is active (can sign in)
          </label>
        ) : null}
        <div className="rounded-lg bg-slate-50 dark:bg-slate-900 px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
          <strong className="text-slate-600 dark:text-slate-400">Role summary:</strong> Administrators manage users and roles. HR manages
          people records, leave, attendance and payroll. Managers view their direct reports, approve their leave and
          write reviews. Employees use self-service for their own profile, attendance, leave and documents.
        </div>
      </form>
    </Modal>
  );
}

function ResetPasswordModal({
  target,
  onClose,
  onReset,
}: {
  target: UserAccount | null;
  onClose: () => void;
  onReset: () => void;
}) {
  const toast = useToast();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNewPassword("");
    setConfirmPassword("");
    setErrors({});
    setFormError(null);
  }, [target]);

  if (!target) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const parsed = resetPasswordSchema.safeParse({ newPassword });
    const nextErrors = parsed.success ? {} : zodFieldErrors(parsed.error.issues);
    if (confirmPassword !== newPassword) nextErrors.confirmPassword = "Passwords do not match.";
    if (Object.keys(nextErrors).length > 0 || !parsed.success) {
      setErrors(nextErrors);
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      const response = await apiPost<{ message: string }>(`/users/${target.id}/reset-password`, parsed.data);
      toast.success(response.data.message);
      onReset();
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
      open={!!target}
      onClose={saving ? () => undefined : onClose}
      title="Reset password"
      description={`${target.name} (${target.email})`}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="reset-password-form" loading={saving} icon={KeyRound}>
            Reset password
          </Button>
        </>
      }
    >
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form id="reset-password-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="New password" htmlFor="resetNewPassword" error={errors.newPassword} required hint="At least 8 characters with a letter and a number">
          <Input
            id="resetNewPassword"
            type="text"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            invalid={!!errors.newPassword}
            autoComplete="new-password"
            required
          />
        </Field>
        <Field label="Confirm new password" htmlFor="resetConfirmPassword" error={errors.confirmPassword} required>
          <Input
            id="resetConfirmPassword"
            type="text"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            invalid={!!errors.confirmPassword}
            autoComplete="new-password"
            required
          />
        </Field>
        <p className="rounded-lg bg-amber-50 dark:bg-amber-900/30 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          Resetting the password signs this user out of all active sessions.
        </p>
      </form>
    </Modal>
  );
}

export default function UsersPage() {
  const { user: currentUser, refresh } = useAuth();
  const toast = useToast();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [roleFilter, setRoleFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserAccount | null>(null);
  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [toggleTarget, setToggleTarget] = useState<UserAccount | null>(null);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, roleFilter, activeFilter]);

  const employees = useApiData<EmployeeOption[]>(
    () =>
      apiGet<EmployeeOption[]>("/employees/options")
        .then((response) => response.data)
        .catch(() => []),
    [],
    [],
  );

  const { data, loading, error, reload } = useApiData<{ items: UserAccount[]; meta: PaginationMeta }>(
    () =>
      apiGet<UserAccount[]>("/users", {
        page,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
        role: roleFilter || undefined,
        isActive: activeFilter || undefined,
      }).then((response) => ({
        items: response.data,
        meta: response.meta ?? { page, limit: PAGE_SIZE, total: 0, totalPages: 1 },
      })),
    [page, debouncedSearch, roleFilter, activeFilter],
    { items: [], meta: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 } },
  );

  const hasFilters = !!(search || roleFilter || activeFilter);

  const afterChange = () => {
    reload();
    void refresh();
  };

  const confirmToggle = async () => {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      if (toggleTarget.isActive) {
        await apiDelete(`/users/${toggleTarget.id}`);
        toast.success(`${toggleTarget.name}'s account was deactivated.`);
      } else {
        await apiPatch(`/users/${toggleTarget.id}`, { isActive: true });
        toast.success(`${toggleTarget.name}'s account was reactivated.`);
      }
      setToggleTarget(null);
      afterChange();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setToggling(false);
    }
  };

  const roleColors: Record<Role, "brand" | "blue" | "violet" | "slate"> = {
    admin: "brand",
    hr: "blue",
    manager: "violet",
    employee: "slate",
  };

  return (
    <div>
      <PageHeader
        title="Users & Roles"
        description="Create sign-in accounts, assign roles and link accounts to employee records."
        actions={
          <Button
            icon={Plus}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            New user
          </Button>
        }
      />

      <div className="mb-5">
        <Alert tone="info" title="How access works">
          Role permissions are enforced on the server for every request. Accounts without a linked employee record can
          still use role features, but cannot clock in, request leave or see their own payroll.
        </Alert>
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 dark:border-slate-700 p-4">
          <div className="relative min-w-48 flex-1">
            <label htmlFor="userSearch" className="sr-only">
              Search users
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <Input
              id="userSearch"
              type="search"
              placeholder="Search by name or email"
              className="pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <Field label="Role" htmlFor="userRoleFilter" className="w-full sm:w-auto">
            <Select
              id="userRoleFilter"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              className="sm:w-44"
            >
              <option value="">All roles</option>
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {roleLabel(role)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="userActiveFilter" className="w-full sm:w-auto">
            <Select
              id="userActiveFilter"
              value={activeFilter}
              onChange={(event) => setActiveFilter(event.target.value)}
              className="sm:w-40"
            >
              <option value="">All statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </Select>
          </Field>
          {hasFilters ? (
            <Button
              variant="ghost"
              size="sm"
              className="mb-0.5"
              onClick={() => {
                setSearch("");
                setRoleFilter("");
                setActiveFilter("");
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>

        {loading && data.items.length === 0 ? (
          <LoadingState label="Loading user accounts…" />
        ) : error && data.items.length === 0 ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title={hasFilters ? "No user accounts match your filters" : "No user accounts yet"}
            description={hasFilters ? "Try a different search or clear the filters." : "Create the first user account."}
            action={
              !hasFilters ? (
                <Button
                  icon={Plus}
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                >
                  New user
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
                    <th scope="col" className="table-th">User</th>
                    <th scope="col" className="table-th">Role</th>
                    <th scope="col" className="table-th hidden md:table-cell">Linked employee</th>
                    <th scope="col" className="table-th">Status</th>
                    <th scope="col" className="table-th hidden xl:table-cell">Last sign-in</th>
                    <th scope="col" className="table-th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.items.map((account) => {
                    const isSelf = account.id === currentUser?.id;
                    return (
                      <tr key={account.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                        <td className="table-td">
                          <div className="flex items-center gap-3">
                            <Avatar name={account.name} />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {account.name}
                                {isSelf ? <span className="ml-1.5 text-xs font-normal text-slate-400 dark:text-slate-500">(you)</span> : null}
                              </p>
                              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{account.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="table-td">
                          <Badge color={roleColors[account.role]}>{roleLabel(account.role)}</Badge>
                        </td>
                        <td className="table-td hidden md:table-cell">
                          {account.employee?.fullName ? (
                            <div>
                              <p className="text-sm text-slate-800 dark:text-slate-200">{account.employee.fullName}</p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">{account.employee.employeeId ?? ""}</p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">Not linked</span>
                          )}
                        </td>
                        <td className="table-td">
                          <Badge color={account.isActive ? "green" : "slate"}>
                            {account.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        <td className="table-td hidden whitespace-nowrap xl:table-cell">
                          {formatDateTime(account.lastLoginAt)}
                        </td>
                        <td className="table-td">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(account);
                                setFormOpen(true);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                              aria-label={`Edit ${account.name}`}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setResetTarget(account)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                              aria-label={`Reset password for ${account.name}`}
                            >
                              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Reset
                            </button>
                            {account.isActive ? (
                              <button
                                type="button"
                                onClick={() => setToggleTarget(account)}
                                disabled={isSelf}
                                title={isSelf ? "You cannot deactivate your own account" : "Deactivate account"}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/30 disabled:cursor-not-allowed disabled:text-slate-300 dark:disabled:text-slate-600"
                                aria-label={`Deactivate ${account.name}`}
                              >
                                <UserX className="h-3.5 w-3.5" aria-hidden="true" /> Deactivate
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setToggleTarget(account)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/30"
                                aria-label={`Reactivate ${account.name}`}
                              >
                                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> Reactivate
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableWrap>
            <Pagination meta={data.meta} onPageChange={setPage} itemLabel="users" />
          </>
        )}
      </Card>

      <UserFormModal
        open={formOpen}
        editing={editing}
        employees={employees.data}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={afterChange}
      />
      <ResetPasswordModal target={resetTarget} onClose={() => setResetTarget(null)} onReset={afterChange} />
      <ConfirmDialog
        open={!!toggleTarget}
        title={toggleTarget?.isActive ? "Deactivate user account" : "Reactivate user account"}
        message={
          toggleTarget?.isActive ? (
            <>
              Deactivate <strong>{toggleTarget?.name}</strong> ({toggleTarget?.email})? They will be signed out
              everywhere and cannot sign in again until you reactivate the account.
            </>
          ) : (
            <>
              Reactivate <strong>{toggleTarget?.name}</strong> ({toggleTarget?.email})? They will be able to sign in
              again with their existing password.
            </>
          )
        }
        confirmLabel={toggleTarget?.isActive ? "Deactivate account" : "Reactivate account"}
        tone={toggleTarget?.isActive ? "danger" : "primary"}
        loading={toggling}
        onConfirm={confirmToggle}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
