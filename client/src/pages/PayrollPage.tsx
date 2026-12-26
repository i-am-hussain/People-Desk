import { useEffect, useState, type FormEvent } from "react";
import { Eye, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { createPayrollSchema } from "@ems/shared";
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage, type PaginationMeta } from "../lib/api";
import { formatDate, formatMoney, titleCase } from "../lib/cn";
import { mergeErrors, zodFieldErrors } from "../lib/validation";
import { useApiData } from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  Alert,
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
import type { EmployeeOption, PayrollRecord } from "../types";

const PAGE_SIZE = 10;

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

interface DeductionRow {
  label: string;
  amount: string;
}

function PayrollDetailModal({
  record,
  canManage,
  onClose,
  onEdit,
  onDelete,
}: {
  record: PayrollRecord | null;
  canManage: boolean;
  onClose: () => void;
  onEdit: (record: PayrollRecord) => void;
  onDelete: (record: PayrollRecord) => void;
}) {
  if (!record) return null;
  const rows: [string, React.ReactNode][] = [
    ["Employee", `${record.employee.fullName ?? "Employee"}${record.employee.employeeId ? ` (${record.employee.employeeId})` : ""}`],
    ["Department", record.employee.department?.name ?? "—"],
    ["Job title", record.employee.jobTitle?.title ?? "—"],
    ["Pay period", `${formatDate(record.periodStart)} – ${formatDate(record.periodEnd)}`],
    ["Pay date", formatDate(record.payDate)],
    ["Currency", record.currency],
  ];
  return (
    <Modal
      open={!!record}
      onClose={onClose}
      title="Payroll record"
      description={`${record.employee.fullName ?? "Employee"} · ${formatDate(record.periodStart)} – ${formatDate(record.periodEnd)}`}
      size="lg"
      footer={
        <>
          {canManage ? (
            <Button variant="danger-outline" icon={Trash2} onClick={() => onDelete(record)}>
              Delete
            </Button>
          ) : null}
          <span className="flex-1" />
          {canManage ? (
            <Button variant="outline" icon={Pencil} onClick={() => onEdit(record)}>
              Edit
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <dl className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-start justify-between gap-6 py-2.5 text-sm">
            <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
            <dd className="text-right font-medium text-slate-900 dark:text-slate-100">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-5 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
        <table className="min-w-full text-sm">
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            <tr className="bg-slate-50 dark:bg-slate-900">
              <th scope="row" className="px-4 py-2.5 text-left font-medium text-slate-700 dark:text-slate-300">
                Gross pay
              </th>
              <td className="px-4 py-2.5 text-right font-semibold text-slate-900 dark:text-slate-100">
                {formatMoney(record.grossPay, record.currency)}
              </td>
            </tr>
            {record.deductions.map((item, index) => (
              <tr key={`${item.label}-${index}`}>
                <th scope="row" className="px-4 py-2.5 text-left font-normal text-slate-600 dark:text-slate-400">
                  {item.label}
                </th>
                <td className="px-4 py-2.5 text-right text-rose-700 dark:text-rose-300">− {formatMoney(item.amount, record.currency)}</td>
              </tr>
            ))}
            <tr className="bg-slate-50 dark:bg-slate-900">
              <th scope="row" className="px-4 py-2.5 text-left font-medium text-slate-700 dark:text-slate-300">
                Total deductions
              </th>
              <td className="px-4 py-2.5 text-right font-semibold text-rose-700 dark:text-rose-300">
                − {formatMoney(record.totalDeductions, record.currency)}
              </td>
            </tr>
            <tr className="bg-brand-50 dark:bg-brand-900/30">
              <th scope="row" className="px-4 py-3 text-left font-semibold text-brand-900 dark:text-brand-100">
                Net pay
              </th>
              <td className="px-4 py-3 text-right text-base font-bold text-brand-900 dark:text-brand-100">
                {formatMoney(record.netPay, record.currency)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      {record.notes ? (
        <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-700 p-3.5">
          <p className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">Notes</p>
          <p className="mt-1 text-sm whitespace-pre-line text-slate-700 dark:text-slate-300">{record.notes}</p>
        </div>
      ) : null}
      <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">
        Net pay is gross pay minus the recorded deductions. This system stores payroll records; it does not calculate
        taxes or statutory contributions.
      </p>
    </Modal>
  );
}

function PayrollFormModal({
  open,
  record,
  employees,
  onClose,
  onSaved,
}: {
  open: boolean;
  record: PayrollRecord | null;
  employees: EmployeeOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [employee, setEmployee] = useState("");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [payDate, setPayDate] = useState("");
  const [grossPay, setGrossPay] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [deductions, setDeductions] = useState<DeductionRow[]>([{ label: "", amount: "" }]);
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    if (record) {
      setEmployee(record.employee.id);
      setPeriodStart(record.periodStart);
      setPeriodEnd(record.periodEnd);
      setPayDate(record.payDate);
      setGrossPay(String(record.grossPay));
      setCurrency(record.currency);
      setDeductions(
        record.deductions.length > 0
          ? record.deductions.map((item) => ({ label: item.label, amount: String(item.amount) }))
          : [{ label: "", amount: "" }],
      );
      setNotes(record.notes);
    } else {
      setEmployee("");
      setPeriodStart("");
      setPeriodEnd("");
      setPayDate("");
      setGrossPay("");
      setCurrency("USD");
      setDeductions([{ label: "", amount: "" }]);
      setNotes("");
    }
  }, [open, record]);

  const cleanDeductions = deductions
    .filter((row) => row.label.trim() !== "" || row.amount.trim() !== "")
    .map((row) => ({ label: row.label, amount: row.amount === "" ? 0 : Number(row.amount) }));
  const grossNumber = Number(grossPay);
  const totalDeductions = roundMoney(
    cleanDeductions.reduce((sum, item) => sum + (Number.isFinite(item.amount) ? item.amount : 0), 0),
  );
  const netPreview = Number.isFinite(grossNumber) ? roundMoney(grossNumber - totalDeductions) : 0;

  const updateDeduction = (index: number, field: keyof DeductionRow, value: string) => {
    setDeductions((current) => current.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const payload = {
      employee,
      periodStart,
      periodEnd,
      payDate,
      grossPay: grossPay === "" ? "" : Number(grossPay),
      deductions: cleanDeductions,
      currency,
      notes,
    };
    const parsed = createPayrollSchema.safeParse(payload);
    if (!parsed.success) {
      const fieldErrors = zodFieldErrors(parsed.error.issues);
      setErrors(fieldErrors);
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      if (record) {
        await apiPatch(`/payroll/${record.id}`, parsed.data);
        toast.success("Payroll record updated.");
      } else {
        await apiPost("/payroll", parsed.data);
        toast.success("Payroll record added.");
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
      title={record ? "Edit payroll record" : "Add payroll record"}
      description="Record gross pay, deductions and net pay for a pay period. Totals are calculated for you."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="payroll-form" loading={saving}>
            {record ? "Save changes" : "Add record"}
          </Button>
        </>
      }
    >
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form id="payroll-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Employee" htmlFor="payrollEmployee" error={errors.employee} required>
          <Select
            id="payrollEmployee"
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Period start" htmlFor="payrollStart" error={errors.periodStart} required>
            <Input
              id="payrollStart"
              type="date"
              value={periodStart}
              onChange={(event) => setPeriodStart(event.target.value)}
              invalid={!!errors.periodStart}
              required
            />
          </Field>
          <Field label="Period end" htmlFor="payrollEnd" error={errors.periodEnd} required>
            <Input
              id="payrollEnd"
              type="date"
              value={periodEnd}
              onChange={(event) => setPeriodEnd(event.target.value)}
              invalid={!!errors.periodEnd}
              required
            />
          </Field>
          <Field label="Pay date" htmlFor="payrollPayDate" error={errors.payDate} required>
            <Input
              id="payrollPayDate"
              type="date"
              value={payDate}
              onChange={(event) => setPayDate(event.target.value)}
              invalid={!!errors.payDate}
              required
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Gross pay" htmlFor="payrollGross" error={errors.grossPay} required>
            <Input
              id="payrollGross"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={grossPay}
              onChange={(event) => setGrossPay(event.target.value)}
              invalid={!!errors.grossPay}
              placeholder="0.00"
              required
            />
          </Field>
          <Field label="Currency" htmlFor="payrollCurrency" error={errors.currency} required hint="3-letter code">
            <Input
              id="payrollCurrency"
              value={currency}
              maxLength={3}
              onChange={(event) => setCurrency(event.target.value.toUpperCase())}
              invalid={!!errors.currency}
              required
            />
          </Field>
          <div className="flex items-end">
            <div className="w-full rounded-lg bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm">
              <p className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Deductions</span>
                <span className="font-medium text-rose-700 dark:text-rose-300">− {formatMoney(totalDeductions, currency || "USD")}</span>
              </p>
              <p className="mt-0.5 flex justify-between text-slate-500 dark:text-slate-400">
                <span>Net pay</span>
                <span className={netPreview < 0 ? "font-bold text-rose-700 dark:text-rose-300" : "font-bold text-slate-900 dark:text-slate-100"}>
                  {formatMoney(netPreview, currency || "USD")}
                </span>
              </p>
            </div>
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Deductions</h3>
            <Button
              variant="outline"
              size="sm"
              icon={Plus}
              onClick={() => setDeductions((current) => [...current, { label: "", amount: "" }])}
              disabled={deductions.length >= 30}
            >
              Add deduction
            </Button>
          </div>
          {errors.deductions ? <p className="mb-2 text-xs font-medium text-rose-600 dark:text-rose-400">{errors.deductions}</p> : null}
          <div className="space-y-2">
            {deductions.map((row, index) => (
              <div key={index} className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
                <div className="min-w-0 flex-1">
                  <Input
                    aria-label={`Deduction ${index + 1} label`}
                    placeholder="Label, for example Health insurance"
                    value={row.label}
                    onChange={(event) => updateDeduction(index, "label", event.target.value)}
                    invalid={!!errors[`deductions.${index}.label`]}
                  />
                  {errors[`deductions.${index}.label`] ? (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors[`deductions.${index}.label`]}</p>
                  ) : null}
                </div>
                <div className="w-36">
                  <Input
                    aria-label={`Deduction ${index + 1} amount`}
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="Amount"
                    value={row.amount}
                    onChange={(event) => updateDeduction(index, "amount", event.target.value)}
                    invalid={!!errors[`deductions.${index}.amount`]}
                  />
                  {errors[`deductions.${index}.amount`] ? (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors[`deductions.${index}.amount`]}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => setDeductions((current) => current.filter((_, i) => i !== index))}
                  disabled={deductions.length === 1}
                  className="mt-1 rounded-lg p-1.5 text-slate-400 dark:text-slate-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 hover:text-rose-600 dark:hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label={`Remove deduction ${index + 1}`}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Rows with no label and no amount are ignored. Deductions cannot exceed gross pay.
          </p>
        </div>

        <Field label="Notes" htmlFor="payrollNotes" error={errors.notes}>
          <Textarea
            id="payrollNotes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            invalid={!!errors.notes}
            placeholder="Optional note for this payroll record."
          />
        </Field>
      </form>
    </Modal>
  );
}

export default function PayrollPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = user?.role === "admin" || user?.role === "hr";

  const [employee, setEmployee] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PayrollRecord | null>(null);
  const [detail, setDetail] = useState<PayrollRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PayrollRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [employee, from, to]);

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

  const { data, loading, error, reload } = useApiData<{ items: PayrollRecord[]; meta: PaginationMeta }>(
    () =>
      apiGet<PayrollRecord[]>("/payroll", {
        page,
        limit: PAGE_SIZE,
        employee: canManage ? employee || undefined : undefined,
        from: from || undefined,
        to: to || undefined,
      }).then((response) => ({
        items: response.data,
        meta: response.meta ?? { page, limit: PAGE_SIZE, total: 0, totalPages: 1 },
      })),
    [page, employee, from, to, canManage],
    { items: [], meta: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 } },
  );

  const hasFilters = !!(employee || from || to);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiDelete(`/payroll/${deleteTarget.id}`);
      toast.success("Payroll record deleted.");
      setDeleteTarget(null);
      setDetail(null);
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

  const openEdit = (record: PayrollRecord) => {
    setDetail(null);
    setEditing(record);
    setFormOpen(true);
  };

  return (
    <div>
      <PageHeader
        title={canManage ? "Payroll" : "My Payroll"}
        description={
          canManage
            ? "Keep payroll period records: gross pay, deductions and net pay. Records are private to HR, administrators and the employee concerned."
            : "Your payroll records for each pay period. These records are private to you and the HR team."
        }
        actions={
          canManage ? (
            <Button icon={Plus} onClick={openCreate}>
              Add record
            </Button>
          ) : null
        }
      />

      <div className="mb-5">
        <Alert tone="info">
          This module is a recordkeeping tool. Net pay equals gross pay minus recorded deductions. It does not
          calculate income tax or statutory contributions for any jurisdiction.
        </Alert>
      </div>

      <Card>
        {canManage ? (
          <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 dark:border-slate-700 p-4">
            <Field label="Employee" htmlFor="payrollFilterEmployee" className="w-full sm:w-auto">
              <Select
                id="payrollFilterEmployee"
                value={employee}
                onChange={(event) => setEmployee(event.target.value)}
                className="sm:w-60"
              >
                <option value="">All employees</option>
                {employees.data.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.fullName} ({item.employeeId})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Pay date from" htmlFor="payrollFrom" className="w-full sm:w-auto">
              <Input
                id="payrollFrom"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
                className="sm:w-40"
              />
            </Field>
            <Field label="Pay date to" htmlFor="payrollTo" className="w-full sm:w-auto">
              <Input
                id="payrollTo"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
                className="sm:w-40"
              />
            </Field>
            {hasFilters ? (
              <Button
                variant="ghost"
                size="sm"
                className="mb-0.5"
                onClick={() => {
                  setEmployee("");
                  setFrom("");
                  setTo("");
                }}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        ) : null}

        {loading && data.items.length === 0 ? (
          <LoadingState label="Loading payroll records…" />
        ) : error && data.items.length === 0 ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title={hasFilters ? "No payroll records match your filters" : "No payroll records yet"}
            description={
              hasFilters
                ? "Try a different employee or date range."
                : canManage
                  ? "Add a payroll record for an employee and pay period."
                  : "Your payroll records will appear here once HR adds them."
            }
            action={
              canManage && !hasFilters ? (
                <Button icon={Plus} onClick={openCreate}>
                  Add record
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
                    <th scope="col" className="table-th">Pay period</th>
                    <th scope="col" className="table-th hidden md:table-cell">Pay date</th>
                    <th scope="col" className="table-th text-right">Gross pay</th>
                    <th scope="col" className="table-th hidden text-right lg:table-cell">Deductions</th>
                    <th scope="col" className="table-th text-right">Net pay</th>
                    <th scope="col" className="table-th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.items.map((record) => (
                    <tr key={record.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                      <td className="table-td">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{record.employee.fullName ?? "Employee"}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {record.employee.jobTitle?.title ?? ""} {record.employee.employeeId ? `· ${record.employee.employeeId}` : ""}
                        </p>
                      </td>
                      <td className="table-td whitespace-nowrap">
                        {formatDate(record.periodStart)} – {formatDate(record.periodEnd)}
                      </td>
                      <td className="table-td hidden whitespace-nowrap md:table-cell">{formatDate(record.payDate)}</td>
                      <td className="table-td text-right whitespace-nowrap">{formatMoney(record.grossPay, record.currency)}</td>
                      <td className="table-td hidden text-right whitespace-nowrap text-rose-700 dark:text-rose-300 lg:table-cell">
                        − {formatMoney(record.totalDeductions, record.currency)}
                      </td>
                      <td className="table-td text-right font-semibold whitespace-nowrap text-slate-900 dark:text-slate-100">
                        {formatMoney(record.netPay, record.currency)}
                      </td>
                      <td className="table-td">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetail(record)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-brand-900/30"
                            aria-label={`View payroll record for ${record.employee.fullName ?? "employee"}`}
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View
                          </button>
                          {canManage ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(record)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                                aria-label={`Edit payroll record for ${record.employee.fullName ?? "employee"}`}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(record)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/30"
                                aria-label={`Delete payroll record for ${record.employee.fullName ?? "employee"}`}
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
            <Pagination meta={data.meta} onPageChange={setPage} itemLabel="records" />
          </>
        )}
      </Card>

      {canManage ? (
        <PayrollFormModal
          open={formOpen}
          record={editing}
          employees={employees.data}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSaved={reload}
        />
      ) : null}

      <PayrollDetailModal
        record={detail}
        canManage={canManage}
        onClose={() => setDetail(null)}
        onEdit={openEdit}
        onDelete={(record) => {
          setDetail(null);
          setDeleteTarget(record);
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete payroll record"
        message={
          deleteTarget ? (
            <>
              Delete the payroll record for <strong>{deleteTarget.employee.fullName}</strong> (
              {formatDate(deleteTarget.periodStart)} – {formatDate(deleteTarget.periodEnd)})? This cannot be undone.
            </>
          ) : null
        }
        confirmLabel="Delete record"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

