import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Both src/config and dist/config resolve to the server package root.
const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const serverRoot = path.resolve(currentDir, '../..');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().trim().min(1).default('mongodb://127.0.0.1:27017/ems'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must contain at least 16 characters'),
  JWT_EXPIRES_IN: z.string().trim().default('8h'),
  CLIENT_ORIGIN: z.string().trim().default('http://localhost:5173,http://127.0.0.1:5173'),
  COOKIE_SECURE: z.enum(['true', 'false']).default(process.env.VERCEL === '1' ? 'true' : 'false'),
  UPLOAD_DIR: z.string().trim().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().min(1).max(10).default(process.env.VERCEL === '1' ? 3 : 5),
});

// Shells sometimes export PORT=0 (for example in test runners). Treat it as "unset" so .env wins.
const rawEnv: NodeJS.ProcessEnv = { ...process.env };
if (rawEnv.PORT !== undefined && ["", "0"].includes(rawEnv.PORT.trim())) {
  delete rawEnv.PORT;
}

const parsed = envSchema.safeParse(rawEnv);

if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `- ${issue.path.join('.')}: ${issue.message}`).join('\n');
  throw new Error(`Invalid environment configuration. Check server/.env (see server/.env.example):\n${details}`);
}

const raw = parsed.data;

export const env = {
  ...raw,
  clientOrigins: raw.CLIENT_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  uploadDir: path.isAbsolute(raw.UPLOAD_DIR) ? raw.UPLOAD_DIR : path.resolve(serverRoot, raw.UPLOAD_DIR),
  maxUploadBytes: Math.round(raw.MAX_UPLOAD_MB * 1024 * 1024),
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  cookieSecure: raw.COOKIE_SECURE === 'true',
};
