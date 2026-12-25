import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { ALLOWED_UPLOAD_MIME_TYPES } from '@ems/shared';
import { env } from '../config/env.js';
import { ApiError } from '../lib/errors.js';

export function ensureUploadDir(): void {
  fs.mkdirSync(env.uploadDir, { recursive: true });
}

export const uploadDocumentFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadBytes, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowedExtensions: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
    };
    const expectedMimeType = allowedExtensions[path.extname(file.originalname).toLowerCase()];
    if (
      !(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(file.mimetype) ||
      expectedMimeType !== file.mimetype
    ) {
      cb(new ApiError(400, 'INVALID_FILE_TYPE', 'Only PDF, DOCX, PNG and JPEG files are allowed.'));
      return;
    }
    cb(null, true);
  },
}).single('file');

/** Resolve a stored file name inside the upload directory, blocking path traversal. */
export function resolveStoredFile(storedName: string): string | null {
  const safeName = path.basename(storedName);
  if (!safeName || safeName !== storedName) return null;
  const fullPath = path.resolve(env.uploadDir, safeName);
  if (!fullPath.startsWith(path.resolve(env.uploadDir) + path.sep)) return null;
  return fs.existsSync(fullPath) ? fullPath : null;
}

export function removeStoredFile(storedName: string | null | undefined): void {
  if (!storedName) return;
  const fullPath = resolveStoredFile(storedName);
  if (fullPath) {
    fs.unlink(fullPath, () => undefined);
  }
}
