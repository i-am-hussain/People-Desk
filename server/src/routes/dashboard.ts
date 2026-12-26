import { Router } from "express";
import { Types } from "mongoose";
import { authenticate } from "../middleware/auth.js";
import { sendData } from "../lib/http.js";
import { addDays, localDateString } from "../lib/dates.js";
import { getTeamEmployeeIds, isAdminOrHr, isManager } from "../lib/permissions.js";
import { auditView, leaveView, announcementView, attendanceView } from "../lib/serialize.js";
import { visibleAnnouncementFilter } from "./announcements.js";
import { Employee } from "../models/Employee.js";
import { Attendance } from "../models/Attendance.js";
import { LeaveRequest } from "../models/LeaveRequest.js";
import { PerformanceReview } from "../models/Review.js";
import { AuditLog } from "../models/AuditLog.js";
import { Announcement } from "../models/Announcement.js";
import { DocumentModel } from "../models/Document.js";
import type { AuthUser, } from "../types.js";
import type { Role } from "@ems/shared";

const router = Router();
router.use(authenticate);

interface AttendanceCounts {
  present: number;
  late: number;
  remote: number;
  absent: number;
  incomplete: number;
  recorded: number;
}

const emptyCounts = (): AttendanceCounts => ({
  present: 0,
  late: 0,
  remote: 0,
  absent: 0,
  incomplete: 0,
  recorded: 0,
});

async function attendanceCounts(match: Record<string, unknown>): Promise<AttendanceCounts> {
  const rows = await Attendance.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        present: { $sum: { $cond: [{ $eq: ["$status", "present"] }, 1, 0] } },
        late: { $sum: { $cond: [{ $eq: ["$status", "late"] }, 1, 0] } },
        remote: { $sum: { $cond: [{ $eq: ["$status", "remote"] }, 1, 0] } },
        absent: { $sum: { $cond: [{ $eq: ["$status", "absent"] }, 1, 0] } },
        incomplete: {
          $sum: {
            $cond: [
              { $and: [{ $ne: ["$clockIn", null] }, { $eq: ["$clockOut", null] }] },
              1,
              0,
            ],
          },
        },
        recorded: { $sum: 1 },
      },
    },
  ]);
  if (!rows.length) return emptyCounts();
  const row = rows[0];
  return {
    present: row.present ?? 0,
    late: row.late ?? 0,
    remote: row.remote ?? 0,
    absent: row.absent ?? 0,
    incomplete: row.incomplete ?? 0,
    recorded: row.recorded ?? 0,
  };
}

async function announcementsFor(role: Role) {
  const announcements = await Announcement.find(visibleAnnouncementFilter(role))
    .populate("author", "name")
    .sort({ pinned: -1, publishAt: -1 })
    .limit(3)
    .lean();
  return announcements.map(announcementView);
}

const LEAVE_POPULATE = [
  {
    path: "employee",
    select: "employeeId firstName lastName department jobTitle",
    populate: [
      { path: "department", select: "name" },
      { path: "jobTitle", select: "title" },
    ],
  },
  { path: "reviewer", select: "name" },
];

router.get("/", async (req, res) => {
  const user = req.user as AuthUser;
  const now = new Date();
  const today = localDateString(now);
  const in30 = localDateString(addDays(now, 30));
  const monthStart = `${today.slice(0, 7)}-01`;
  const year = today.slice(0, 4);
  const announcements = await announcementsFor(user.role);

  /* ---------------------------- Admin / HR ---------------------------- */
  if (isAdminOrHr(user)) {
    const [
      total,
      active,
      probation,
      onLeaveStatus,
      archived,
      pendingLeave,
      upcomingLeaveCount,
      upcomingLeave,
      todayCounts,
      todayRecords,
      departmentRows,
      recentLogs,
      awaitingAcknowledgement,
    ] = await Promise.all([
      Employee.countDocuments({ archivedAt: null }),
      Employee.countDocuments({ archivedAt: null, employmentStatus: "active" }),
      Employee.countDocuments({ archivedAt: null, employmentStatus: "probation" }),
      Employee.countDocuments({ archivedAt: null, employmentStatus: "on_leave" }),
      Employee.countDocuments({ archivedAt: { $ne: null } }),
      LeaveRequest.countDocuments({ status: "pending" }),
      LeaveRequest.countDocuments({ status: "approved", startDate: { $gte: today, $lte: in30 } }),
      LeaveRequest.find({ status: "approved", startDate: { $gte: today, $lte: in30 } })
        .populate(LEAVE_POPULATE)
        .sort({ startDate: 1 })
        .limit(6)
        .lean(),
      attendanceCounts({ date: today }),
      Attendance.find({ date: today })
        .populate({ path: 'employee', select: 'employeeId firstName lastName' })
        .sort({ clockIn: 1 })
        .limit(50)
        .lean(),
      Employee.aggregate([
        { $match: { archivedAt: null } },
        { $group: { _id: "$department", count: { $sum: 1 } } },
        {
          $lookup: {
            from: "departments",
            localField: "_id",
            foreignField: "_id",
            as: "department",
          },
        },
        { $unwind: { path: "$department", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            departmentId: "$_id",
            name: { $ifNull: ["$department.name", "Unassigned"] },
            count: 1,
          },
        },
        { $sort: { count: -1, name: 1 } },
      ]),
      AuditLog.find().sort({ createdAt: -1 }).limit(8).lean(),
      PerformanceReview.countDocuments({ status: "submitted" }),
    ]);

    const currentEmployees = active + probation + onLeaveStatus;

    sendData(res, {
      role: user.role,
      headcount: { total, active, probation, onLeave: onLeaveStatus, archived },
      pendingLeave,
      upcomingLeave: { count: upcomingLeaveCount, items: upcomingLeave.map(leaveView) },
      attendanceToday: {
        date: today,
        ...todayCounts,
        notClockedIn: Math.max(0, currentEmployees - todayCounts.recorded),
      },
      todayAttendanceRecords: todayRecords.map((record) => attendanceView(record)),
      headcountByDepartment: departmentRows as { departmentId: string; name: string; count: number }[],
      recentActivity: recentLogs.map(auditView),
      reviews: { awaitingAcknowledgement: awaitingAcknowledgement },
      announcements,
    });
    return;
  }

  /* ----------------------------- Manager ----------------------------- */
  if (isManager(user)) {
    const teamIds = await getTeamEmployeeIds(user.employeeId);
    const teamObjectIds = teamIds.map((id) => new Types.ObjectId(id));

    const [
      teamActive,
      teamOnLeave,
      pendingCount,
      pendingItems,
      upcomingCount,
      upcomingItems,
      todayCounts,
      todayRecords,
      recentLogs,
      reviewsToComplete,
    ] = await Promise.all([
      Employee.countDocuments({ _id: { $in: teamObjectIds }, employmentStatus: "active" }),
      Employee.countDocuments({ _id: { $in: teamObjectIds }, employmentStatus: "on_leave" }),
      LeaveRequest.countDocuments({ employee: { $in: teamObjectIds }, status: "pending" }),
      LeaveRequest.find({ employee: { $in: teamObjectIds }, status: "pending" })
        .populate(LEAVE_POPULATE)
        .sort({ createdAt: 1 })
        .limit(6)
        .lean(),
      LeaveRequest.countDocuments({
        employee: { $in: teamObjectIds },
        status: "approved",
        startDate: { $gte: today, $lte: in30 },
      }),
      LeaveRequest.find({
        employee: { $in: teamObjectIds },
        status: "approved",
        startDate: { $gte: today, $lte: in30 },
      })
        .populate(LEAVE_POPULATE)
        .sort({ startDate: 1 })
        .limit(5)
        .lean(),
      attendanceCounts({ date: today, employee: { $in: teamObjectIds } }),
      Attendance.find({ date: today, employee: { $in: teamObjectIds } })
        .populate({ path: 'employee', select: 'employeeId firstName lastName' })
        .sort({ clockIn: 1 })
        .limit(50)
        .lean(),
      AuditLog.find({
        $or: [
          { entityType: "employee", entityId: { $in: teamObjectIds } },
          { "metadata.employeeId": { $in: teamIds } },
        ],
      })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
      PerformanceReview.countDocuments({ reviewer: user.id, status: "draft" }),
    ]);

    sendData(res, {
      role: user.role,
      team: { total: teamIds.length, active: teamActive, onLeave: teamOnLeave },
      pendingLeave: pendingCount,
      pendingLeaveItems: pendingItems.map(leaveView),
      upcomingTeamLeave: { count: upcomingCount, items: upcomingItems.map(leaveView) },
      teamAttendanceToday: {
        date: today,
        ...todayCounts,
        notClockedIn: Math.max(0, teamIds.length - todayCounts.recorded),
      },
      todayAttendanceRecords: todayRecords.map((record) => attendanceView(record)),
      reviews: { draftsToComplete: reviewsToComplete },
      recentActivity: recentLogs.map(auditView),
      announcements,
    });
    return;
  }

  /* ----------------------------- Employee ---------------------------- */
  if (!user.employeeId) {
    sendData(res, {
      role: user.role,
      hasEmployeeProfile: false,
      announcements,
    });
    return;
  }

  const selfId = user.employeeId;
  const [todayRecord, pendingOwn, approvedByType, upcomingOwn, monthCounts, awaitingAck, documentCount, recentLeave] =
    await Promise.all([
      Attendance.findOne({ employee: selfId, date: today }).lean(),
      LeaveRequest.countDocuments({ employee: selfId, status: "pending" }),
      LeaveRequest.aggregate([
        {
          $match: {
            employee: new Types.ObjectId(selfId),
            status: "approved",
            startDate: { $gte: `${year}-01-01`, $lte: `${year}-12-31` },
          },
        },
        { $group: { _id: "$type", days: { $sum: "$days" } } },
        { $sort: { _id: 1 } },
      ]),
      LeaveRequest.find({
        employee: selfId,
        status: { $in: ["pending", "approved"] },
        endDate: { $gte: today },
      })
        .populate(LEAVE_POPULATE)
        .sort({ startDate: 1 })
        .limit(3)
        .lean(),
      attendanceCounts({ employee: new Types.ObjectId(selfId), date: { $gte: monthStart, $lte: today } }),
      PerformanceReview.countDocuments({ employee: selfId, status: "submitted" }),
      DocumentModel.countDocuments({
        $or: [{ employee: selfId }, { allowedRoles: user.role }],
      }),
      LeaveRequest.find({ employee: selfId }).populate(LEAVE_POPULATE).sort({ createdAt: -1 }).limit(3).lean(),
    ]);

  sendData(res, {
    role: user.role,
    hasEmployeeProfile: true,
    attendanceToday: todayRecord ? attendanceView(todayRecord) : null,
    leave: {
      pending: pendingOwn,
      approvedDaysByType: (approvedByType as { _id: string; days: number }[]).map((row) => ({
        type: row._id,
        days: row.days,
      })),
      upcoming: upcomingOwn.map(leaveView),
    },
    attendanceThisMonth: monthCounts,
    reviewsAwaitingAcknowledgement: awaitingAck,
    documentCount,
    recentLeave: recentLeave.map(leaveView),
    announcements,
  });
});


export default router;
