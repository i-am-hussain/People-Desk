import { Schema, model } from 'mongoose';
import { ANNOUNCEMENT_PRIORITIES, ROLES } from '@ems/shared';

const announcementSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    body: { type: String, required: true, trim: true, maxlength: 5000 },
    audienceRoles: { type: [{ type: String, enum: ROLES }], required: true },
    priority: { type: String, enum: ANNOUNCEMENT_PRIORITIES, default: 'normal' },
    pinned: { type: Boolean, default: false },
    publishAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

announcementSchema.index({ isActive: 1, publishAt: -1 });
announcementSchema.index({ audienceRoles: 1 });

export const Announcement = model('Announcement', announcementSchema);
