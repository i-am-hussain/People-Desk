import { lazy, Suspense } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { AppLayout } from "./components/AppLayout";
import { LoadingState } from "./components/ui";
import type { Role } from "./types";

const LoginPage = lazy(() => import("./pages/LoginPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const EmployeesPage = lazy(() => import("./pages/EmployeesPage"));
const EmployeeDetailPage = lazy(() => import("./pages/EmployeeDetailPage"));
const EmployeeFormPage = lazy(() => import("./pages/EmployeeFormPage"));
const OrganizationPage = lazy(() => import("./pages/OrganizationPage"));
const AttendancePage = lazy(() => import("./pages/AttendancePage"));
const LeavePage = lazy(() => import("./pages/LeavePage"));
const PerformancePage = lazy(() => import("./pages/PerformancePage"));
const PayrollPage = lazy(() => import("./pages/PayrollPage"));
const DocumentsPage = lazy(() => import("./pages/DocumentsPage"));
const AnnouncementsPage = lazy(() => import("./pages/AnnouncementsPage"));
const UsersPage = lazy(() => import("./pages/UsersPage"));
const AuditLogPage = lazy(() => import("./pages/AuditLogPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const ForbiddenPage = lazy(() => import("./pages/ErrorPages").then((module) => ({ default: module.ForbiddenPage })));
const NotFoundPage = lazy(() => import("./pages/ErrorPages").then((module) => ({ default: module.NotFoundPage })));

function ProtectedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingState label="Checking your session…" />
      </div>
    );
  }
  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }
  return <Outlet />;
}

function RoleRoute({
  roles,
  children,
}: {
  roles: Role[];
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) return <ForbiddenPage />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center">
              <LoadingState label="Loading page…" />
            </div>
          }
        >
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route index element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/employees" element={<EmployeesPage />} />
                <Route
                  path="/employees/new"
                  element={
                    <RoleRoute roles={["admin", "hr"]}>
                      <EmployeeFormPage />
                    </RoleRoute>
                  }
                />
                <Route path="/employees/:id" element={<EmployeeDetailPage />} />
                <Route
                  path="/employees/:id/edit"
                  element={
                    <RoleRoute roles={["admin", "hr"]}>
                      <EmployeeFormPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/organization"
                  element={
                    <RoleRoute roles={["admin", "hr"]}>
                      <OrganizationPage />
                    </RoleRoute>
                  }
                />
                <Route path="/attendance" element={<AttendancePage />} />
                <Route path="/leave" element={<LeavePage />} />
                <Route path="/performance" element={<PerformancePage />} />
                <Route
                  path="/payroll"
                  element={
                    <RoleRoute roles={["admin", "hr", "employee"]}>
                      <PayrollPage />
                    </RoleRoute>
                  }
                />
                <Route path="/documents" element={<DocumentsPage />} />
                <Route path="/announcements" element={<AnnouncementsPage />} />
                <Route
                  path="/users"
                  element={
                    <RoleRoute roles={["admin"]}>
                      <UsersPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/audit-logs"
                  element={
                    <RoleRoute roles={["admin", "hr"]}>
                      <AuditLogPage />
                    </RoleRoute>
                  }
                />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/forbidden" element={<ForbiddenPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </ToastProvider>
    </AuthProvider>
  );
}
