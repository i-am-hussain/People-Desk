import { useEffect, useState, type FormEvent } from "react";
import { CalendarClock, History, Pencil, Plus } from "lucide-react";
import type { z } from "zod";
import {
  attendanceCorrectionSchema,
  attendanceManualSchema,
  ATTENDANCE_STATUSES,
  type AttendanceCorrectionInput,
  type AttendanceManualInput,
} from "@ems/shared";
import { apiGet, apiPatch, apiPost, errorMessage, type PaginationMeta } from "../lib/api";
import { formatDate, formatDateTime, formatTime, titleCase, toDateTimeLocal, todayInputValue } from "../lib/cn";
import { mergeErrors, zodFieldErrors } from "../lib/validation";
import { useApiData } from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { ClockCard } from "../components/ClockCard";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  TableWrap,
  Textarea,
} from "../components/ui";
import type { AttendanceRecord, EmployeeOption } from "../types";

const PAGE_SIZE = 10;

function CorrectionModal({
  record,
  onClose,
  onSaved,
}: {
  record: AttendanceRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [clockIn, setClockIn] = useState("");
  const [clockOut, setClockOut] = useState("");
  const [status, setStatus] = useState("present");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!record) return;
    setClockIn(toDateTimeLocal(record.clockIn));
    setClockOut(toDateTimeLocal(record.clockOut));
    setStatus(record.status);
    setReason("");
    setErrors({});
    setFormError(null);
  }, [record]);

  if (!record) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const payload: AttendanceCorrectionInput = {
      clockIn: clockIn || undefined,
      clockOut: clockOut || null,
      status: status as AttendanceCorrectionInput["status"],
      reason,
    };
    const parsed = attendanceCorrectionSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      await apiPatch(`/attendance/${record.id}`, {
        clockIn: parsed.data.clockIn ? new Date(parsed.data.clockIn).toISOString() : undefined,
        clockOut: parsed.data.clockOut ? new Date(parsed.data.clockOut).toISOString() : null,
        status: parsed.data.status,
        reason: parsed.data.reason,
      });
      toast.success("Attendance record corrected. The change was added to its history.");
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
      open={!!record}
      onClose={saving ? () => undefined : onClose}
      title="Correct attendance record"
      description={`${record.employee.fullName ?? "Employee"} · ${formatDate(record.date)}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="correction-form" loading={saving}>
            Save correction
          </Button>
        </>
      }
    >
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form id="correction-form" onSubmit={submit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Clock in" htmlFor="corrClockIn" error={errors.clockIn}>
            <Input
              id="corrClockIn"
              type="datetime-local"
              value={clockIn}
              onChange={(event) => setClockIn(event.target.value)}
              invalid={!!errors.clockIn}
            />
          </Field>
          <Field label="Clock out" htmlFor="corrClockOut" error={errors.clockOut} hint="Leave empty to flag as incomplete">
            <Input
              id="corrClockOut"
              type="datetime-local"
              value={clockOut}
              onChange={(event) => setClockOut(event.target.value)}
              invalid={!!errors.clockOut}
            />
          </Field>
        </div>
        <Field label="Status" htmlFor="corrStatus" error={errors.status} required>
          <Select id="corrStatus" value={status} onChange={(event) => setStatus(event.target.value)}>
            {ATTENDANCE_STATUSES.map((item) => (
              <option key={item} value={item}>
                {titleCase(item)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reason for correction" htmlFor="corrReason" error={errors.reason} required hint="Stored in the history of this record and the audit log.">
          <Textarea
            id="corrReason"
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            invalid={!!errors.reason}
            placeholder="Example: Badge reader was offline; verified with the team lead."
            required
          />
        </Field>
        <div className="rounded-lg bg-slate-50 dark:bg-slate-900 px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
          Current: {titleCase(record.status)} · in {formatTime(record.clockIn)} · out {formatTime(record.clockOut)}
          {record.isIncomplete ? " · Incomplete" : ""}
        </div>
      </form>
    </Modal>
  );
}

function ManualEntryModal({
  open,
  employees,
  onClose,
  onSaved,
}: {
  open: boolean;
  employees: EmployeeOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [employee, setEmployee] = useState("");
  const [date, setDate] = useState(todayInputValue());
  const [clockIn, setClockIn] = useState("");
  const [clockOut, setClockOut] = useState("");
  const [status, setStatus] = useState("present");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEmployee("");
    setDate(todayInputValue());
    setClockIn("");
    setClockOut("");
    setStatus("present");
    setNotes("");
    setErrors({});
    setFormError(null);
  }, [open]);

  const isAbsent = status === "absent";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const payload: AttendanceManualInput = {
      employee,
      date,
      clockIn: isAbsent ? "" : clockIn || "",
      clockOut: isAbsent ? "" : clockOut || "",
      status: status as AttendanceManualInput["status"],
      notes,
    };
    const parsed = attendanceManualSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      await apiPost("/attendance/manual", {
        employee: parsed.data.employee,
        date: parsed.data.date,
        clockIn: parsed.data.clockIn ? new Date(parsed.data.clockIn).toISOString() : undefined,
        clockOut: parsed.data.clockOut ? new Date(parsed.data.clockOut).toISOString() : undefined,
        status: parsed.data.status,
        notes: parsed.data.notes,
      });
      toast.success("Attendance record added.");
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
      title="Add attendance record"
      description="Use this to record attendance that was missed, for example a forgotten clock-in."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="manual-attendance-form" loading={saving}>
            Add record
          </Button>
        </>
      }
    >
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form id="manual-attendance-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Employee" htmlFor="manualEmployee" error={errors.employee} required>
          <Select
            id="manualEmployee"
            value={employee}
            onChange={(event) => setEmployee(event.target.value)}
            invalid={!!errors.employee}
            required
          >
            <option value="">Select an employee</option>
            {employees.map((item) => (
              <option key={item.id} value={item.id}>
                {item.fullName} ({item.employeeId})
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Date" htmlFor="manualDate" error={errors.date} required>
            <Input
              id="manualDate"
              type="date"
              value={date}
              max={todayInputValue()}
              onChange={(event) => setDate(event.target.value)}
              invalid={!!errors.date}
              required
            />
          </Field>
          <Field label="Status" htmlFor="manualStatus" error={errors.status} required>
            <Select id="manualStatus" value={status} onChange={(event) => setStatus(event.target.value)}>
              {ATTENDANCE_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {titleCase(item)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {!isAbsent ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Clock in" htmlFor="manualClockIn" error={errors.clockIn} required>
              <Input
                id="manualClockIn"
                type="datetime-local"
                value={clockIn}
                onChange={(event) => setClockIn(event.target.value)}
                invalid={!!errors.clockIn}
                required
              />
            </Field>
            <Field label="Clock out" htmlFor="manualClockOut" error={errors.clockOut} hint="Optional — leave empty to flag as incomplete">
              <Input
                id="manualClockOut"
                type="datetime-local"
                value={clockOut}
                onChange={(event) => setClockOut(event.target.value)}
                invalid={!!errors.clockOut}
              />
            </Field>
          </div>
        ) : (
          <p className="rounded-lg bg-slate-50 dark:bg-slate-900 px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
            Absent records do not store clock-in or clock-out times.
          </p>
        )}
        <Field label="Notes" htmlFor="manualNotes" error={errors.notes}>
          <Textarea
            id="manualNotes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            invalid={!!errors.notes}
          />
        </Field>
      </form>
    </Modal>
  );
}

function HistoryModal({ record, onClose }: { record: AttendanceRecord | null; onClose: () => void }) {
  if (!record) return null;
  return (
    <Modal
      open={!!record}
      onClose={onClose}
      title="Correction history"
      description={`${record.employee.fullName ?? "Employee"} · ${formatDate(record.date)}`}
      size="lg"
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {record.corrections.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">This record has not been corrected.</p>
      ) : (
        <ol className="space-y-4">
          {record.corrections
            .slice()
            .reverse()
            .map((correction, index) => (
              <li key={correction.id || index} className="rounded-lg border border-slate-200 dark:border-slate-700 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{correction.reason}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{formatDateTime(correction.changedAt)}</p>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Changed by {correction.changedBy?.name ?? "Unknown"}</p>
                <dl className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div className="rounded-md bg-slate-50 dark:bg-slate-900 p-2.5">
                    <dt className="font-semibold text-slate-500 dark:text-slate-400">Before</dt>
                    <dd className="mt-1 text-slate-700 dark:text-slate-300">
                      {correction.before.status ? titleCase(correction.before.status) : "—"} · in{" "}
                      {formatTime(correction.before.clockIn)} · out {formatTime(correction.before.clockOut)}
                    </dd>
                  </div>
                  <div className="rounded-md bg-brand-50 dark:bg-brand-900/30 p-2.5">
                    <dt className="font-semibold text-brand-700 dark:text-brand-300">After</dt>
                    <dd className="mt-1 text-slate-700 dark:text-slate-300">
                      {correction.after.status ? titleCase(correction.after.status) : "—"} · in{" "}
                      {formatTime(correction.after.clockIn)} · out {formatTime(correction.after.clockOut)}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
        </ol>
      )}
    </Modal>
  );
}

export default function AttendancePage() {
  const { user } = useAuth();
  const toast = useToast();
  const role = user!.role;
  const canManage = role === "admin" || role === "hr";

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("");
  const [incomplete, setIncomplete] = useState("");
  const [employee, setEmployee] = useState("");
  const [page, setPage] = useState(1);

  const [correctionTarget, setCorrectionTarget] = useState<AttendanceRecord | null>(null);
  const [historyTarget, setHistoryTarget] = useState<AttendanceRecord | null>(null);
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [from, to, status, incomplete, employee]);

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

  const { data, loading, error, reload } = useApiData<{ items: AttendanceRecord[]; meta: PaginationMeta }>(
    () =>
      apiGet<AttendanceRecord[]>("/attendance", {
        page,
        limit: PAGE_SIZE,
        from: from || undefined,
        to: to || undefined,
        status: status || undefined,
        incomplete: incomplete || undefined,
        employee: canManage ? employee || undefined : undefined,
      }).then((response) => ({
        items: response.data,
        meta: response.meta ?? { page, limit: PAGE_SIZE, total: 0, totalPages: 1 },
      })),
    [page, from, to, status, incomplete, employee, canManage],
    { items: [], meta: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 } },
  );

  const hasFilters = !!(from || to || status || incomplete || employee);
  const clearFilters = () => {
    setFrom("");
    setTo("");
    setStatus("");
    setIncomplete("");
    setEmployee("");
  };

  const title =
    role === "employee" ? "My Attendance" : role === "manager" ? "Team Attendance" : "Attendance";
  const description =
    role === "employee"
      ? "Clock in and out each workday and review your attendance history."
      : role === "manager"
        ? "Attendance for your direct reports and yourself. Flagged entries are missing a clock-out."
        : "Daily attendance for all employees. Review incomplete entries and correct mistakes with a reason.";

  return (
    <div>
      <PageHeader
        title={title}
        description={description}
        actions={
          canManage ? (
            <Button icon={Plus} onClick={() => setManualOpen(true)}>
              Add record
            </Button>
          ) : null
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <ClockCard onChanged={reload} />
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">How attendance works</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
            <li className="flex gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500 dark:bg-brand-500" aria-hidden="true" />
              One record per employee per day. Clock-in is only allowed during office hours (09:00-20:00). Clocking in after 09:00 is marked as late, with the delay shown in minutes.
            </li>
            <li className="flex gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500 dark:bg-brand-500" aria-hidden="true" />
              A record with a clock-in and no clock-out is flagged as <strong>incomplete</strong> until it is closed
              or corrected by HR.
            </li>
            <li className="flex gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500 dark:bg-brand-500" aria-hidden="true" />
              HR and administrators can correct records. Every correction needs a reason and is kept in the record's
              history and the audit log.
            </li>
          </ul>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 dark:border-slate-700 p-4">
          <Field label="From" htmlFor="attFrom" className="w-full sm:w-auto">
            <Input
              id="attFrom"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className="sm:w-40"
            />
          </Field>
          <Field label="To" htmlFor="attTo" className="w-full sm:w-auto">
            <Input
              id="attTo"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className="sm:w-40"
            />
          </Field>
          {canManage ? (
            <Field label="Employee" htmlFor="attEmployee" className="w-full sm:w-auto">
              <Select
                id="attEmployee"
                value={employee}
                onChange={(event) => setEmployee(event.target.value)}
                className="sm:w-56"
              >
                <option value="">All employees</option>
                {employees.data.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.fullName} ({item.employeeId})
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label="Status" htmlFor="attStatus" className="w-full sm:w-auto">
            <Select
              id="attStatus"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="sm:w-40"
            >
              <option value="">All statuses</option>
              {ATTENDANCE_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {titleCase(item)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Entries" htmlFor="attIncomplete" className="w-full sm:w-auto">
            <Select
              id="attIncomplete"
              value={incomplete}
              onChange={(event) => setIncomplete(event.target.value)}
              className="sm:w-44"
            >
              <option value="">All entries</option>
              <option value="true">Incomplete only</option>
              <option value="false">Complete only</option>
            </Select>
          </Field>
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="mb-0.5">
              Clear filters
            </Button>
          ) : null}
        </div>

        {loading && data.items.length === 0 ? (
          <LoadingState label="Loading attendance…" />
        ) : error && data.items.length === 0 ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title={hasFilters ? "No attendance records match your filters" : "No attendance records yet"}
            description={
              hasFilters
                ? "Try a wider date range or clear the filters."
                : role === "employee"
                  ? "Clock in to create your first record."
                  : "Records appear here as employees clock in."
            }
            action={
              hasFilters ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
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
                    <th scope="col" className="table-th">Employee</th>
                    <th scope="col" className="table-th">Date</th>
                    <th scope="col" className="table-th">Clock in</th>
                    <th scope="col" className="table-th">Clock out</th>
                    <th scope="col" className="table-th">Status</th>
                    <th scope="col" className="table-th hidden md:table-cell">Flags</th>
                    <th scope="col" className="table-th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className={data.items.length ? "divide-y divide-slate-100 dark:divide-slate-800" : ""}>
                  {data.items.map((record) => (
                    <tr key={record.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                      <td className="table-td">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{record.employee.fullName ?? "Employee"}</p>
                        <p className="font-mono text-xs text-slate-500 dark:text-slate-400">{record.employee.employeeId ?? ""}</p>
                      </td>
                      <td className="table-td whitespace-nowrap">{formatDate(record.date)}</td>
                      <td className="table-td whitespace-nowrap">
                        {formatTime(record.clockIn)}
                        {record.minutesLate && record.minutesLate > 0 ? (
                          <span className="ml-2 text-xs font-medium text-rose-600 dark:text-rose-400">+{record.minutesLate}m</span>
                        ) : null}
                      </td>
                      <td className="table-td whitespace-nowrap">{formatTime(record.clockOut)}</td>
                      <td className="table-td">
                        <StatusBadge status={record.status} />
                      </td>
                      <td className="table-td hidden md:table-cell">
                        <div className="flex flex-wrap gap-1.5">
                          {record.isIncomplete ? <Badge color="amber">Incomplete</Badge> : null}
                          {record.corrections.length > 0 ? (
                            <Badge color="blue">Corrected ×{record.corrections.length}</Badge>
                          ) : null}
                          {!record.isIncomplete && record.corrections.length === 0 ? (
                            <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="table-td">
                        <div className="flex items-center justify-end gap-1.5">
                          {record.corrections.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => setHistoryTarget(record)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                              aria-label={`View correction history for ${record.employee.fullName ?? "employee"} on ${record.date}`}
                            >
                              <History className="h-3.5 w-3.5" aria-hidden="true" /> History
                            </button>
                          ) : null}
                          {canManage ? (
                            <button
                              type="button"
                              onClick={() => setCorrectionTarget(record)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-brand-900/30"
                              aria-label={`Correct attendance for ${record.employee.fullName ?? "employee"} on ${record.date}`}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Correct
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <Pagination meta={data.meta} onPageChange={setPage} itemLabel="records" />
          </>
        )}
      </Card>

      <CorrectionModal
        record={correctionTarget}
        onClose={() => setCorrectionTarget(null)}
        onSaved={() => {
          reload();
          if (historyTarget) setHistoryTarget(null);
        }}
      />
      <ManualEntryModal
        open={manualOpen}
        employees={employees.data}
        onClose={() => setManualOpen(false)}
        onSaved={reload}
      />
      <HistoryModal record={historyTarget} onClose={() => setHistoryTarget(null)} />
    </div>
  );
}

