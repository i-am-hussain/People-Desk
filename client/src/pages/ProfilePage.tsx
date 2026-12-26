import { useEffect, useState, type FormEvent } from "react";
import { KeyRound, Save, UserCog } from "lucide-react";
import {
  changePasswordSchema,
  employeeSelfUpdateSchema,
  updateOwnProfileSchema,
} from "@ems/shared";
import { apiGet, apiPatch, apiPost, errorMessage } from "../lib/api";
import { formatDate, formatDateTime, roleLabel } from "../lib/cn";
import { mergeErrors, zodFieldErrors } from "../lib/validation";
import { useApiData } from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  LoadingState,
  PageHeader,
  SectionTitle,
  StatusBadge,
  Textarea,
} from "../components/ui";
import type { EmployeeDetail, UserAccount } from "../types";

function AccountCard() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(user?.name ?? "");
    setEmail(user?.email ?? "");
  }, [user?.name, user?.email]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const parsed = updateOwnProfileSchema.safeParse({ name, email });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      const response = await apiPatch<{ user: UserAccount }>("/auth/profile", parsed.data);
      setUser(response.data.user);
      setErrors({});
      toast.success("Account profile updated.");
    } catch (caught) {
      setErrors(mergeErrors({}, caught));
      setFormError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  if (!user) return null;

  return (
    <Card className="p-5 sm:p-6">
      <SectionTitle title="Account" description="Your sign-in name and email address." />
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="profileName" error={errors.name} required>
            <Input
              id="profileName"
              value={name}
              onChange={(event) => setName(event.target.value)}
              invalid={!!errors.name}
              autoComplete="name"
              required
            />
          </Field>
          <Field label="Email address" htmlFor="profileEmail" error={errors.email} required>
            <Input
              id="profileEmail"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              invalid={!!errors.email}
              autoComplete="email"
              required
            />
          </Field>
        </div>
        <dl className="grid grid-cols-1 gap-3 rounded-lg bg-slate-50 dark:bg-slate-900 p-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Role</dt>
            <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">{roleLabel(user.role)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Account status</dt>
            <dd className="mt-0.5">
              <Badge color={user.isActive ? "green" : "slate"}>{user.isActive ? "Active" : "Inactive"}</Badge>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Last sign-in</dt>
            <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">{formatDateTime(user.lastLoginAt)}</dd>
          </div>
        </dl>
        <div className="flex justify-end">
          <Button type="submit" icon={Save} loading={saving}>
            Save account details
          </Button>
        </div>
      </form>
    </Card>
  );
}

function PasswordCard() {
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword, confirmPassword });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      const response = await apiPost<{ message: string }>("/auth/change-password", parsed.data);
      setErrors({});
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success(response.data.message);
    } catch (caught) {
      setErrors(mergeErrors({}, caught));
      setFormError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5 sm:p-6">
      <SectionTitle
        title="Password"
        description="Use at least 8 characters with a letter and a number. Changing it signs out your other sessions."
      />
      {formError ? (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      ) : null}
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Current password" htmlFor="currentPassword" error={errors.currentPassword} required>
          <Input
            id="currentPassword"
            type="password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            invalid={!!errors.currentPassword}
            autoComplete="current-password"
            required
          />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="New password" htmlFor="newPassword" error={errors.newPassword} required>
            <Input
              id="newPassword"
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              invalid={!!errors.newPassword}
              autoComplete="new-password"
              required
            />
          </Field>
          <Field label="Confirm new password" htmlFor="confirmPassword" error={errors.confirmPassword} required>
            <Input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              invalid={!!errors.confirmPassword}
              autoComplete="new-password"
              required
            />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" variant="secondary" icon={KeyRound} loading={saving}>
            Update password
          </Button>
        </div>
      </form>
    </Card>
  );
}

function EmployeeProfileCard({ employeeId }: { employeeId: string }) {
  const toast = useToast();
  const { data: employee, loading, error, reload } = useApiData<EmployeeDetail | null>(
    () => apiGet<EmployeeDetail>(`/employees/${employeeId}`).then((response) => response.data),
    [employeeId],
    null,
  );

  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyRelationship, setEmergencyRelationship] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!employee) return;
    setPhone(employee.phone ?? "");
    setAddress(employee.address ?? "");
    setEmergencyName(employee.emergencyContact?.name ?? "");
    setEmergencyRelationship(employee.emergencyContact?.relationship ?? "");
    setEmergencyPhone(employee.emergencyContact?.phone ?? "");
  }, [employee]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const hasEmergency = emergencyName.trim() !== "" || emergencyPhone.trim() !== "";
    const payload = {
      phone,
      address,
      ...(hasEmergency
        ? {
            emergencyContact: {
              name: emergencyName,
              relationship: emergencyRelationship,
              phone: emergencyPhone,
            },
          }
        : {}),
    };
    const parsed = employeeSelfUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      await apiPatch(`/employees/${employeeId}`, parsed.data);
      setErrors({});
      toast.success("Contact details updated.");
      reload();
    } catch (caught) {
      setErrors(mergeErrors({}, caught));
      setFormError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5 sm:p-6">
      <SectionTitle
        title="My employee record"
        description="Employment details are maintained by HR. You can update your own contact details and emergency contact."
      />
      {loading && !employee ? (
        <LoadingState label="Loading your employee record…" />
      ) : error && !employee ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : employee ? (
        <div className="space-y-6">
          <dl className="grid grid-cols-1 gap-4 rounded-lg bg-slate-50 dark:bg-slate-900 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Employee ID</dt>
              <dd className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">{employee.employeeId}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Department</dt>
              <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{employee.department?.name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Job title</dt>
              <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{employee.jobTitle?.title ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Manager</dt>
              <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{employee.manager?.fullName ?? "No manager assigned"}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Employment status</dt>
              <dd className="mt-0.5">
                <StatusBadge status={employee.employmentStatus} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Start date</dt>
              <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{formatDate(employee.hireDate)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Work email</dt>
              <dd className="mt-0.5 font-medium break-all text-slate-900 dark:text-slate-100">{employee.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Date of birth</dt>
              <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{formatDate(employee.dateOfBirth)}</dd>
            </div>
          </dl>

          {formError ? (
            <Alert tone="error">{formError}</Alert>
          ) : null}
          <form onSubmit={submit} noValidate className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Phone" htmlFor="selfPhone" error={errors.phone} required>
                <Input
                  id="selfPhone"
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  invalid={!!errors.phone}
                  autoComplete="tel"
                  required
                />
              </Field>
              <Field label="Home address" htmlFor="selfAddress" error={errors.address}>
                <Textarea
                  id="selfAddress"
                  rows={2}
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  invalid={!!errors.address}
                  autoComplete="street-address"
                />
              </Field>
            </div>
            <div>
              <h3 className="mb-1 text-sm font-semibold text-slate-800 dark:text-slate-200">Emergency contact</h3>
              <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                Provide both name and phone to save an emergency contact. Leave both empty to keep the current one.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label="Contact name" htmlFor="selfEmergencyName" error={errors["emergencyContact.name"]}>
                  <Input
                    id="selfEmergencyName"
                    value={emergencyName}
                    onChange={(event) => setEmergencyName(event.target.value)}
                    invalid={!!errors["emergencyContact.name"]}
                    autoComplete="off"
                  />
                </Field>
                <Field
                  label="Relationship"
                  htmlFor="selfEmergencyRelationship"
                  error={errors["emergencyContact.relationship"]}
                >
                  <Input
                    id="selfEmergencyRelationship"
                    value={emergencyRelationship}
                    onChange={(event) => setEmergencyRelationship(event.target.value)}
                    invalid={!!errors["emergencyContact.relationship"]}
                    autoComplete="off"
                  />
                </Field>
                <Field label="Contact phone" htmlFor="selfEmergencyPhone" error={errors["emergencyContact.phone"]}>
                  <Input
                    id="selfEmergencyPhone"
                    type="tel"
                    value={emergencyPhone}
                    onChange={(event) => setEmergencyPhone(event.target.value)}
                    invalid={!!errors["emergencyContact.phone"]}
                    autoComplete="off"
                  />
                </Field>
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" icon={Save} loading={saving}>
                Save contact details
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </Card>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();

  if (!user) return null;
  const employeeId = user.employee?.id;

  return (
    <div>
      <PageHeader title="My Profile" description="Manage your account details, password and contact information." />

      <Card className="mb-6 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={user.name} className="h-14 w-14 text-base" />
          <div className="min-w-0">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">{user.name}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">{user.email}</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Badge color="brand">
              <UserCog className="h-3.5 w-3.5" aria-hidden="true" /> {roleLabel(user.role)}
            </Badge>
            {user.employee?.employeeId ? <Badge color="slate">{user.employee.employeeId}</Badge> : null}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <AccountCard />
          <PasswordCard />
        </div>
        <div className="space-y-6">
          {employeeId ? (
            <EmployeeProfileCard employeeId={employeeId} />
          ) : (
            <Card className="p-5 sm:p-6">
              <SectionTitle title="My employee record" />
              <Alert tone="info" title="No employee record is linked to your account">
                Your account is not linked to an employee record yet. You can still use the areas your role allows.
                Ask an administrator to link your account on the Users &amp; Roles page to unlock attendance, leave
                requests and your own payroll records.
              </Alert>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
