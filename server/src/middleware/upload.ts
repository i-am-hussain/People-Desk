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

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    try {
      ensureUploadDir();
      cb(null, env.uploadDir);
    } catch (error) {
      cb(error as Error, env.uploadDir);
    }
  },
  filename: (_req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 10);
    cb(null, `${Date.now()}-${crypto.randomUUID()}${extension}`);
  },
});

export const uploadDocumentFile = multer({
  storage,
  limits: { fileSize: env.maxUploadBytes, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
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
