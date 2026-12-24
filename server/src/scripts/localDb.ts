/**
 * Optional local MongoDB for development when no MongoDB server is installed.
 * It downloads a MongoDB binary with mongodb-memory-server and stores data
 * in server/.data/mongo so it survives restarts.
 *
 * Usage: npm run dev:db      (then point MONGODB_URI at mongodb://127.0.0.1:27017/ems)
 * Stop it with Ctrl+C.
 */
import fs from "node:fs";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";
import { serverRoot } from "../config/env.js";

async function main() {
  const port = Number(process.env.LOCAL_DB_PORT ?? 27017);
  const dbPath = path.resolve(serverRoot, ".data/mongo");
  const downloadDir = path.resolve(serverRoot, ".data/mongodb-binaries");
  fs.mkdirSync(dbPath, { recursive: true });
  fs.mkdirSync(downloadDir, { recursive: true });

  console.log("[local-db] Starting a local MongoDB instance (first run downloads the binary)...");
  const mongod = await MongoMemoryServer.create({
    instance: { port, dbPath, ip: "127.0.0.1", storageEngine: "wiredTiger" },
    binary: { downloadDir },
  });

  console.log(`[local-db] MongoDB is ready: ${mongod.getUri("ems")}`);
  console.log("[local-db] Data directory:", dbPath);
  console.log("[local-db] Keep this running, then start the app with: npm run dev");
  console.log("[local-db] Press Ctrl+C to stop.");

  const stop = async () => {
    console.log("\n[local-db] Stopping MongoDB...");
    await mongod.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((error) => {
  console.error("[local-db] Failed to start local MongoDB:", error instanceof Error ? error.message : error);
  process.exit(1);
});
