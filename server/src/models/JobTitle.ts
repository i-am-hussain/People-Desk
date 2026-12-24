import { Schema, model } from 'mongoose';

const jobTitleSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', trim: true, maxlength: 300 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

jobTitleSchema.index({ title: 1 }, { unique: true });
jobTitleSchema.index({ isActive: 1 });

export const JobTitle = model('JobTitle', jobTitleSchema);
