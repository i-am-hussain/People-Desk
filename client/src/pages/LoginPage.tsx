import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, Mail, Moon, Sun } from "lucide-react";
import { loginSchema } from "@ems/shared";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { errorMessage, ApiError } from "../lib/api";
import { Alert, Button, Field, Input } from "../components/ui";

const DEMO_ACCOUNTS = [
  {
    label: "Admin",
    email: "admin@example.com",
    password: "Admin@12345",
    hint: "Full access, users and roles",
  },
  {
    label: "HR",
    email: "hr@example.com",
    password: "Hr@12345",
    hint: "People records and payroll",
  },
  {
    label: "Manager",
    email: "manager@example.com",
    password: "Manager@12345",
    hint: "Team records and approvals",
  },
  {
    label: "Employee",
    email: "employee@example.com",
    password: "Employee@12345",
    hint: "Self-service",
  },
];

export default function LoginPage() {
  const { user, loading, login, sessionMessage, clearSessionMessage } =
    useAuth();
  const { resolved: resolvedTheme, toggle: toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = "Sign in · PeopleDesk";
  }, []);

  if (!loading && user) {
    const from = (location.state as { from?: string } | null)?.from;
    return (
      <Navigate to={from && from !== "/login" ? from : "/dashboard"} replace />
    );
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] === "email" ? "email" : "password";
        if (!errors[key]) errors[key] = issue.message;
      }
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      await login(parsed.data);
      clearSessionMessage();
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== "/login" ? from : "/dashboard", {
        replace: true,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError(errorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (account: (typeof DEMO_ACCOUNTS)[number]) => {
    setEmail(account.email);
    setPassword(account.password);
    setFieldErrors({});
    setFormError(null);
  };

  return (
    <div className="grid min-h-screen bg-slate-50 dark:bg-slate-900 lg:grid-cols-2">
      {/* Brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-indigo-500 p-10 text-white dark:text-white lg:flex">
        <div
          className="absolute -top-24 -right-24 h-96 w-96 rounded-full bg-white/10 blur-2xl"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-indigo-300/20 dark:bg-indigo-900/30 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-sm font-bold backdrop-blur">
            PD
          </span>
          <span className="text-lg font-bold tracking-tight">PeopleDesk</span>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-4xl leading-tight font-bold tracking-tight">
            Everything your people team needs, in one calm workspace.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-indigo-100 dark:text-indigo-300">
            Employee records, attendance, leave approvals, performance reviews
            and payroll recordkeeping — with role-based access for every team.
          </p>
          <ul className="mt-8 space-y-2.5 text-sm text-indigo-50 dark:text-indigo-200">
            <li className="flex items-center gap-2.5">
              <span
                className="h-1.5 w-1.5 rounded-full bg-white/80"
                aria-hidden="true"
              />
              Role-aware dashboards for admins, HR, managers and employees
            </li>
            <li className="flex items-center gap-2.5">
              <span
                className="h-1.5 w-1.5 rounded-full bg-white/80"
                aria-hidden="true"
              />
              Leave approvals with overlap detection and decision notes
            </li>
            <li className="flex items-center gap-2.5">
              <span
                className="h-1.5 w-1.5 rounded-full bg-white/80"
                aria-hidden="true"
              />
              Complete audit history for sensitive changes
            </li>
          </ul>
        </div>
        <p className="relative text-xs text-indigo-200 dark:text-indigo-400">
          Demo environment · All people and records are fictional.
        </p>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-4 flex justify-end">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Toggle dark mode"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          <div className="mb-8 lg:hidden">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 dark:bg-brand-600 text-sm font-bold text-white dark:text-white">
                PD
              </span>
              <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                PeopleDesk
              </span>
            </div>
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Sign in to your account
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Use your work email and password to continue.
          </p>

          {sessionMessage ? (
            <div className="mt-5">
              <Alert tone="warning" title="Session ended">
                {sessionMessage}
              </Alert>
            </div>
          ) : null}

          {formError ? (
            <div className="mt-5">
              <Alert tone="error">{formError}</Alert>
            </div>
          ) : null}

          <form
            onSubmit={handleSubmit}
            noValidate
            className="mt-6 space-y-4"
            aria-label="Sign in form"
          >
            <Field
              label="Work email"
              htmlFor="email"
              error={fieldErrors.email}
              required
            >
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                  aria-hidden="true"
                />
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="you@example.com"
                  className="pl-9"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  invalid={!!fieldErrors.email}
                  aria-describedby={
                    fieldErrors.email ? "email-error" : undefined
                  }
                  required
                />
              </div>
            </Field>

            <Field
              label="Password"
              htmlFor="password"
              error={fieldErrors.password}
              required
            >
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                  aria-hidden="true"
                />
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="pr-11 pl-9"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  invalid={!!fieldErrors.password}
                  aria-describedby={
                    fieldErrors.password ? "password-error" : undefined
                  }
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-400"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </Field>

            <Button
              type="submit"
              className="w-full"
              loading={submitting}
              disabled={submitting}
            >
              {submitting ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
            <p className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
              Demo accounts
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Select a role to fill the form. Each role sees a different
              workspace.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => fillDemo(account)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-left transition hover:border-brand-300 dark:hover:border-brand-700 hover:bg-brand-50 dark:hover:bg-brand-900/30"
                >
                  <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {account.label}
                  </span>
                  <span className="block text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {account.hint}
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-slate-400 dark:text-slate-500">
              Demo credentials come from the seed script. Change them before
              using real data.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
