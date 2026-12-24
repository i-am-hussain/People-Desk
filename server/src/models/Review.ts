import { Schema, model } from 'mongoose';
import { REVIEW_CYCLE_STATUSES, REVIEW_STATUSES } from '@ems/shared';

const reviewCycleSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    startDate: { type: String, required: true },
    endDate: { type: String, required: true },
    status: { type: String, enum: REVIEW_CYCLE_STATUSES, default: 'draft' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

reviewCycleSchema.index({ name: 1 }, { unique: true });
reviewCycleSchema.index({ status: 1 });

export const ReviewCycle = model('ReviewCycle', reviewCycleSchema);

const goalSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, default: '', trim: true, maxlength: 400 },
    rating: { type: Number, min: 1, max: 5, default: null },
  },
  { _id: true },
);

const performanceReviewSchema = new Schema(
  {
    cycle: { type: Schema.Types.ObjectId, ref: 'ReviewCycle', required: true },
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    reviewer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    goals: { type: [goalSchema], default: [] },
    overallRating: { type: Number, min: 1, max: 5, default: null },
    strengths: { type: String, default: '', trim: true, maxlength: 2000 },
    areasForImprovement: { type: String, default: '', trim: true, maxlength: 2000 },
    comments: { type: String, default: '', trim: true, maxlength: 2000 },
    status: { type: String, enum: REVIEW_STATUSES, default: 'draft' },
    submittedAt: { type: Date, default: null },
    acknowledgedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

performanceReviewSchema.index({ cycle: 1, employee: 1, reviewer: 1 }, { unique: true });
performanceReviewSchema.index({ employee: 1, status: 1 });
performanceReviewSchema.index({ reviewer: 1, status: 1 });

export const PerformanceReview = model('PerformanceReview', performanceReviewSchema);
