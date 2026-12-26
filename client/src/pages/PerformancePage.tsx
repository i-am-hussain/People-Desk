import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Eye, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import type { z } from "zod";
import {
  createReviewSchema,
  reviewCycleSchema,
  REVIEW_CYCLE_STATUSES,
} from "@ems/shared";
import {
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  errorMessage,
  type PaginationMeta,
} from "../lib/api";
import { formatDate, formatDateTime, roleLabel, titleCase } from "../lib/cn";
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
  StatusBadge,
  TableWrap,
  Tabs,
  Textarea,
} from "../components/ui";
import type {
  EmployeeOption,
  PerformanceReview,
  ReviewCycle,
  ReviewStatus,
  UserOption,
} from "../types";

const PAGE_SIZE = 8;


function RatingDisplay({ value }: { value: number | null }) {
  if (!value) return <span className="text-xs text-slate-400 dark:text-slate-500">Not rated</span>;
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`${value} out of 5`}
    >
      {[1, 2, 3, 4, 5].map((step) => (
        <Star
          key={step}
          className={
            step <= value
              ? "h-3.5 w-3.5 fill-amber-400 text-amber-400 dark:text-amber-400"
              : "h-3.5 w-3.5 text-slate-300 dark:text-slate-600"
          }
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Review form (create and edit)                                       */
/* ------------------------------------------------------------------ */

interface GoalRow {
  title: string;
  description: string;
  rating: string;
}

function ReviewFormModal({
  open,
  review,
  cycles,
  employees,
  reviewers,
  onClose,
  onSaved,
}: {
  open: boolean;
  review: PerformanceReview | null;
  cycles: ReviewCycle[];
  employees: EmployeeOption[];
  reviewers: UserOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === "admin" || user?.role === "hr";
  const [cycle, setCycle] = useState("");
  const [employee, setEmployee] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [goals, setGoals] = useState<GoalRow[]>([
    { title: "", description: "", rating: "" },
  ]);
  const [overallRating, setOverallRating] = useState("");
  const [strengths, setStrengths] = useState("");
  const [areas, setAreas] = useState("");
  const [comments, setComments] = useState("");
  const [status, setStatus] = useState<
    "draft" | "submitted" | "acknowledged" | "completed"
  >("draft");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    if (review) {
      setCycle(review.cycle.id);
      setEmployee(review.employee.id);
      setReviewer(review.reviewer?.id ?? "");
      setGoals(
        review.goals.length > 0
          ? review.goals.map((goal) => ({
              title: goal.title,
              description: goal.description,
              rating: goal.rating ? String(goal.rating) : "",
            }))
          : [{ title: "", description: "", rating: "" }],
      );
      setOverallRating(
        review.overallRating ? String(review.overallRating) : "",
      );
      setStrengths(review.strengths);
      setAreas(review.areasForImprovement);
      setComments(review.comments);
      setStatus(review.status);
    } else {
      const openCycle =
        cycles.find((item) => item.status === "active") ??
        cycles.find((item) => item.status !== "closed");
      setCycle(openCycle?.id ?? "");
      setEmployee("");
      setReviewer("");
      setGoals([{ title: "", description: "", rating: "" }]);
      setOverallRating("");
      setStrengths("");
      setAreas("");
      setComments("");
      setStatus("draft");
    }
  }, [open, review, cycles]);

  const cycleChoices = cycles.filter(
    (item) => item.status !== "closed" || item.id === cycle,
  );
  const employeeChoices = employees;

  const updateGoal = (index: number, field: keyof GoalRow, value: string) => {
    setGoals((current) =>
      current.map((goal, i) =>
        i === index ? { ...goal, [field]: value } : goal,
      ),
    );
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const payload: Record<string, unknown> = {
      cycle,
      employee,
      goals: goals.map((goal) => ({
        title: goal.title,
        description: goal.description,
        rating: goal.rating ? Number(goal.rating) : null,
      })),
      overallRating: overallRating ? Number(overallRating) : null,
      strengths,
      areasForImprovement: areas,
      comments,
      status,
    };
    if (isAdmin) payload.reviewer = reviewer;

    const parsed = createReviewSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      if (review) {
        await apiPatch(`/reviews/${review.id}`, parsed.data);
        toast.success("Review updated.");
      } else {
        await apiPost("/reviews", parsed.data);
        toast.success(
          parsed.data.status === "submitted"
            ? "Review created and submitted."
            : "Review draft created.",
        );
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

  const currentReviewerName = review?.reviewer?.name ?? user?.name ?? "You";

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={review ? "Edit performance review" : "New performance review"}
      description={
        review
          ? "Update goals, ratings and written feedback."
          : isAdmin
            ? "Create a review record and assign it to a reviewer."
            : "Create a review for one of your direct reports. You are the reviewer."
      }
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="review-form" loading={saving}>
            {review
              ? "Save changes"
              : status === "submitted"
                ? "Create & submit"
                : "Create draft"}
          </Button>
        </>
      }
    >
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form id="review-form" onSubmit={submit} noValidate className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Review cycle"
            htmlFor="reviewCycle"
            error={errors.cycle}
            required
          >
            <Select
              id="reviewCycle"
              value={cycle}
              onChange={(event) => setCycle(event.target.value)}
              invalid={!!errors.cycle}
              required
            >
              <option value="">Select a cycle</option>
              {cycleChoices.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Employee"
            htmlFor="reviewEmployee"
            error={errors.employee}
            required
          >
            <Select
              id="reviewEmployee"
              value={employee}
              onChange={(event) => setEmployee(event.target.value)}
              invalid={!!errors.employee}
              disabled={!isAdmin && !!review}
              required
            >
              <option value="">Select an employee</option>
              {employeeChoices.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.fullName} ({item.employeeId})
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {isAdmin ? (
          <Field
            label="Reviewer"
            htmlFor="reviewReviewer"
            error={errors.reviewer}
            required
            hint="The person who writes and submits the review."
          >
            <Select
              id="reviewReviewer"
              value={reviewer}
              onChange={(event) => setReviewer(event.target.value)}
              invalid={!!errors.reviewer}
              required
            >
              <option value="">Select a reviewer</option>
              {reviewers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} — {roleLabel(item.role)}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <p className="rounded-lg bg-slate-50 dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-600 dark:text-slate-400">
            Reviewer: <strong>{currentReviewerName}</strong> (you). Managers can
            only review their direct reports.
          </p>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Goals</h3>
            <Button
              variant="outline"
              size="sm"
              icon={Plus}
              onClick={() =>
                setGoals((current) => [
                  ...current,
                  { title: "", description: "", rating: "" },
                ])
              }
              disabled={goals.length >= 20}
            >
              Add goal
            </Button>
          </div>
          {errors.goals ? (
            <p className="mb-2 text-xs font-medium text-rose-600 dark:text-rose-400">
              {errors.goals}
            </p>
          ) : null}
          <div className="space-y-3">
            {goals.map((goal, index) => (
              <div
                key={index}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 p-3"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <Field
                      label={`Goal ${index + 1} title`}
                      htmlFor={`goal-title-${index}`}
                      error={errors[`goals.${index}.title`]}
                      required
                    >
                      <Input
                        id={`goal-title-${index}`}
                        value={goal.title}
                        onChange={(event) =>
                          updateGoal(index, "title", event.target.value)
                        }
                        invalid={!!errors[`goals.${index}.title`]}
                        placeholder="Example: Ship the billing migration"
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-5">
                    <Field
                      label="Description"
                      htmlFor={`goal-desc-${index}`}
                      error={errors[`goals.${index}.description`]}
                    >
                      <Input
                        id={`goal-desc-${index}`}
                        value={goal.description}
                        onChange={(event) =>
                          updateGoal(index, "description", event.target.value)
                        }
                        invalid={!!errors[`goals.${index}.description`]}
                        placeholder="What does success look like?"
                      />
                    </Field>
                  </div>
                  <div className="sm:col-span-2">
                    <Field
                      label="Rating"
                      htmlFor={`goal-rating-${index}`}
                      error={errors[`goals.${index}.rating`]}
                    >
                      <Select
                        id={`goal-rating-${index}`}
                        value={goal.rating}
                        onChange={(event) =>
                          updateGoal(index, "rating", event.target.value)
                        }
                      >
                        <option value="">None</option>
                        {[1, 2, 3, 4, 5].map((value) => (
                          <option key={value} value={value}>
                            {value} / 5
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                </div>
                {goals.length > 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setGoals((current) =>
                        current.filter((_, i) => i !== index),
                      )
                    }
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                    goal
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Overall rating"
            htmlFor="overallRating"
            error={errors.overallRating}
          >
            <Select
              id="overallRating"
              value={overallRating}
              onChange={(event) => setOverallRating(event.target.value)}
            >
              <option value="">Not rated yet</option>
              {[1, 2, 3, 4, 5].map((value) => (
                <option key={value} value={value}>
                  {value} / 5
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Status"
            htmlFor="reviewStatus"
            error={errors.status}
            hint="Submitted reviews become visible to the employee."
          >
            <Select
              id="reviewStatus"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as typeof status)
              }
            >
              <option value="draft">
                Draft — only visible to reviewers and HR
              </option>
              <option value="submitted">
                Submitted — visible to the employee
              </option>
              {isAdmin ? (
                <option value="acknowledged">Acknowledged</option>
              ) : null}
              {isAdmin ? <option value="completed">Completed</option> : null}
            </Select>
          </Field>
        </div>

        <Field
          label="Strengths"
          htmlFor="reviewStrengths"
          error={errors.strengths}
        >
          <Textarea
            id="reviewStrengths"
            rows={3}
            value={strengths}
            onChange={(event) => setStrengths(event.target.value)}
            invalid={!!errors.strengths}
            placeholder="What did the employee do well?"
          />
        </Field>
        <Field
          label="Areas for improvement"
          htmlFor="reviewAreas"
          error={errors.areasForImprovement}
        >
          <Textarea
            id="reviewAreas"
            rows={3}
            value={areas}
            onChange={(event) => setAreas(event.target.value)}
            invalid={!!errors.areasForImprovement}
            placeholder="Where can the employee grow next?"
          />
        </Field>
        <Field
          label="Additional comments"
          htmlFor="reviewComments"
          error={errors.comments}
        >
          <Textarea
            id="reviewComments"
            rows={3}
            value={comments}
            onChange={(event) => setComments(event.target.value)}
            invalid={!!errors.comments}
          />
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Review details                                                      */
/* ------------------------------------------------------------------ */

function ReviewDetailModal({
  review,
  onClose,
  onEdit,
  onDelete,
  onChanged,
}: {
  review: PerformanceReview | null;
  onClose: () => void;
  onEdit: (review: PerformanceReview) => void;
  onDelete: (review: PerformanceReview) => void;
  onChanged: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (!review || !user) return null;
  const isAdmin = user.role === "admin" || user.role === "hr";
  const isReviewer = review.reviewer?.id === user.id;
  const isSubject = review.employee.id === user.employee?.id;
  const canAcknowledge = isSubject && !isAdmin && review.status === "submitted";
  const canComplete = isReviewer && review.status === "acknowledged";
  const canEdit =
    isAdmin ||
    (isReviewer &&
      (review.status === "draft" || review.status === "submitted"));
  const canDelete = isAdmin;

  const changeStatus = async (next: ReviewStatus) => {
    setBusy(true);
    try {
      await apiPatch(`/reviews/${review.id}`, { status: next });
      toast.success(
        next === "acknowledged"
          ? "Review acknowledged."
          : "Review marked as completed.",
      );
      onChanged();
      onClose();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!review}
      onClose={busy ? () => undefined : onClose}
      title="Performance review"
      description={`${review.employee.fullName ?? "Employee"} · ${review.cycle.name ?? "Review cycle"}`}
      size="xl"
      footer={
        <>
          {canDelete ? (
            <Button
              variant="danger-outline"
              icon={Trash2}
              onClick={() => onDelete(review)}
              disabled={busy}
            >
              Delete
            </Button>
          ) : null}
          <span className="flex-1" />
          {canEdit ? (
            <Button
              variant="outline"
              icon={Pencil}
              onClick={() => onEdit(review)}
              disabled={busy}
            >
              Edit
            </Button>
          ) : null}
          {canComplete ? (
            <Button
              icon={CheckCircle2}
              loading={busy}
              onClick={() => changeStatus("completed")}
            >
              Mark completed
            </Button>
          ) : null}
          {canAcknowledge ? (
            <Button
              icon={CheckCircle2}
              loading={busy}
              onClick={() => changeStatus("acknowledged")}
            >
              Acknowledge review
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Close
          </Button>
        </>
      }
    >
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 p-3">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Employee</p>
          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {review.employee.fullName ?? "—"}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {review.employee.jobTitle?.title ?? ""}{" "}
            {review.employee.department?.name
              ? `· ${review.employee.department.name}`
              : ""}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 p-3">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Reviewer</p>
          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {review.reviewer?.name ?? "—"}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{review.cycle.name ?? "—"}</p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 p-3">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Status</p>
          <div className="mt-1.5 flex items-center gap-2">
            <StatusBadge status={review.status} />
            <RatingDisplay value={review.overallRating} />
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {review.submittedAt
              ? `Submitted ${formatDate(review.submittedAt)}`
              : "Not submitted yet"}
            {review.acknowledgedAt
              ? ` · Acknowledged ${formatDate(review.acknowledgedAt)}`
              : ""}
          </p>
        </div>
      </div>

      {review.status === "draft" && isSubject ? (
        <Alert tone="info">
          This review is still a draft and is not visible to you until it is
          submitted.
        </Alert>
      ) : null}

      <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
        Goals and ratings
      </h3>
      {review.goals.length === 0 ? (
        <p className="rounded-lg bg-slate-50 dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-500 dark:text-slate-400">
          No goals were added to this review.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {review.goals.map((goal, index) => (
            <li
              key={goal.id ?? index}
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {goal.title}
                </p>
                <RatingDisplay value={goal.rating} />
              </div>
              {goal.description ? (
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {goal.description}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[
          ["Strengths", review.strengths],
          ["Areas for improvement", review.areasForImprovement],
        ].map(([label, text]) => (
          <div key={label} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3.5">
            <p className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
              {label}
            </p>
            <p className="mt-1.5 text-sm whitespace-pre-line text-slate-700 dark:text-slate-300">
              {text || "Not provided."}
            </p>
          </div>
        ))}
      </div>
      {review.comments ? (
        <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-700 p-3.5">
          <p className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
            Additional comments
          </p>
          <p className="mt-1.5 text-sm whitespace-pre-line text-slate-700 dark:text-slate-300">
            {review.comments}
          </p>
        </div>
      ) : null}
      <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">
        Last updated {formatDateTime(review.updatedAt)}
      </p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Review cycle form                                                   */
/* ------------------------------------------------------------------ */

function CycleFormModal({
  open,
  cycle,
  onClose,
  onSaved,
}: {
  open: boolean;
  cycle: ReviewCycle | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [status, setStatus] = useState<"draft" | "active" | "closed">("draft");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(cycle?.name ?? "");
    setDescription(cycle?.description ?? "");
    setStartDate(cycle?.startDate ?? "");
    setEndDate(cycle?.endDate ?? "");
    setStatus(cycle?.status ?? "draft");
    setErrors({});
    setFormError(null);
  }, [open, cycle]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const parsed = reviewCycleSchema.safeParse({
      name,
      description,
      startDate,
      endDate,
      status,
    });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      if (cycle) {
        await apiPatch(`/review-cycles/${cycle.id}`, parsed.data);
        toast.success("Review cycle updated.");
      } else {
        await apiPost("/review-cycles", parsed.data);
        toast.success("Review cycle created.");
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
      title={cycle ? "Edit review cycle" : "New review cycle"}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="cycle-form" loading={saving}>
            {cycle ? "Save changes" : "Create cycle"}
          </Button>
        </>
      }
    >
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form id="cycle-form" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Name" htmlFor="cycleName" error={errors.name} required>
          <Input
            id="cycleName"
            value={name}
            onChange={(event) => setName(event.target.value)}
            invalid={!!errors.name}
            placeholder="Example: Annual Performance Review 2027"
            required
          />
        </Field>
        <Field
          label="Description"
          htmlFor="cycleDescription"
          error={errors.description}
        >
          <Textarea
            id="cycleDescription"
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            invalid={!!errors.description}
          />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Start date"
            htmlFor="cycleStart"
            error={errors.startDate}
            required
          >
            <Input
              id="cycleStart"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              invalid={!!errors.startDate}
              required
            />
          </Field>
          <Field
            label="End date"
            htmlFor="cycleEnd"
            error={errors.endDate}
            required
          >
            <Input
              id="cycleEnd"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(event) => setEndDate(event.target.value)}
              invalid={!!errors.endDate}
              required
            />
          </Field>
        </div>
        <Field
          label="Status"
          htmlFor="cycleStatus"
          error={errors.status}
          required
          hint="Closed cycles cannot receive new reviews or edits by reviewers."
        >
          <Select
            id="cycleStatus"
            value={status}
            onChange={(event) => setStatus(event.target.value as typeof status)}
          >
            {REVIEW_CYCLE_STATUSES.map((item) => (
              <option key={item} value={item}>
                {titleCase(item)}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function PerformancePage() {
  const { user } = useAuth();
  const toast = useToast();
  const role = user!.role;
  const isAdmin = role === "admin" || role === "hr";
  const canCreateReview = isAdmin || role === "manager";

  const [tab, setTab] = useState("reviews");
  const [page, setPage] = useState(1);
  const [cycleFilter, setCycleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PerformanceReview | null>(null);
  const [detail, setDetail] = useState<PerformanceReview | null>(null);
  const [cycleModal, setCycleModal] = useState<{
    open: boolean;
    cycle: ReviewCycle | null;
  }>({ open: false, cycle: null });
  const [deleteReview, setDeleteReview] = useState<PerformanceReview | null>(
    null,
  );
  const [deleteCycle, setDeleteCycle] = useState<ReviewCycle | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [cycleFilter, statusFilter]);

  const cycles = useApiData<ReviewCycle[]>(
    () =>
      apiGet<ReviewCycle[]>("/review-cycles").then((response) => response.data),
    [],
    [],
  );

  const employees = useApiData<EmployeeOption[]>(
    () =>
      canCreateReview
        ? apiGet<EmployeeOption[]>("/employees/options").then(
            (response) => response.data,
          )
        : Promise.resolve([]),
    [canCreateReview],
    [],
  );

  const reviewers = useApiData<UserOption[]>(
    () =>
      isAdmin
        ? apiGet<UserOption[]>("/users/options").then(
            (response) => response.data,
          )
        : Promise.resolve([]),
    [isAdmin],
    [],
  );

  const reviews = useApiData<{
    items: PerformanceReview[];
    meta: PaginationMeta;
  }>(
    () =>
      apiGet<PerformanceReview[]>("/reviews", {
        page,
        limit: PAGE_SIZE,
        cycle: cycleFilter || undefined,
        status: statusFilter || undefined,
      }).then((response) => ({
        items: response.data,
        meta: response.meta ?? {
          page,
          limit: PAGE_SIZE,
          total: 0,
          totalPages: 1,
        },
      })),
    [page, cycleFilter, statusFilter],
    { items: [], meta: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 } },
  );

  const refreshAll = () => {
    reviews.reload();
    cycles.reload();
  };

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (review: PerformanceReview) => {
    setDetail(null);
    setEditing(review);
    setFormOpen(true);
  };

  const confirmDeleteReview = async () => {
    if (!deleteReview) return;
    setDeleting(true);
    try {
      await apiDelete(`/reviews/${deleteReview.id}`);
      toast.success("Review deleted.");
      setDeleteReview(null);
      setDetail(null);
      refreshAll();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setDeleting(false);
    }
  };

  const confirmDeleteCycle = async () => {
    if (!deleteCycle) return;
    setDeleting(true);
    try {
      await apiDelete(`/review-cycles/${deleteCycle.id}`);
      toast.success("Review cycle deleted.");
      setDeleteCycle(null);
      cycles.reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
      setDeleteCycle(null);
    } finally {
      setDeleting(false);
    }
  };

  const description =
    role === "employee"
      ? "Review your goals, ratings and feedback from your manager. Acknowledge reviews once you have read them."
      : role === "manager"
        ? "Write and submit reviews for your direct reports, and track the review cycles."
        : "Run review cycles and keep review records, goals, ratings and feedback in one place.";

  const workspaceCycles = cycles.data.filter(
    (cycle) => cycle.status !== "closed" || cycle.id === cycleFilter,
  );

  return (
    <div>
      <PageHeader
        title="Performance"
        description={description}
        actions={
          tab === "reviews" ? (
            canCreateReview ? (
              <Button icon={Plus} onClick={openCreate}>
                New review
              </Button>
            ) : null
          ) : isAdmin ? (
            <Button
              icon={Plus}
              onClick={() => setCycleModal({ open: true, cycle: null })}
            >
              New cycle
            </Button>
          ) : null
        }
      />

      <div className="mb-4">
        <Tabs
          tabs={[
            { key: "reviews", label: "Reviews" },
            {
              key: "cycles",
              label: "Review cycles",
              count: cycles.data.length,
            },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      {tab === "reviews" ? (
        <>
          <Card>
            <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 dark:border-slate-700 p-4">
              <Field
                label="Review cycle"
                htmlFor="perfCycleFilter"
                className="w-full sm:w-auto"
              >
                <Select
                  id="perfCycleFilter"
                  value={cycleFilter}
                  onChange={(event) => setCycleFilter(event.target.value)}
                  className="sm:w-64"
                >
                  <option value="">All cycles</option>
                  {cycles.data.map((cycle) => (
                    <option key={cycle.id} value={cycle.id}>
                      {cycle.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Status"
                htmlFor="perfStatusFilter"
                className="w-full sm:w-auto"
              >
                <Select
                  id="perfStatusFilter"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  className="sm:w-44"
                >
                  <option value="">All statuses</option>
                  <option value="draft">Draft</option>
                  <option value="submitted">Submitted</option>
                  <option value="acknowledged">Acknowledged</option>
                  <option value="completed">Completed</option>
                </Select>
              </Field>
              {cycleFilter || statusFilter ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mb-0.5"
                  onClick={() => {
                    setCycleFilter("");
                    setStatusFilter("");
                  }}
                >
                  Clear filters
                </Button>
              ) : null}
            </div>

            {reviews.loading && reviews.data.items.length === 0 ? (
              <LoadingState label="Loading reviews…" />
            ) : reviews.error && reviews.data.items.length === 0 ? (
              <ErrorState
                message={reviews.error.message}
                onRetry={reviews.reload}
              />
            ) : reviews.data.items.length === 0 ? (
              <EmptyState
                icon={Star}
                title={
                  cycleFilter || statusFilter
                    ? "No reviews match your filters"
                    : "No reviews yet"
                }
                description={
                  cycleFilter || statusFilter
                    ? "Try another cycle or status."
                    : role === "employee"
                      ? "Reviews submitted by your manager will appear here."
                      : "Create a review cycle, then add reviews for your employees."
                }
                action={
                  canCreateReview && !cycleFilter && !statusFilter ? (
                    <Button icon={Plus} onClick={openCreate}>
                      New review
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
                        <th scope="col" className="table-th">
                          Employee
                        </th>
                        <th
                          scope="col"
                          className="table-th hidden md:table-cell"
                        >
                          Review cycle
                        </th>
                        <th
                          scope="col"
                          className="table-th hidden lg:table-cell"
                        >
                          Reviewer
                        </th>
                        <th
                          scope="col"
                          className="table-th hidden sm:table-cell"
                        >
                          Rating
                        </th>
                        <th scope="col" className="table-th">
                          Status
                        </th>
                        <th
                          scope="col"
                          className="table-th hidden xl:table-cell"
                        >
                          Updated
                        </th>
                        <th scope="col" className="table-th text-right">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {reviews.data.items.map((review) => (
                        <tr key={review.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                          <td className="table-td">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {review.employee.fullName ?? "Employee"}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {review.employee.jobTitle?.title ?? ""}{" "}
                              {review.employee.employeeId
                                ? `· ${review.employee.employeeId}`
                                : ""}
                            </p>
                          </td>
                          <td className="table-td hidden md:table-cell">
                            {review.cycle.name ?? "—"}
                          </td>
                          <td className="table-td hidden lg:table-cell">
                            {review.reviewer?.name ?? "—"}
                          </td>
                          <td className="table-td hidden sm:table-cell">
                            <RatingDisplay value={review.overallRating} />
                          </td>
                          <td className="table-td">
                            <StatusBadge status={review.status} />
                          </td>
                          <td className="table-td hidden whitespace-nowrap xl:table-cell">
                            {formatDate(review.updatedAt)}
                          </td>
                          <td className="table-td">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetail(review)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-brand-900/30"
                                aria-label={`View review for ${review.employee.fullName ?? "employee"}`}
                              >
                                <Eye
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />{" "}
                                View
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
                <Pagination
                  meta={reviews.data.meta}
                  onPageChange={setPage}
                  itemLabel="reviews"
                />
              </>
            )}
          </Card>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cycles.loading && cycles.data.length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3">
              <LoadingState label="Loading review cycles…" />
            </div>
          ) : cycles.error && cycles.data.length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3">
              <ErrorState
                message={cycles.error.message}
                onRetry={cycles.reload}
              />
            </div>
          ) : cycles.data.length === 0 ? (
            <div className="card md:col-span-2 xl:col-span-3">
              <EmptyState
                icon={Star}
                title="No review cycles yet"
                description={
                  isAdmin
                    ? "Create a review cycle so managers can start writing reviews."
                    : "HR has not published a review cycle yet."
                }
                action={
                  isAdmin ? (
                    <Button
                      icon={Plus}
                      onClick={() => setCycleModal({ open: true, cycle: null })}
                    >
                      New cycle
                    </Button>
                  ) : null
                }
              />
            </div>
          ) : (
            cycles.data.map((cycle) => (
              <Card key={cycle.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {cycle.name}
                  </h3>
                  <Badge
                    color={
                      cycle.status === "active"
                        ? "green"
                        : cycle.status === "closed"
                          ? "slate"
                          : "amber"
                    }
                  >
                    {titleCase(cycle.status)}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {formatDate(cycle.startDate)} – {formatDate(cycle.endDate)}
                </p>
                {cycle.description ? (
                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
                    {cycle.description}
                  </p>
                ) : null}
                {isAdmin ? (
                  <div className="mt-4 flex items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                    <Button
                      variant="outline"
                      size="sm"
                      icon={Pencil}
                      onClick={() => setCycleModal({ open: true, cycle })}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="danger-outline"
                      size="sm"
                      icon={Trash2}
                      onClick={() => setDeleteCycle(cycle)}
                    >
                      Delete
                    </Button>
                  </div>
                ) : null}
              </Card>
            ))
          )}
        </div>
      )}

      <ReviewFormModal
        open={formOpen}
        review={editing}
        cycles={workspaceCycles}
        employees={employees.data}
        reviewers={reviewers.data}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={refreshAll}
      />

      <ReviewDetailModal
        review={detail}
        onClose={() => setDetail(null)}
        onEdit={openEdit}
        onDelete={(review) => {
          setDetail(null);
          setDeleteReview(review);
        }}
        onChanged={refreshAll}
      />

      <CycleFormModal
        open={cycleModal.open}
        cycle={cycleModal.cycle}
        onClose={() => setCycleModal({ open: false, cycle: null })}
        onSaved={cycles.reload}
      />

      <ConfirmDialog
        open={!!deleteReview}
        title="Delete review"
        message={
          deleteReview ? (
            <>
              Delete the performance review for{" "}
              <strong>{deleteReview.employee.fullName}</strong>? This cannot be
              undone.
            </>
          ) : null
        }
        confirmLabel="Delete review"
        loading={deleting}
        onConfirm={confirmDeleteReview}
        onCancel={() => setDeleteReview(null)}
      />
      <ConfirmDialog
        open={!!deleteCycle}
        title="Delete review cycle"
        message={
          deleteCycle ? (
            <>
              Delete the review cycle <strong>{deleteCycle.name}</strong>?
              Cycles that still contain reviews cannot be deleted.
            </>
          ) : null
        }
        confirmLabel="Delete cycle"
        loading={deleting}
        onConfirm={confirmDeleteCycle}
        onCancel={() => setDeleteCycle(null)}
      />
    </div>
  );
}

