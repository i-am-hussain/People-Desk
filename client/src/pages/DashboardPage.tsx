import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  Clock,
  FileText,
  LogIn,
  LogOut,
  Megaphone,
  Pin,
  Star,
  Users,
  Wallet,
} from "lucide-react";
import { apiGet, apiPost, errorMessage } from "../lib/api";
import { cn, formatDate, formatDateTime, formatTime, leaveTypeLabel, roleLabel, titleCase } from "../lib/cn";
import { useApiData } from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  SectionTitle,
  StatCard,
  StatusBadge,
} from "../components/ui";
import type {
  AdminDashboard,
  Announcement,
  AuditLogEntry,
  DashboardData,
  EmployeeDashboard,
  LeaveRequest,
  ManagerDashboard,
} from "../types";

function ActivityList({ items }: { items: AuditLogEntry[] }) {
  if (items.length === 0) {
    return <EmptyState title="No activity yet" description="Changes will appear here as they happen." icon={Clock} />;
  }
  return (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
      {items.map((item) => (
        <li key={item.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-400 dark:bg-brand-400" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-slate-700 dark:text-slate-300">{item.summary}</p>
            <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
              {formatDateTime(item.createdAt)}
              {item.actorRole ? ` · ${roleLabel(item.actorRole)}` : ""}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function AnnouncementList({ items }: { items: Announcement[] }) {
  if (items.length === 0) {
    return <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">No announcements right now.</p>;
  }
  return (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
      {items.map((item) => (
        <li key={item.id} className="py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-2">
            {item.pinned ? (
              <Badge color="brand">
                <Pin className="h-3 w-3" aria-hidden="true" /> Pinned
              </Badge>
            ) : null}
            {item.priority === "high" ? <Badge color="amber">High priority</Badge> : null}
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</p>
          </div>
          <p className="mt-1 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">{item.body}</p>
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
            {item.author?.name ?? "People team"} · {formatDate(item.publishAt)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function UpcomingLeaveList({ items, linkTo }: { items: LeaveRequest[]; linkTo: string }) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="No upcoming leave"
        description="Approved leave that starts in the next 30 days will show up here."
        icon={CalendarDays}
      />
    );
  }
  return (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{item.employee.fullName ?? "Employee"}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {leaveTypeLabel(item.type)} · {formatDate(item.startDate)} – {formatDate(item.endDate)} · {item.days}{" "}
              day{item.days === 1 ? "" : "s"}
            </p>
          </div>
          <Link to={linkTo} className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
            View leave
          </Link>
        </li>
      ))}
    </ul>
  );
}

function AttendanceBreakdown({
  counts,
}: {
  counts: AdminDashboard["attendanceToday"];
}) {
  const items = [
    { label: "Present", value: counts.present, color: "bg-emerald-500" },
    { label: "Late", value: counts.late, color: "bg-amber-500" },
    { label: "Remote", value: counts.remote, color: "bg-violet-500" },
    { label: "Absent", value: counts.absent, color: "bg-rose-500" },
    { label: "Incomplete", value: counts.incomplete, color: "bg-orange-400" },
    { label: "Not clocked in", value: counts.notClockedIn, color: "bg-slate-300" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map((item) => (
        <div key={item.label} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className={cn("h-2 w-2 rounded-full", item.color)} aria-hidden="true" />
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.label}</p>
          </div>
          <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">{item.value}</p>
        </div>
      ))}
    </div>
  );
}

function AdminDashboardView({ data }: { data: AdminDashboard }) {
  const maxDept = Math.max(1, ...data.headcountByDepartment.map((row) => row.count));
  const { attendanceToday: att } = data;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Headcount"
          value={data.headcount.total}
          hint={`${data.headcount.active} active · ${data.headcount.probation} probation · ${data.headcount.onLeave} on leave`}
          icon={Users}
        />
        <StatCard
          label="Pending leave requests"
          value={data.pendingLeave}
          hint="Waiting for a decision"
          icon={CalendarDays}
          tone="amber"
        />
        <StatCard
          label="Clocked in today"
          value={att.recorded}
          hint={`${att.present + att.late + att.remote} at work · ${att.incomplete} missing clock-out`}
          icon={Clock}
          tone="blue"
        />
        <StatCard
          label="Upcoming leave (30 days)"
          value={data.upcomingLeave.count}
          hint="Approved requests starting soon"
          icon={CalendarDays}
          tone="green"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <SectionTitle
            title="Attendance today"
            description={formatDate(att.date)}
            action={
              <Link to="/attendance" className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
                Open attendance <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            }
          />
          <AttendanceBreakdown counts={att} />
          {data.todayAttendanceRecords && data.todayAttendanceRecords.length > 0 ? (
            <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {data.todayAttendanceRecords.map((record) => (
                <li key={record.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{record.employee.fullName ?? "Employee"}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {formatTime(record.clockIn)}
                    {record.minutesLate && record.minutesLate > 0 ? (
                      <span className="ml-2 text-xs font-medium text-rose-600 dark:text-rose-400">+{record.minutesLate}m late</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        <Card className="p-5">
          <SectionTitle title="Headcount by department" />
          {data.headcountByDepartment.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">No employees yet.</p>
          ) : (
            <ul className="space-y-3">
              {data.headcountByDepartment.map((row) => (
                <li key={String(row.departmentId)}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{row.name}</span>
                    <span className="text-slate-500 dark:text-slate-400">{row.count}</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-brand-500 dark:bg-brand-500"
                      style={{ width: `${Math.max(6, Math.round((row.count / maxDept) * 100))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="p-5">
          <SectionTitle
            title="Upcoming leave"
            description="Next 30 days"
            action={
              <Link to="/leave" className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
                All requests
              </Link>
            }
          />
          <UpcomingLeaveList items={data.upcomingLeave.items} linkTo="/leave" />
        </Card>

        <Card className="p-5">
          <SectionTitle
            title="Recent activity"
            action={
              <Link to="/audit-logs" className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
                Audit log
              </Link>
            }
          />
          <ActivityList items={data.recentActivity} />
        </Card>

        <Card className="p-5">
          <SectionTitle
            title="Announcements"
            action={
              <Link to="/announcements" className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
                View all
              </Link>
            }
          />
          <AnnouncementList items={data.announcements} />
        </Card>
      </div>
    </div>
  );
}

function ManagerDashboardView({ data }: { data: ManagerDashboard }) {
  const att = data.teamAttendanceToday;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Team size"
          value={data.team.total}
          hint={`${data.team.active} active · ${data.team.onLeave} on leave`}
          icon={Users}
        />
        <StatCard label="Pending approvals" value={data.pendingLeave} hint="Your team's leave requests" icon={CalendarDays} tone="amber" />
        <StatCard
          label="Team in today"
          value={att.recorded}
          hint={`${att.incomplete} missing clock-out · ${att.notClockedIn} not clocked in`}
          icon={Clock}
          tone="blue"
        />
        <StatCard label="Reviews in draft" value={data.reviews.draftsToComplete} hint="Finish and submit" icon={Star} tone="green" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <SectionTitle
            title="Leave requests waiting for you"
            description="Oldest requests first"
            action={
              <Link to="/leave" className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
                Review requests <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            }
          />
          {data.pendingLeaveItems.length === 0 ? (
            <EmptyState title="Nothing waiting" description="Your team has no pending leave requests." icon={CalendarDays} />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.pendingLeaveItems.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.employee.fullName}{" "}
                      <span className="font-normal text-slate-500 dark:text-slate-400">· {leaveTypeLabel(item.type)}</span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDate(item.startDate)} – {formatDate(item.endDate)} · {item.days} day{item.days === 1 ? "" : "s"} ·{" "}
                      {item.reason}
                    </p>
                  </div>
                  <StatusBadge status={item.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <SectionTitle title="Team attendance today" description={formatDate(att.date)} />
          <AttendanceBreakdown counts={att} />
          {data.todayAttendanceRecords && data.todayAttendanceRecords.length > 0 ? (
            <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {data.todayAttendanceRecords.map((record) => (
                <li key={record.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{record.employee.fullName ?? "Employee"}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {formatTime(record.clockIn)}
                    {record.minutesLate && record.minutesLate > 0 ? (
                      <span className="ml-2 text-xs font-medium text-rose-600 dark:text-rose-400">+{record.minutesLate}m late</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="p-5">
          <SectionTitle
            title="Upcoming team leave"
            description="Next 30 days"
            action={
              <Link to="/leave" className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
                View all
              </Link>
            }
          />
          <UpcomingLeaveList items={data.upcomingTeamLeave.items} linkTo="/leave" />
        </Card>
        <Card className="p-5">
          <SectionTitle title="Recent team activity" />
          <ActivityList items={data.recentActivity} />
        </Card>
        <Card className="p-5">
          <SectionTitle
            title="Announcements"
            action={
              <Link to="/announcements" className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
                View all
              </Link>
            }
          />
          <AnnouncementList items={data.announcements} />
        </Card>
      </div>
    </div>
  );
}

function EmployeeDashboardView({ data, onChanged }: { data: EmployeeDashboard; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (!data.hasEmployeeProfile) {
    return (
      <div className="space-y-6">
        <Alert tone="info" title="Your account is not linked to an employee record">
          Your profile, attendance, leave and payroll pages need an employee record. Ask an administrator to link
          your account on the Users &amp; Roles page.
        </Alert>
        <Card className="p-5">
          <SectionTitle title="Announcements" />
          <AnnouncementList items={data.announcements} />
        </Card>
      </div>
    );
  }

  const today = data.attendanceToday ?? null;
  const isOpen = !!today?.clockIn && !today?.clockOut;
  const isDone = !!today?.clockIn && !!today?.clockOut;
  const daysByType = data.leave?.approvedDaysByType ?? [];
  const totalDays = daysByType.reduce((sum, row) => sum + row.days, 0);

  const clock = async (action: "in" | "out") => {
    setBusy(true);
    try {
      await apiPost(action === "in" ? "/attendance/clock-in" : "/attendance/clock-out", {});
      toast.success(action === "in" ? "Clocked in." : "Clocked out. Have a good evening.");
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Today's attendance"
          value={today ? (isDone ? formatTime(today.clockOut) : isOpen ? "Clocked in" : titleCase(today.status)) : "Not clocked in"}
          hint={today?.clockIn ? `Clocked in at ${formatTime(today.clockIn)}` : "Use the button below to start your day"}
          icon={Clock}
          tone={isDone ? "green" : isOpen ? "blue" : "slate"}
        />
        <StatCard
          label="Approved leave this year"
          value={`${totalDays} day${totalDays === 1 ? "" : "s"}`}
          hint={daysByType.length ? daysByType.map((row) => `${leaveTypeLabel(row.type)}: ${row.days}`).join(" · ") : "No approved leave yet"}
          icon={CalendarDays}
          tone="green"
        />
        <StatCard label="Pending leave requests" value={data.leave?.pending ?? 0} hint="Waiting for a decision" icon={CalendarDays} tone="amber" />
        <StatCard
          label="Reviews to acknowledge"
          value={data.reviewsAwaitingAcknowledgement ?? 0}
          hint="Submitted reviews from your manager"
          icon={Star}
          tone="brand"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="p-5">
          <SectionTitle title="Today" description={formatDate(today?.date ?? undefined)} />
          {today ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">Status</span>
                <StatusBadge status={today.status} />
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">Clock in</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {formatTime(today.clockIn)}
                  {today.minutesLate && today.minutesLate > 0 ? (
                    <span className="ml-2 text-xs font-medium text-rose-600 dark:text-rose-400">+{today.minutesLate}m late</span>
                  ) : null}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">Clock out</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">{formatTime(today.clockOut)}</span>
              </div>
              {today.isIncomplete ? <Badge color="amber">Incomplete — missing clock-out</Badge> : null}
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">You have not clocked in yet today.</p>
          )}
          <div className="mt-4">
            {isDone ? (
              <p className="text-sm text-emerald-700 dark:text-emerald-300">Your day is complete. See you tomorrow.</p>
            ) : isOpen ? (
              <Button onClick={() => clock("out")} loading={busy} variant="secondary" icon={LogOut} className="w-full">
                Clock out
              </Button>
            ) : (
              <Button onClick={() => clock("in")} loading={busy} icon={LogIn} className="w-full">
                Clock in
              </Button>
            )}
          </div>
          <Link
            to="/attendance"
            className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300"
          >
            Attendance history <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Card>

        <Card className="p-5">
          <SectionTitle
            title="Upcoming leave"
            action={
              <Link to="/leave" className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
                Request leave
              </Link>
            }
          />
          {(data.leave?.upcoming ?? []).length === 0 ? (
            <EmptyState title="No upcoming leave" description="Requests you submit will show up here." icon={CalendarDays} />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data.leave?.upcoming ?? []).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{leaveTypeLabel(item.type)}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDate(item.startDate)} – {formatDate(item.endDate)} · {item.days} day{item.days === 1 ? "" : "s"}
                    </p>
                  </div>
                  <StatusBadge status={item.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <SectionTitle title="This month's attendance" />
          <div className="grid grid-cols-2 gap-3">
            {[
              ["Present", data.attendanceThisMonth?.present ?? 0],
              ["Late", data.attendanceThisMonth?.late ?? 0],
              ["Remote", data.attendanceThisMonth?.remote ?? 0],
              ["Absent", data.attendanceThisMonth?.absent ?? 0],
              ["Incomplete", data.attendanceThisMonth?.incomplete ?? 0],
              ["Documents", data.documentCount ?? 0],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 px-3 py-2.5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
                <p className="mt-0.5 text-xl font-bold text-slate-900 dark:text-slate-100">{value}</p>
              </div>
            ))}
          </div>
          <Link
            to="/documents"
            className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300"
          >
            <FileText className="h-4 w-4" aria-hidden="true" /> My documents
          </Link>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card className="p-5">
          <SectionTitle
            title="Announcements"
            action={
              <Link to="/announcements" className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
                View all
              </Link>
            }
          />
          <AnnouncementList items={data.announcements} />
        </Card>
        <Card className="p-5">
          <SectionTitle
            title="My recent leave requests"
            action={
              <Link to="/leave" className="text-sm font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300">
                All requests
              </Link>
            }
          />
          {(data.recentLeave ?? []).length === 0 ? (
            <EmptyState title="No leave requests yet" description="Submit your first request from the Leave page." icon={CalendarDays} />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data.recentLeave ?? []).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{leaveTypeLabel(item.type)}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDate(item.startDate)} – {formatDate(item.endDate)} · {item.days} day{item.days === 1 ? "" : "s"}
                    </p>
                  </div>
                  <StatusBadge status={item.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApiData<DashboardData | null>(
    () => apiGet<DashboardData>("/dashboard").then((response) => response.data),
    [],
    null,
  );

  if (loading && !data) return <LoadingState label="Loading your dashboard…" />;
  if (error && !data) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data || !user) return null;

  const greetingName = user.name.split(" ")[0];
  const subtitle: Record<string, string> = {
    admin: "Company-wide overview of people, leave and attendance.",
    hr: "Company-wide overview of people, leave and attendance.",
    manager: "Your team's records, approvals and attendance at a glance.",
    employee: "Your attendance, leave and updates in one place.",
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Welcome back, {greetingName}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle[user.role]}</p>
      </div>
      {error ? (
        <div className="mb-4">
          <Alert tone="warning">Some dashboard data may be out of date. {error.message}</Alert>
        </div>
      ) : null}
      {data.role === "employee" ? (
        <EmployeeDashboardView data={data} onChanged={reload} />
      ) : data.role === "manager" ? (
        <ManagerDashboardView data={data} />
      ) : (
        <AdminDashboardView data={data} />
      )}
    </div>
  );
}
