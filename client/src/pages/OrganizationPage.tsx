import { useEffect, useState, type FormEvent } from "react";
import { Building2, Briefcase, Pencil, Plus, Trash2 } from "lucide-react";
import { departmentSchema, jobTitleSchema } from "@ems/shared";
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from "../lib/api";
import { mergeErrors, zodFieldErrors } from "../lib/validation";
import { useApiData } from "../hooks/useApiData";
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
  Select,
  StatusBadge,
  TableWrap,
  Tabs,
  Textarea,
} from "../components/ui";
import type { Department, EmployeeOption, JobTitle } from "../types";

type DepartmentForm = { name: string; description: string; head: string; isActive: boolean };
type JobTitleForm = { title: string; description: string; isActive: boolean };

const EMPTY_DEPARTMENT: DepartmentForm = { name: "", description: "", head: "", isActive: true };
const EMPTY_JOB_TITLE: JobTitleForm = { title: "", description: "", isActive: true };

export default function OrganizationPage() {
  const toast = useToast();
  const [tab, setTab] = useState("departments");

  const departments = useApiData<Department[]>(
    () => apiGet<Department[]>("/departments").then((response) => response.data),
    [],
    [],
  );
  const jobTitles = useApiData<JobTitle[]>(
    () => apiGet<JobTitle[]>("/job-titles").then((response) => response.data),
    [],
    [],
  );
  const employees = useApiData<EmployeeOption[]>(
    () => apiGet<EmployeeOption[]>("/employees/options").then((response) => response.data),
    [],
    [],
  );

  /* ------------------------------- Departments ------------------------------ */
  const [deptModal, setDeptModal] = useState<{ open: boolean; editing: Department | null }>({
    open: false,
    editing: null,
  });
  const [deptForm, setDeptForm] = useState<DepartmentForm>(EMPTY_DEPARTMENT);
  const [deptErrors, setDeptErrors] = useState<Record<string, string>>({});
  const [deptError, setDeptError] = useState<string | null>(null);
  const [deptSaving, setDeptSaving] = useState(false);

  const openDeptModal = (editing: Department | null) => {
    setDeptForm(
      editing
        ? {
            name: editing.name,
            description: editing.description,
            head: editing.head?.id ?? "",
            isActive: editing.isActive,
          }
        : EMPTY_DEPARTMENT,
    );
    setDeptErrors({});
    setDeptError(null);
    setDeptModal({ open: true, editing });
  };

  const submitDepartment = async (event: FormEvent) => {
    event.preventDefault();
    setDeptError(null);
    const payload = {
      name: deptForm.name,
      description: deptForm.description,
      head: deptForm.head || null,
      isActive: deptForm.isActive,
    };
    const parsed = departmentSchema.safeParse(payload);
    if (!parsed.success) {
      setDeptErrors(zodFieldErrors(parsed.error.issues));
      setDeptError("Please fix the highlighted fields.");
      return;
    }
    setDeptSaving(true);
    try {
      if (deptModal.editing) {
        await apiPatch(`/departments/${deptModal.editing.id}`, parsed.data);
        toast.success("Department updated.");
      } else {
        await apiPost("/departments", parsed.data);
        toast.success("Department created.");
      }
      setDeptModal({ open: false, editing: null });
      departments.reload();
    } catch (caught) {
      setDeptErrors(mergeErrors({}, caught));
      setDeptError(errorMessage(caught));
    } finally {
      setDeptSaving(false);
    }
  };

  /* ------------------------------- Job titles ------------------------------ */
  const [jobModal, setJobModal] = useState<{ open: boolean; editing: JobTitle | null }>({
    open: false,
    editing: null,
  });
  const [jobForm, setJobForm] = useState<JobTitleForm>(EMPTY_JOB_TITLE);
  const [jobErrors, setJobErrors] = useState<Record<string, string>>({});
  const [jobError, setJobError] = useState<string | null>(null);
  const [jobSaving, setJobSaving] = useState(false);

  const openJobModal = (editing: JobTitle | null) => {
    setJobForm(
      editing
        ? { title: editing.title, description: editing.description, isActive: editing.isActive }
        : EMPTY_JOB_TITLE,
    );
    setJobErrors({});
    setJobError(null);
    setJobModal({ open: true, editing });
  };

  const submitJobTitle = async (event: FormEvent) => {
    event.preventDefault();
    setJobError(null);
    const parsed = jobTitleSchema.safeParse(jobForm);
    if (!parsed.success) {
      setJobErrors(zodFieldErrors(parsed.error.issues));
      setJobError("Please fix the highlighted fields.");
      return;
    }
    setJobSaving(true);
    try {
      if (jobModal.editing) {
        await apiPatch(`/job-titles/${jobModal.editing.id}`, parsed.data);
        toast.success("Job title updated.");
      } else {
        await apiPost("/job-titles", parsed.data);
        toast.success("Job title created.");
      }
      setJobModal({ open: false, editing: null });
      jobTitles.reload();
    } catch (caught) {
      setJobErrors(mergeErrors({}, caught));
      setJobError(errorMessage(caught));
    } finally {
      setJobSaving(false);
    }
  };

  /* --------------------------------- Delete -------------------------------- */
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: "department"; item: Department } | { kind: "jobTitle"; item: JobTitle } | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === "department") {
        await apiDelete(`/departments/${deleteTarget.item.id}`);
        toast.success("Department deleted.");
        departments.reload();
      } else {
        await apiDelete(`/job-titles/${deleteTarget.item.id}`);
        toast.success("Job title deleted.");
        jobTitles.reload();
      }
      setDeleteTarget(null);
    } catch (caught) {
      toast.error(errorMessage(caught));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  useEffect(() => {
    document.title = "Organization · PeopleDesk";
  }, []);

  return (
    <div>
      <PageHeader
        title="Organization"
        description="Manage departments, job titles and department heads. Assign employees to them on each employee record."
        actions={
          tab === "departments" ? (
            <Button icon={Plus} onClick={() => openDeptModal(null)}>
              New department
            </Button>
          ) : (
            <Button icon={Plus} onClick={() => openJobModal(null)}>
              New job title
            </Button>
          )
        }
      />

      <div className="mb-4">
        <Tabs
          tabs={[
            { key: "departments", label: "Departments", count: departments.data.length },
            { key: "jobTitles", label: "Job titles", count: jobTitles.data.length },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      {tab === "departments" ? (
        <Card>
          {departments.loading && departments.data.length === 0 ? (
            <LoadingState label="Loading departments…" />
          ) : departments.error && departments.data.length === 0 ? (
            <ErrorState message={departments.error.message} onRetry={departments.reload} />
          ) : departments.data.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No departments yet"
              description="Create your first department to start assigning employees."
              action={
                <Button icon={Plus} onClick={() => openDeptModal(null)}>
                  New department
                </Button>
              }
            />
          ) : (
            <TableWrap>
              <table className="table-base">
                <thead className="table-head">
                  <tr>
                    <th scope="col" className="table-th">Department</th>
                    <th scope="col" className="table-th hidden md:table-cell">Head</th>
                    <th scope="col" className="table-th">Employees</th>
                    <th scope="col" className="table-th">Status</th>
                    <th scope="col" className="table-th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {departments.data.map((department) => (
                    <tr key={department.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                      <td className="table-td">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{department.name}</p>
                        {department.description ? (
                          <p className="mt-0.5 max-w-md text-xs text-slate-500 dark:text-slate-400">{department.description}</p>
                        ) : null}
                      </td>
                      <td className="table-td hidden md:table-cell">
                        {department.head ? (
                          <div>
                            <p className="text-sm text-slate-800 dark:text-slate-200">{department.head.fullName}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {department.head.jobTitle ?? "Department head"} · {department.head.employeeId}
                            </p>
                          </div>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">No head assigned</span>
                        )}
                      </td>
                      <td className="table-td">{department.employeeCount}</td>
                      <td className="table-td">
                        <Badge color={department.isActive ? "green" : "slate"}>
                          {department.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      <td className="table-td">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDeptModal(department)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                            aria-label={`Edit ${department.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ kind: "department", item: department })}
                            disabled={department.employeeCount > 0}
                            title={
                              department.employeeCount > 0
                                ? "Reassign employees to another department before deleting"
                                : "Delete department"
                            }
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/30 disabled:cursor-not-allowed disabled:text-slate-300 dark:disabled:text-slate-600"
                            aria-label={`Delete ${department.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
          <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
            Departments that still have employees cannot be deleted. Set a department to inactive to hide it from new
            assignments. {employees.error ? "Employee list for the head selector could not be loaded." : ""}
          </div>
        </Card>
      ) : (
        <Card>
          {jobTitles.loading && jobTitles.data.length === 0 ? (
            <LoadingState label="Loading job titles…" />
          ) : jobTitles.error && jobTitles.data.length === 0 ? (
            <ErrorState message={jobTitles.error.message} onRetry={jobTitles.reload} />
          ) : jobTitles.data.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              title="No job titles yet"
              description="Create job titles that employees can be assigned to."
              action={
                <Button icon={Plus} onClick={() => openJobModal(null)}>
                  New job title
                </Button>
              }
            />
          ) : (
            <TableWrap>
              <table className="table-base">
                <thead className="table-head">
                  <tr>
                    <th scope="col" className="table-th">Job title</th>
                    <th scope="col" className="table-th">Employees</th>
                    <th scope="col" className="table-th">Status</th>
                    <th scope="col" className="table-th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {jobTitles.data.map((jobTitle) => (
                    <tr key={jobTitle.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                      <td className="table-td">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{jobTitle.title}</p>
                        {jobTitle.description ? (
                          <p className="mt-0.5 max-w-xl text-xs text-slate-500 dark:text-slate-400">{jobTitle.description}</p>
                        ) : null}
                      </td>
                      <td className="table-td">{jobTitle.employeeCount}</td>
                      <td className="table-td">
                        <Badge color={jobTitle.isActive ? "green" : "slate"}>
                          {jobTitle.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      <td className="table-td">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openJobModal(jobTitle)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                            aria-label={`Edit ${jobTitle.title}`}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ kind: "jobTitle", item: jobTitle })}
                            disabled={jobTitle.employeeCount > 0}
                            title={
                              jobTitle.employeeCount > 0
                                ? "Reassign employees to another job title before deleting"
                                : "Delete job title"
                            }
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/30 disabled:cursor-not-allowed disabled:text-slate-300 dark:disabled:text-slate-600"
                            aria-label={`Delete ${jobTitle.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
          <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
            Job titles that are still assigned to employees cannot be deleted. Set a job title to inactive to hide
            it from new assignments.
          </div>
        </Card>
      )}

      {/* Department modal */}
      <Modal
        open={deptModal.open}
        onClose={() => (deptSaving ? undefined : setDeptModal({ open: false, editing: null }))}
        title={deptModal.editing ? "Edit department" : "New department"}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setDeptModal({ open: false, editing: null })}
              disabled={deptSaving}
            >
              Cancel
            </Button>
            <Button type="submit" form="department-form" loading={deptSaving}>
              {deptModal.editing ? "Save changes" : "Create department"}
            </Button>
          </>
        }
      >
        {deptError ? (
          <div className="mb-4">
            <Alert tone="error">{deptError}</Alert>
          </div>
        ) : null}
        <form id="department-form" onSubmit={submitDepartment} noValidate className="space-y-4">
          <Field label="Name" htmlFor="deptName" error={deptErrors.name} required>
            <Input
              id="deptName"
              value={deptForm.name}
              onChange={(event) => setDeptForm({ ...deptForm, name: event.target.value })}
              invalid={!!deptErrors.name}
              placeholder="Example: Customer Support"
              required
            />
          </Field>
          <Field label="Description" htmlFor="deptDescription" error={deptErrors.description}>
            <Textarea
              id="deptDescription"
              rows={3}
              value={deptForm.description}
              onChange={(event) => setDeptForm({ ...deptForm, description: event.target.value })}
              invalid={!!deptErrors.description}
            />
          </Field>
          <Field label="Department head" htmlFor="deptHead" error={deptErrors.head}>
            <Select
              id="deptHead"
              value={deptForm.head}
              onChange={(event) => setDeptForm({ ...deptForm, head: event.target.value })}
              invalid={!!deptErrors.head}
            >
              <option value="">No head assigned</option>
              {employees.data.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.fullName} ({employee.employeeId})
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
              checked={deptForm.isActive}
              onChange={(event) => setDeptForm({ ...deptForm, isActive: event.target.checked })}
            />
            Active (available for new employee assignments)
          </label>
        </form>
      </Modal>

      {/* Job title modal */}
      <Modal
        open={jobModal.open}
        onClose={() => (jobSaving ? undefined : setJobModal({ open: false, editing: null }))}
        title={jobModal.editing ? "Edit job title" : "New job title"}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setJobModal({ open: false, editing: null })}
              disabled={jobSaving}
            >
              Cancel
            </Button>
            <Button type="submit" form="job-title-form" loading={jobSaving}>
              {jobModal.editing ? "Save changes" : "Create job title"}
            </Button>
          </>
        }
      >
        {jobError ? (
          <div className="mb-4">
            <Alert tone="error">{jobError}</Alert>
          </div>
        ) : null}
        <form id="job-title-form" onSubmit={submitJobTitle} noValidate className="space-y-4">
          <Field label="Title" htmlFor="jobTitleName" error={jobErrors.title} required>
            <Input
              id="jobTitleName"
              value={jobForm.title}
              onChange={(event) => setJobForm({ ...jobForm, title: event.target.value })}
              invalid={!!jobErrors.title}
              placeholder="Example: Support Specialist"
              required
            />
          </Field>
          <Field label="Description" htmlFor="jobTitleDescription" error={jobErrors.description}>
            <Textarea
              id="jobTitleDescription"
              rows={3}
              value={jobForm.description}
              onChange={(event) => setJobForm({ ...jobForm, description: event.target.value })}
              invalid={!!jobErrors.description}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-brand-600 dark:text-brand-400 focus:ring-brand-500"
              checked={jobForm.isActive}
              onChange={(event) => setJobForm({ ...jobForm, isActive: event.target.checked })}
            />
            Active (available for new employee assignments)
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title={deleteTarget?.kind === "department" ? "Delete department" : "Delete job title"}
        message={
          deleteTarget ? (
            <>
              <p>
                Delete <strong>{deleteTarget.kind === "department" ? deleteTarget.item.name : deleteTarget.item.title}</strong>?
              </p>
              <p className="mt-2">This cannot be undone. Records that reference it keep their history.</p>
            </>
          ) : null
        }
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

