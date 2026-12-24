import { Schema, model } from 'mongoose';
import { EMPLOYMENT_STATUSES } from '@ems/shared';

const emergencyContactSchema = new Schema(
  {
    name: { type: String, trim: true, maxlength: 100 },
    relationship: { type: String, trim: true, maxlength: 60 },
    phone: { type: String, trim: true, maxlength: 30 },
  },
  { _id: false },
);

const employeeSchema = new Schema(
  {
    employeeId: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    address: { type: String, default: '', trim: true, maxlength: 250 },
    department: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    jobTitle: { type: Schema.Types.ObjectId, ref: 'JobTitle', required: true },
    manager: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    employmentStatus: { type: String, enum: EMPLOYMENT_STATUSES, default: 'active' },
    hireDate: { type: Date, required: true },
    dateOfBirth: { type: Date, default: null },
    emergencyContact: { type: emergencyContactSchema, default: undefined },
    archivedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

employeeSchema.index({ employeeId: 1 }, { unique: true });
employeeSchema.index({ email: 1 }, { unique: true });
employeeSchema.index({ department: 1, employmentStatus: 1 });
employeeSchema.index({ manager: 1 });
employeeSchema.index({ archivedAt: 1 });
employeeSchema.index({ lastName: 1, firstName: 1 });
employeeSchema.index({ jobTitle: 1 });

export const Employee = model('Employee', employeeSchema);
