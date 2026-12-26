import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Briefcase,
  Building2,
  CalendarDays,
  Mail,
  Pencil,
  Phone,
  ShieldAlert,
  User as UserIcon,
  Users,
} from "lucide-react";
import { apiGet, apiPost, errorMessage } from "../lib/api";
import { formatDate } from "../lib/cn";
import { useApiData } from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  LoadingState,
  SectionTitle,
  StatusBadge,
} from "../components/ui";
import type { EmployeeDetail } from "../types";

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <dt className="text-sm text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="text-sm font-medium break-words text-slate-900 dark:text-slate-100 sm:max-w-[60%] sm:text-right">{value}</dd>
    </div>
  );
}

export default function EmployeeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const toast = useToast();
  const canManage = user?.role === "admin" || user?.role === "hr";
  const [dialog, setDialog] = useState<"archive" | "restore" | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: employee, loading, error, reload } = useApiData<EmployeeDetail | null>(
    () =>
      id
        ? apiGet<EmployeeDetail>(`/employees/${id}`).then((response) => response.data)
        : Promise.resolve(null),
    [id],
    null,
  );

  const confirmAction = async () => {
    if (!dialog || !employee) return;
    setBusy(true);
    try {
      await apiPost(`/employees/${employee.id}/${dialog}`, {});
      toast.success(dialog === "archive" ? "Employee archived." : "Employee restored.");
      setDialog(null);
      reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  if (loading && !employee) return <LoadingState label="Loading employee profile…" />;

  if (error && !employee) {
    const forbidden = error.status === 403;
    return (
      <div>
        <Link to="/employees" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to employees
        </Link>
        <Card className="p-6">
          <ErrorState
            message={
              forbidden
                ? "You do not have access to this employee record. Only HR, administrators, the employee and their direct manager can view it."
                : error.message
            }
            onRetry={reload}
          />
        </Card>
      </div>
    );
  }

  if (!employee) return null;

  const isSelf = user?.employee?.id === employee.id;
  const managerName = employee.manager?.fullName;

  return (
    <div>
      <Link
        to="/employees"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to employees
      </Link>

      <Card className="mb-6 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <Avatar name={employee.fullName} className="h-14 w-14 text-base" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">{employee.fullName}</h1>
                <StatusBadge status={employee.employmentStatus} />
                {employee.archivedAt ? <Badge color="slate">Archived</Badge> : null}
              </div>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {employee.jobTitle?.title ?? "No job title"} · {employee.department?.name ?? "No department"}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">{employee.employeeId}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {canManage ? (
              <>
                <Link
                  to={`/employees/${employee.id}/edit`}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
                </Link>
                {employee.archivedAt ? (
                  <Button variant="outline" icon={ArchiveRestore} onClick={() => setDialog("restore")}>
                    Restore
                  </Button>
                ) : (
                  <Button variant="danger-outline" icon={Archive} onClick={() => setDialog("archive")}>
                    Archive
                  </Button>
                )}
              </>
            ) : isSelf ? (
              <Link
                to="/profile"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" /> Edit my contact details
              </Link>
            ) : null}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <SectionTitle title="Employment" />
          <dl className="divide-y divide-slate-100 dark:divide-slate-800">
            <InfoRow
              label="Department"
              value={
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                  {employee.department?.name ?? "—"}
                </span>
              }
            />
            <InfoRow
              label="Job title"
              value={
                <span className="inline-flex items-center gap-1.5">
                  <Briefcase className="h-4 w-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                  {employee.jobTitle?.title ?? "—"}
                </span>
              }
            />
            <InfoRow
              label="Manager"
              value={
                managerName ? (
                  canManage ? (
                    <Link to={`/employees/${employee.manager?.id}`} className="text-brand-700 dark:text-brand-300 hover:underline">
                      {managerName} <span className="font-normal text-slate-500 dark:text-slate-400">({employee.manager?.employeeId})</span>
                    </Link>
                  ) : (
                    <span>
                      {managerName}{" "}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        {employee.manager?.jobTitle?.title ? `· ${employee.manager.jobTitle.title}` : ""}
                      </span>
                    </span>
                  )
                ) : (
                  "No manager assigned"
                )
              }
            />
            <InfoRow label="Employment status" value={<StatusBadge status={employee.employmentStatus} />} />
            <InfoRow
              label="Start date"
              value={
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                  {formatDate(employee.hireDate)}
                </span>
              }
            />
            <InfoRow label="Work email" value={employee.email} />
          </dl>
        </Card>

        <Card className="p-5">
          <SectionTitle title="Contact details" />
          <dl className="divide-y divide-slate-100 dark:divide-slate-800">
            <InfoRow
              label="Email"
              value={
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-4 w-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                  {employee.email}
                </span>
              }
            />
            <InfoRow
              label="Phone"
              value={
                employee.phone ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="h-4 w-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                    {employee.phone}
                  </span>
                ) : (
                  "Not shared"
                )
              }
            />
            <InfoRow label="Address" value={employee.address || "Not shared"} />
          </dl>
          {!employee.phone && !employee.address && !employee.dateOfBirth && !employee.emergencyContact ? (
            <p className="mt-3 flex items-start gap-2 rounded-lg bg-slate-50 dark:bg-slate-900 px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Personal details are only shown to HR, administrators, the employee and their direct manager.
            </p>
          ) : null}
        </Card>

        <Card className="p-5">
          <SectionTitle title="Personal details" description="Private — visible to authorised roles only" />
          <dl className="divide-y divide-slate-100 dark:divide-slate-800">
            <InfoRow label="Date of birth" value={formatDate(employee.dateOfBirth)} />
          </dl>
          <h3 className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200">
            <UserIcon className="h-4 w-4 text-slate-400 dark:text-slate-500" aria-hidden="true" /> Emergency contact
          </h3>
          {employee.emergencyContact ? (
            <dl className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">
              <InfoRow label="Name" value={employee.emergencyContact.name} />
              <InfoRow label="Relationship" value={employee.emergencyContact.relationship || "—"} />
              <InfoRow label="Phone" value={employee.emergencyContact.phone} />
            </dl>
          ) : (
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No emergency contact on file.</p>
          )}
        </Card>

        <Card className="p-5">
          <SectionTitle title="Reporting line" />
          {employee.manager ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 p-4">
              <div className="flex items-center gap-3">
                <Avatar name={employee.manager.fullName} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{employee.manager.fullName}</p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {employee.manager.jobTitle?.title ?? "Manager"} · {employee.manager.employeeId}
                  </p>
                </div>
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                {employee.fullName} reports directly to {employee.manager.firstName}.
              </p>
            </div>
          ) : (
            <p className="rounded-lg bg-slate-50 dark:bg-slate-900 px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
              No manager is assigned. This employee is at the top of their reporting line.
            </p>
          )}
          <dl className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            <InfoRow label="Record created" value={formatDate(employee.createdAt)} />
            <InfoRow label="Last updated" value={formatDate(employee.updatedAt)} />
          </dl>
        </Card>
      </div>

      <ConfirmDialog
        open={!!dialog}
        title={dialog === "archive" ? "Archive employee" : "Restore employee"}
        message={
          dialog === "archive" ? (
            <>
              <p>
                Archive <strong>{employee.fullName}</strong> ({employee.employeeId})?
              </p>
              <p className="mt-2">
                The record will be marked as terminated, hidden from the directory, and any linked sign-in account
                will be deactivated. You can restore the record later.
              </p>
            </>
          ) : (
            <>
              <p>
                Restore <strong>{employee.fullName}</strong> ({employee.employeeId})?
              </p>
              <p className="mt-2">The record will become active again and visible in the directory.</p>
            </>
          )
        }
        confirmLabel={dialog === "archive" ? "Archive employee" : "Restore employee"}
        tone={dialog === "archive" ? "danger" : "primary"}
        loading={busy}
        onConfirm={confirmAction}
        onCancel={() => setDialog(null)}
      />
    </div>
  );
}

