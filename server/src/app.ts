import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import authRouter from "./routes/auth.js";
import usersRouter from "./routes/users.js";
import employeesRouter from "./routes/employees.js";
import departmentsRouter from "./routes/departments.js";
import jobTitlesRouter from "./routes/jobTitles.js";
import attendanceRouter from "./routes/attendance.js";
import leaveRouter from "./routes/leave.js";
import reviewCyclesRouter from "./routes/reviewCycles.js";
import reviewsRouter from "./routes/reviews.js";
import payrollRouter from "./routes/payroll.js";
import documentsRouter from "./routes/documents.js";
import announcementsRouter from "./routes/announcements.js";
import auditLogsRouter from "./routes/auditLogs.js";
import dashboardRouter from "./routes/dashboard.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / server-to-server requests (no Origin header) and configured clients.
        if (!origin || env.clientOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({
      success: true,
      data: {
        status: "ok",
        database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
        time: new Date().toISOString(),
      },
    });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/employees", employeesRouter);
  app.use("/api/departments", departmentsRouter);
  app.use("/api/job-titles", jobTitlesRouter);
  app.use("/api/attendance", attendanceRouter);
  app.use("/api/leave", leaveRouter);
  app.use("/api/review-cycles", reviewCyclesRouter);
  app.use("/api/reviews", reviewsRouter);
  app.use("/api/payroll", payrollRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/announcements", announcementsRouter);
  app.use("/api/audit-logs", auditLogsRouter);
  app.use("/api/dashboard", dashboardRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
