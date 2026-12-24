import { Schema, model } from 'mongoose';
import { ATTENDANCE_STATUSES } from '@ems/shared';

const snapshotSchema = new Schema(
  {
    clockIn: { type: Date, default: null },
    clockOut: { type: Date, default: null },
    status: { type: String, enum: ATTENDANCE_STATUSES, default: null },
  },
  { _id: false },
);

const correctionSchema = new Schema(
  {
    changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    changedAt: { type: Date, default: Date.now },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    before: { type: snapshotSchema, required: true },
    after: { type: snapshotSchema, required: true },
  },
  { _id: true },
);

const attendanceSchema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    /** Calendar day as YYYY-MM-DD (server local time when clocked in). */
    date: { type: String, required: true },
    clockIn: { type: Date, default: null },
    clockOut: { type: Date, default: null },
    status: { type: String, enum: ATTENDANCE_STATUSES, default: 'present' },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
    corrections: { type: [correctionSchema], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

attendanceSchema.index({ employee: 1, date: 1 }, { unique: true });
attendanceSchema.index({ date: -1 });
attendanceSchema.index({ status: 1 });

export const Attendance = model('Attendance', attendanceSchema);
