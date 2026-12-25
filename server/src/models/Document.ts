import { Schema, model } from 'mongoose';
import { DOCUMENT_CATEGORIES, ROLES } from '@ems/shared';

const storedFileSchema = new Schema(
  {
    originalName: { type: String, required: true },
    storedName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true, select: false },
  },
  { _id: false },
);

const documentSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    category: { type: String, enum: DOCUMENT_CATEGORIES, required: true },
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
    allowedRoles: { type: [{ type: String, enum: ROLES }], required: true },
    issueDate: { type: String, default: null },
    expiryDate: { type: String, default: null },
    file: { type: storedFileSchema, default: null },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

documentSchema.index({ employee: 1 });
documentSchema.index({ allowedRoles: 1 });
documentSchema.index({ category: 1 });
documentSchema.index({ createdAt: -1 });

export const DocumentModel = model('Document', documentSchema);
