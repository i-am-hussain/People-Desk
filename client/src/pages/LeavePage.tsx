import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays, Check, Eye, Plus, X } from "lucide-react";
import {
  createLeaveSchema,
  leaveDecisionSchema,
  LEAVE_TYPES,
  type CreateLeaveInput,
} from "@ems/shared";
import { apiGet, apiPost, errorMessage, type PaginationMeta } from "../lib/api";
import { formatDate, formatDateTime, leaveTypeLabel } from "../lib/cn";
import { mergeErrors, zodFieldErrors } from "../lib/validation";
import { useApiData } from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  Alert,
  Avatar,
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
  StatusBadge,
  TableWrap,
  Tabs,
  Textarea,
} from "../components/ui";
import type { LeaveRequest, LeaveStatus } from "../types";

const PAGE_SIZE = 8;

function countDays(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 0;
  return Math.round((end - start) / 86400000) + 1;
}

function RequestLeaveModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [type, setType] = useState<CreateLeaveInput["type"]>("annual");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setType("annual");
    setStartDate("");
    setEndDate("");
    setReason("");
    setErrors({});
    setFormError(null);
  }, [open]);

  const days = countDays(startDate, endDate);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const parsed = createLeaveSchema.safeParse({ type, startDate, endDate, reason });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      await apiPost("/leave", parsed.data);
      toast.success("Leave request submitted.");
      onCreated();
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
      title="Request leave"
      description="Requests are sent to your manager and HR for a decision. Overlapping requests are blocked."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="leave-request-form" loading={saving}>
            Submit request
          </Button>
        </>
      }
    >
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form id="leave-request-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Leave type" htmlFor="leaveType" error={errors.type} required>
          <Select
            id="leaveType"
            value={type}
            onChange={(event) => setType(event.target.value as CreateLeaveInput["type"])}
          >
            {LEAVE_TYPES.map((item) => (
              <option key={item} value={item}>
                {leaveTypeLabel(item)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Start date" htmlFor="leaveStart" error={errors.startDate} required>
            <Input
              id="leaveStart"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              invalid={!!errors.startDate}
              required
            />
          </Field>
          <Field label="End date" htmlFor="leaveEnd" error={errors.endDate} required>
            <Input
              id="leaveEnd"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(event) => setEndDate(event.target.value)}
              invalid={!!errors.endDate}
              required
            />
          </Field>
        </div>
        {days > 0 ? (
          <p className="rounded-lg bg-brand-50 dark:bg-brand-900/30 px-3 py-2 text-sm text-brand-800 dark:text-brand-200" role="status">
            This request covers <strong>{days}</strong> calendar day{days === 1 ? "" : "s"}. Weekends and public
            holidays are counted.
          </p>
        ) : null}
        <Field label="Reason" htmlFor="leaveReason" error={errors.reason} required>
          <Textarea
            id="leaveReason"
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            invalid={!!errors.reason}
            placeholder="Give your manager a short reason for the request."
            required
          />
        </Field>
      </form>
    </Modal>
  );
}

function DecisionModal({
  target,
  onClose,
  onDecided,
}: {
  target: { request: LeaveRequest; decision: "approved" | "rejected" } | null;
  onClose: () => void;
  onDecided: () => void;
}) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNote("");
    setError(null);
  }, [target]);

  if (!target) return null;
  const { request, decision } = target;
  const isApprove = decision === "approved";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const parsed = leaveDecisionSchema.safeParse({ decision, note });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the note.");
      return;
    }
    setSaving(true);
    try {
      await apiPost(`/leave/${request.id}/decision`, parsed.data);
      toast.success(isApprove ? "Leave request approved." : "Leave request rejected.");
      onDecided();
      onClose();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={!!target}
      onClose={saving ? () => undefined : onClose}
      title={isApprove ? "Approve leave request" : "Reject leave request"}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="decision-form"
            variant={isApprove ? "primary" : "danger"}
            loading={saving}
            icon={isApprove ? Check : X}
          >
            {isApprove ? "Approve request" : "Reject request"}
          </Button>
        </>
      }
    >
      {error ? (
        <div className="mb-4">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}
      <div className="mb-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-4 text-sm">
        <p className="font-semibold text-slate-900 dark:text-slate-100">{request.employee.fullName}</p>
        <p className="mt-0.5 text-slate-600 dark:text-slate-400">
          {leaveTypeLabel(request.type)} · {formatDate(request.startDate)} – {formatDate(request.endDate)} ·{" "}
          {request.days} day{request.days === 1 ? "" : "s"}
        </p>
        <p className="mt-2 text-slate-600 dark:text-slate-400">
          <span className="font-medium text-slate-700 dark:text-slate-300">Reason:</span> {request.reason}
        </p>
      </div>
      <form id="decision-form" onSubmit={submit} noValidate>
        <Field
          label={isApprove ? "Note to the employee" : "Reason for rejection"}
          htmlFor="decisionNote"
          hint={isApprove ? "Optional. Added to the request history." : "Optional, but helpful for the employee."}
        >
          <Textarea
            id="decisionNote"
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={isApprove ? "Example: Approved. Please hand over open tickets." : "Example: Team coverage is needed that week."}
          />
        </Field>
      </form>
    </Modal>
  );
}

function LeaveDetailModal({ request, onClose }: { request: LeaveRequest | null; onClose: () => void }) {
  if (!request) return null;
  const rows: [string, React.ReactNode][] = [
    ["Employee", `${request.employee.fullName ?? "Employee"}${request.employee.employeeId ? ` (${request.employee.employeeId})` : ""}`],
    ["Leave type", leaveTypeLabel(request.type)],
    ["Dates", `${formatDate(request.startDate)} – ${formatDate(request.endDate)}`],
    ["Days", `${request.days} calendar day${request.days === 1 ? "" : "s"}`],
    ["Status", <StatusBadge key="status" status={request.status} />],
    ["Submitted", formatDateTime(request.createdAt)],
  ];
  if (request.reviewer) {
    rows.push(["Reviewed by", request.reviewer.name]);
    rows.push(["Reviewed at", formatDateTime(request.reviewedAt)]);
  }
  if (request.withdrawnAt) rows.push(["Withdrawn at", formatDateTime(request.withdrawnAt)]);

  return (
    <Modal
      open={!!request}
      onClose={onClose}
      title="Leave request details"
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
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
      <div className="mt-4 space-y-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3.5">
          <p className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">Reason</p>
          <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{request.reason}</p>
        </div>
        {request.status !== "pending" && request.status !== "withdrawn" ? (
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3.5">
            <p className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">Decision note</p>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{request.decisionNote || "No note was added."}</p>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

export default function LeavePage() {
  const { user } = useAuth();
  const toast = useToast();
  const role = user!.role;
  const canReviewAny = role === "admin" || role === "hr";
  const isManager = role === "manager";
  const hasEmployeeProfile = !!user?.employee?.id;

  const showScopeTabs = (canReviewAny || isManager) && hasEmployeeProfile;
  const [scope, setScope] = useState<string>(
    canReviewAny ? "all" : isManager ? "auto" : "mine",
  );
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);

  const [requestOpen, setRequestOpen] = useState(false);
  const [decisionTarget, setDecisionTarget] = useState<{ request: LeaveRequest; decision: "approved" | "rejected" } | null>(null);
  const [detailTarget, setDetailTarget] = useState<LeaveRequest | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<LeaveRequest | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [scope, status, type]);

  const effectiveScope = !canReviewAny && !isManager ? "mine" : scope;

  const { data, loading, error, reload } = useApiData<{ items: LeaveRequest[]; meta: PaginationMeta }>(
    () =>
      apiGet<LeaveRequest[]>("/leave", {
        page,
        limit: PAGE_SIZE,
        scope: effectiveScope,
        status: status || undefined,
        type: type || undefined,
      }).then((response) => ({
        items: response.data,
        meta: response.meta ?? { page, limit: PAGE_SIZE, total: 0, totalPages: 1 },
      })),
    [page, effectiveScope, status, type],
    { items: [], meta: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 } },
  );

  const confirmWithdraw = async () => {
    if (!withdrawTarget) return;
    setWithdrawing(true);
    try {
      await apiPost(`/leave/${withdrawTarget.id}/withdraw`, {});
      toast.success("Leave request withdrawn.");
      setWithdrawTarget(null);
      reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setWithdrawing(false);
    }
  };

  const description =
    role === "employee"
      ? "Submit leave requests, follow their status and withdraw requests that are still pending."
      : isManager
        ? "Review your team's requests and keep track of your own leave."
        : "Review leave requests across the company and record decisions with an optional note.";

  const tabs = canReviewAny
    ? [
        { key: "all", label: "All requests" },
        { key: "mine", label: "My requests" },
      ]
    : [{ key: "auto", label: "Team & mine" }, { key: "mine", label: "My requests" }];

  return (
    <div>
      <PageHeader
        title="Leave"
        description={description}
        actions={
          hasEmployeeProfile ? (
            <Button icon={Plus} onClick={() => setRequestOpen(true)}>
              Request leave
            </Button>
          ) : (
            <Button icon={Plus} disabled title="Your account is not linked to an employee record">
              Request leave
            </Button>
          )
        }
      />

      {!hasEmployeeProfile && role !== "admin" ? (
        <div className="mb-5">
          <Alert tone="info">
            You can review requests, but you cannot submit your own until an administrator links your account to an
            employee record.
          </Alert>
        </div>
      ) : null}

      <Card>
        {showScopeTabs ? (
          <div className="px-4 pt-3">
            <Tabs
              tabs={tabs}
              active={scope}
              onChange={(key) => {
                setScope(key);
              }}
            />
          </div>
        ) : null}

        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 dark:border-slate-700 p-4">
          <Field label="Status" htmlFor="leaveStatusFilter" className="w-full sm:w-auto">
            <Select
              id="leaveStatusFilter"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="sm:w-44"
            >
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="withdrawn">Withdrawn</option>
            </Select>
          </Field>
          <Field label="Leave type" htmlFor="leaveTypeFilter" className="w-full sm:w-auto">
            <Select
              id="leaveTypeFilter"
              value={type}
              onChange={(event) => setType(event.target.value)}
              className="sm:w-44"
            >
              <option value="">All types</option>
              {LEAVE_TYPES.map((item) => (
                <option key={item} value={item}>
                  {leaveTypeLabel(item)}
                </option>
              ))}
            </Select>
          </Field>
          {status || type ? (
            <Button
              variant="ghost"
              size="sm"
              className="mb-0.5"
              onClick={() => {
                setStatus("");
                setType("");
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>

        {loading && data.items.length === 0 ? (
          <LoadingState label="Loading leave requests…" />
        ) : error && data.items.length === 0 ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title={status || type ? "No leave requests match your filters" : "No leave requests yet"}
            description={
              status || type
                ? "Try a different status or leave type."
                : hasEmployeeProfile
                  ? "Submit a request and it will show up here with its status."
                  : "Requests will appear here once employees submit them."
            }
            action={
              hasEmployeeProfile && !status && !type ? (
                <Button icon={Plus} onClick={() => setRequestOpen(true)}>
                  Request leave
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
                    <th scope="col" className="table-th">Type</th>
                    <th scope="col" className="table-th">Dates</th>
                    <th scope="col" className="table-th">Days</th>
                    <th scope="col" className="table-th">Status</th>
                    <th scope="col" className="table-th hidden lg:table-cell">Reviewer</th>
                    <th scope="col" className="table-th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.items.map((request) => {
                    const isOwn = request.employee.id === user?.employee?.id;
                    const isPending = request.status === "pending";
                    const canDecide = isPending && !isOwn && (canReviewAny || isManager);
                    const canWithdraw = isPending && isOwn;
                    return (
                      <tr key={request.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                        <td className="table-td">
                          <div className="flex items-center gap-3">
                            <Avatar name={request.employee.fullName ?? "Employee"} />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {request.employee.fullName ?? "Employee"}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {request.employee.department?.name ?? ""}
                                {request.employee.department?.name ? " · " : ""}
                                {request.employee.employeeId ?? ""}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="table-td whitespace-nowrap">{leaveTypeLabel(request.type)}</td>
                        <td className="table-td whitespace-nowrap">
                          {formatDate(request.startDate)} – {formatDate(request.endDate)}
                        </td>
                        <td className="table-td">{request.days}</td>
                        <td className="table-td">
                          <StatusBadge status={request.status as LeaveStatus} />
                        </td>
                        <td className="table-td hidden lg:table-cell">
                          {request.reviewer ? (
                            <div>
                              <p className="text-sm text-slate-700 dark:text-slate-300">{request.reviewer.name}</p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">{formatDateTime(request.reviewedAt)}</p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                          )}
                        </td>
                        <td className="table-td">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailTarget(request)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                              aria-label={`View leave request from ${request.employee.fullName ?? "employee"}`}
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" /> View
                            </button>
                            {canDecide ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setDecisionTarget({ request, decision: "approved" })}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/30"
                                >
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDecisionTarget({ request, decision: "rejected" })}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/30"
                                >
                                  <X className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                                </button>
                              </>
                            ) : null}
                            {canWithdraw ? (
                              <button
                                type="button"
                                onClick={() => setWithdrawTarget(request)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/30"
                              >
                                Withdraw
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableWrap>
            <Pagination meta={data.meta} onPageChange={setPage} itemLabel="requests" />
          </>
        )}
      </Card>

      <RequestLeaveModal open={requestOpen} onClose={() => setRequestOpen(false)} onCreated={reload} />
      <DecisionModal target={decisionTarget} onClose={() => setDecisionTarget(null)} onDecided={reload} />
      <LeaveDetailModal request={detailTarget} onClose={() => setDetailTarget(null)} />
      <ConfirmDialog
        open={!!withdrawTarget}
        title="Withdraw leave request"
        message={
          withdrawTarget ? (
            <>
              Withdraw your {leaveTypeLabel(withdrawTarget.type)} request for{" "}
              <strong>
                {formatDate(withdrawTarget.startDate)} – {formatDate(withdrawTarget.endDate)}
              </strong>
              ? You can submit a new request afterwards.
            </>
          ) : null
        }
        confirmLabel="Withdraw request"
        loading={withdrawing}
        onConfirm={confirmWithdraw}
        onCancel={() => setWithdrawTarget(null)}
      />
    </div>
  );
}

