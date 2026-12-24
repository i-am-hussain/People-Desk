import { createApp } from "./app.js";
import { connectDb, disconnectDb } from "./config/db.js";
import { env } from "./config/env.js";
import { ensureUploadDir } from "./middleware/upload.js";

async function main() {
  await connectDb();
  ensureUploadDir();

  const app = createApp();
  const host = process.env.HOST ?? "127.0.0.1";
  const server = app.listen(env.PORT, host, () => {
    console.log(`[server] API ready at http://${host}:${env.PORT}`);
    console.log(`[server] Environment: ${env.NODE_ENV}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[server] ${signal} received, shutting down`);
    server.close(() => {
      disconnectDb()
        .catch(() => undefined)
        .finally(() => process.exit(0));
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("[server] Failed to start:", error instanceof Error ? error.message : error);
  process.exit(1);
});
