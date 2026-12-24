import { Schema, model } from 'mongoose';

const deductionSchema = new Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 80 },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const payrollRecordSchema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    periodStart: { type: String, required: true },
    periodEnd: { type: String, required: true },
    payDate: { type: String, required: true },
    grossPay: { type: Number, required: true, min: 0 },
    deductions: { type: [deductionSchema], default: [] },
    totalDeductions: { type: Number, required: true, min: 0 },
    netPay: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3, default: 'USD' },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

payrollRecordSchema.index({ employee: 1, periodStart: 1, periodEnd: 1 }, { unique: true });
payrollRecordSchema.index({ payDate: -1 });

export const PayrollRecord = model('PayrollRecord', payrollRecordSchema);
