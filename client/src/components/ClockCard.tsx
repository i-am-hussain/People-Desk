import { useState } from "react";
import { Clock, LogIn, LogOut } from "lucide-react";
import { apiGet, apiPost, errorMessage } from "../lib/api";
import { formatDate, formatTime } from "../lib/cn";
import { useApiData } from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Badge, Button, Card, SectionTitle, StatusBadge } from "./ui";
import type { AttendanceRecord } from "../types";

function localToday(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/** Clock-in / clock-out card for the signed-in user's own attendance record. */
export function ClockCard({ onChanged }: { onChanged?: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const today = localToday();
  const employeeId = user?.employee?.id;

  const { data: todayRecord, loading, error, reload } = useApiData<AttendanceRecord | null>(
    async () => {
      if (!employeeId) return null;
      const response = await apiGet<AttendanceRecord[]>("/attendance", {
        employee: employeeId,
        date: today,
        limit: 1,
      });
      return response.data[0] ?? null;
    },
    [employeeId, today],
    null,
  );

  if (!employeeId) {
    return (
      <Card className="p-5">
        <SectionTitle title="Today's attendance" />
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Your account is not linked to an employee record, so clock-in is not available. Ask an administrator to link
          your account on the Users &amp; Roles page.
        </p>
      </Card>
    );
  }

  const isOpen = !!todayRecord?.clockIn && !todayRecord?.clockOut;
  const isDone = !!todayRecord?.clockIn && !!todayRecord?.clockOut;

  const clock = async (action: "in" | "out") => {
    setBusy(true);
    try {
      await apiPost(action === "in" ? "/attendance/clock-in" : "/attendance/clock-out", {});
      toast.success(action === "in" ? "Clocked in." : "Clocked out. Have a good evening.");
      reload();
      onChanged?.();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5">
      <SectionTitle
        title="Today's attendance"
        description={formatDate(today)}
        action={<Clock className="h-5 w-5 text-slate-400 dark:text-slate-500" aria-hidden="true" />}
      />
      {loading && !todayRecord ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Checking today's record…</p>
      ) : error ? (
        <p className="text-sm text-rose-600 dark:text-rose-400">{error.message}</p>
      ) : todayRecord ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500 dark:text-slate-400">Status</span>
            <StatusBadge status={todayRecord.status} />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500 dark:text-slate-400">Clock in</span>
            <span className="font-medium text-slate-800 dark:text-slate-200">{formatTime(todayRecord.clockIn)}</span>
          </div>
          {todayRecord.minutesLate && todayRecord.minutesLate > 0 ? (
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500 dark:text-slate-400">Late by</span>
              <span className="font-medium text-rose-600 dark:text-rose-400">{todayRecord.minutesLate} min</span>
            </div>
          ) : null}
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500 dark:text-slate-400">Clock out</span>
            <span className="font-medium text-slate-800 dark:text-slate-200">{formatTime(todayRecord.clockOut)}</span>
          </div>
          {todayRecord.isIncomplete ? <Badge color="amber">Incomplete — missing clock-out</Badge> : null}
        </div>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">You have not clocked in today yet.</p>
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
    </Card>
  );
}

