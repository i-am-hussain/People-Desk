import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Save } from "lucide-react";
import {
  createEmployeeSchema,
  EMPLOYMENT_STATUSES,
  type CreateEmployeeInput,
} from "@ems/shared";
import { apiGet, apiPatch, apiPost, errorMessage } from "../lib/api";
import { titleCase } from "../lib/cn";
import { mergeErrors, zodFieldErrors } from "../lib/validation";
import { useApiData } from "../hooks/useApiData";
import { useToast } from "../context/ToastContext";
import {
  Alert,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  LoadingState,
  PageHeader,
  Select,
  Textarea,
} from "../components/ui";
import type { Department, EmployeeDetail, EmployeeOption, JobTitle } from "../types";

interface FormState {
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: string;
  department: string;
  jobTitle: string;
  manager: string;
  employmentStatus: string;
  hireDate: string;
  dateOfBirth: string;
  emergencyName: string;
  emergencyRelationship: string;
  emergencyPhone: string;
}

const EMPTY_FORM: FormState = {
  employeeId: "",
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  address: "",
  department: "",
  jobTitle: "",
  manager: "",
  employmentStatus: "active",
  hireDate: "",
  dateOfBirth: "",
  emergencyName: "",
  emergencyRelationship: "",
  emergencyPhone: "",
};

interface FormData {
  departments: Department[];
  jobTitles: JobTitle[];
  employees: EmployeeOption[];
  employee: EmployeeDetail | null;
}

export default function EmployeeFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = !!id;
  const navigate = useNavigate();
  const toast = useToast();

  const { data, loading, error, reload } = useApiData<FormData>(
    async () => {
      const [departmentsRes, jobTitlesRes, optionsRes, employeeRes] = await Promise.all([
        apiGet<Department[]>("/departments"),
        apiGet<JobTitle[]>("/job-titles"),
        apiGet<EmployeeOption[]>("/employees/options"),
        isEdit ? apiGet<EmployeeDetail>(`/employees/${id}`) : Promise.resolve(null),
      ]);
      return {
        departments: departmentsRes.data,
        jobTitles: jobTitlesRes.data,
        employees: optionsRes.data,
        employee: employeeRes ? employeeRes.data : null,
      };
    },
    [id, isEdit],
    { departments: [], jobTitles: [], employees: [], employee: null },
  );

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const employee = data.employee;
    if (!isEdit || !employee) return;
    setForm({
      employeeId: employee.employeeId,
      firstName: employee.firstName,
      lastName: employee.lastName,
      email: employee.email,
      phone: employee.phone ?? "",
      address: employee.address ?? "",
      department: employee.department?.id ?? "",
      jobTitle: employee.jobTitle?.id ?? "",
      manager: employee.manager?.id ?? "",
      employmentStatus: employee.employmentStatus,
      hireDate: employee.hireDate ?? "",
      dateOfBirth: employee.dateOfBirth ?? "",
      emergencyName: employee.emergencyContact?.name ?? "",
      emergencyRelationship: employee.emergencyContact?.relationship ?? "",
      emergencyPhone: employee.emergencyContact?.phone ?? "",
    });
  }, [data.employee, isEdit]);

  const set = (field: keyof FormState) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const payload: CreateEmployeeInput = {
      employeeId: form.employeeId.toUpperCase(),
      firstName: form.firstName,
      lastName: form.lastName,
      email: form.email,
      phone: form.phone,
      address: form.address,
      department: form.department,
      jobTitle: form.jobTitle,
      manager: form.manager || null,
      employmentStatus: form.employmentStatus as CreateEmployeeInput["employmentStatus"],
      hireDate: form.hireDate,
      dateOfBirth: form.dateOfBirth || "",
      emergencyContact:
        form.emergencyName || form.emergencyPhone
          ? {
              name: form.emergencyName,
              relationship: form.emergencyRelationship,
              phone: form.emergencyPhone,
            }
          : undefined,
    };

    const parsed = createEmployeeSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      if (isEdit) {
        const response = await apiPatch<EmployeeDetail>(`/employees/${id}`, parsed.data);
        toast.success("Employee record updated.");
        navigate(`/employees/${response.data.id}`);
      } else {
        const response = await apiPost<EmployeeDetail>("/employees", parsed.data);
        toast.success("Employee added.");
        navigate(`/employees/${response.data.id}`);
      }
    } catch (caught) {
      const serverFields = mergeErrors({}, caught);
      setErrors(serverFields);
      setFormError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data.employee && isEdit) return <LoadingState label="Loading employee record…" />;
  if (error && !data.employee && isEdit) {
    return (
      <div>
        <Link to="/employees" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to employees
        </Link>
        <Card className="p-6">
          <ErrorState message={error.message} onRetry={reload} />
        </Card>
      </div>
    );
  }

  const departmentChoices = data.departments.filter((item) => item.isActive || item.id === form.department);
  const jobTitleChoices = data.jobTitles.filter((item) => item.isActive || item.id === form.jobTitle);
  const managerChoices = data.employees.filter((item) => item.id !== id);
  const missingSetup = data.departments.length === 0 || data.jobTitles.length === 0;

  return (
    <div>
      <Link
        to={isEdit ? `/employees/${id}` : "/employees"}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {isEdit ? "Back to employee" : "Back to employees"}
      </Link>
      <PageHeader
        title={isEdit ? "Edit employee" : "Add employee"}
        description={
          isEdit
            ? "Update employment, contact and personal details. Changes are written to the audit log."
            : "Create a new employee record. Fields marked with * are required."
        }
      />

      {missingSetup ? (
        <div className="mb-5">
          <Alert tone="warning" title="Set up organization data first">
            Add at least one department and one job title before creating employees.{" "}
            <Link to="/organization" className="font-semibold underline">
              Open Organization
            </Link>
          </Alert>
        </div>
      ) : null}

      {formError ? (
        <div className="mb-5">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        <Card className="p-5 sm:p-6">
          <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">Employment details</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Employee ID" htmlFor="employeeId" error={errors.employeeId} required hint="Example: EMP-0031">
              <Input
                id="employeeId"
                value={form.employeeId}
                onChange={(event) => set("employeeId")(event.target.value.toUpperCase())}
                invalid={!!errors.employeeId}
                placeholder="EMP-0031"
                maxLength={20}
                autoComplete="off"
                required
              />
            </Field>
            <Field label="Department" htmlFor="department" error={errors.department} required>
              <Select
                id="department"
                value={form.department}
                onChange={(event) => set("department")(event.target.value)}
                invalid={!!errors.department}
                required
              >
                <option value="">Select a department</option>
                {departmentChoices.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.isActive ? "" : " (inactive)"}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Job title" htmlFor="jobTitle" error={errors.jobTitle} required>
              <Select
                id="jobTitle"
                value={form.jobTitle}
                onChange={(event) => set("jobTitle")(event.target.value)}
                invalid={!!errors.jobTitle}
                required
              >
                <option value="">Select a job title</option>
                {jobTitleChoices.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                    {item.isActive ? "" : " (inactive)"}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Manager" htmlFor="manager" error={errors.manager} hint="Leave empty for top-level roles">
              <Select
                id="manager"
                value={form.manager}
                onChange={(event) => set("manager")(event.target.value)}
                invalid={!!errors.manager}
              >
                <option value="">No manager</option>
                {managerChoices.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.fullName} ({item.employeeId}){item.jobTitle?.title ? ` — ${item.jobTitle.title}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Employment status" htmlFor="employmentStatus" error={errors.employmentStatus} required>
              <Select
                id="employmentStatus"
                value={form.employmentStatus}
                onChange={(event) => set("employmentStatus")(event.target.value)}
                invalid={!!errors.employmentStatus}
              >
                {EMPLOYMENT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {titleCase(status)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Start date" htmlFor="hireDate" error={errors.hireDate} required>
              <Input
                id="hireDate"
                type="date"
                value={form.hireDate}
                onChange={(event) => set("hireDate")(event.target.value)}
                invalid={!!errors.hireDate}
                required
              />
            </Field>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">Personal and contact details</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="First name" htmlFor="firstName" error={errors.firstName} required>
              <Input
                id="firstName"
                value={form.firstName}
                onChange={(event) => set("firstName")(event.target.value)}
                invalid={!!errors.firstName}
                autoComplete="off"
                required
              />
            </Field>
            <Field label="Last name" htmlFor="lastName" error={errors.lastName} required>
              <Input
                id="lastName"
                value={form.lastName}
                onChange={(event) => set("lastName")(event.target.value)}
                invalid={!!errors.lastName}
                autoComplete="off"
                required
              />
            </Field>
            <Field label="Work email" htmlFor="email" error={errors.email} required>
              <Input
                id="email"
                type="email"
                value={form.email}
                onChange={(event) => set("email")(event.target.value)}
                invalid={!!errors.email}
                autoComplete="off"
                required
              />
            </Field>
            <Field label="Phone" htmlFor="phone" error={errors.phone} required>
              <Input
                id="phone"
                type="tel"
                value={form.phone}
                onChange={(event) => set("phone")(event.target.value)}
                invalid={!!errors.phone}
                placeholder="+1 (555) 010-0000"
                autoComplete="off"
                required
              />
            </Field>
            <Field label="Date of birth" htmlFor="dateOfBirth" error={errors.dateOfBirth} hint="Private field">
              <Input
                id="dateOfBirth"
                type="date"
                value={form.dateOfBirth}
                onChange={(event) => set("dateOfBirth")(event.target.value)}
                invalid={!!errors.dateOfBirth}
              />
            </Field>
            <Field label="Home address" htmlFor="address" error={errors.address} className="sm:col-span-2">
              <Textarea
                id="address"
                rows={2}
                value={form.address}
                onChange={(event) => set("address")(event.target.value)}
                invalid={!!errors.address}
              />
            </Field>
          </div>

          <h3 className="mt-6 mb-3 text-sm font-semibold text-slate-800 dark:text-slate-200">Emergency contact</h3>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Fill in both name and phone to save an emergency contact. Relationship is optional.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Contact name" htmlFor="emergencyName" error={errors["emergencyContact.name"]}>
              <Input
                id="emergencyName"
                value={form.emergencyName}
                onChange={(event) => set("emergencyName")(event.target.value)}
                invalid={!!errors["emergencyContact.name"]}
                autoComplete="off"
              />
            </Field>
            <Field
              label="Relationship"
              htmlFor="emergencyRelationship"
              error={errors["emergencyContact.relationship"]}
            >
              <Input
                id="emergencyRelationship"
                value={form.emergencyRelationship}
                onChange={(event) => set("emergencyRelationship")(event.target.value)}
                invalid={!!errors["emergencyContact.relationship"]}
                placeholder="Spouse, parent, friend…"
                autoComplete="off"
              />
            </Field>
            <Field label="Contact phone" htmlFor="emergencyPhone" error={errors["emergencyContact.phone"]}>
              <Input
                id="emergencyPhone"
                type="tel"
                value={form.emergencyPhone}
                onChange={(event) => set("emergencyPhone")(event.target.value)}
                invalid={!!errors["emergencyContact.phone"]}
                autoComplete="off"
              />
            </Field>
          </div>
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Link
            to={isEdit ? `/employees/${id}` : "/employees"}
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
          >
            Cancel
          </Link>
          <Button type="submit" icon={Save} loading={saving} disabled={saving || missingSetup}>
            {isEdit ? "Save changes" : "Create employee"}
          </Button>
        </div>
      </form>
    </div>
  );
}

