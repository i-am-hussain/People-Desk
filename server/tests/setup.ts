import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Configure the environment before any server module (and env.ts) is imported.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-only-secret-value-that-is-long-enough-123456";
process.env.JWT_EXPIRES_IN = "1h";
process.env.COOKIE_SECURE = "false";
process.env.CLIENT_ORIGIN = "http://localhost:5173";
process.env.MAX_UPLOAD_MB = "1";
process.env.PORT = "5055";
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "ems-test-uploads-"));

// Keep the MongoDB binary used by mongodb-memory-server inside the project (gitignored).
process.env.MONGOMS_DOWNLOAD_DIR =
  process.env.MONGOMS_DOWNLOAD_DIR ?? path.resolve(process.cwd(), ".data/test-binaries");
