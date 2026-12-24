import mongoose from 'mongoose';
import { env } from './env.js';

mongoose.set('strictQuery', true);

/**
 * Make sure the connection string points at a database. URIs without a path
 * (for example Atlas URIs such as mongodb+srv://host/?retryWrites=true) would
 * otherwise fall back to the "test" database.
 */
export function withDatabaseName(uri: string, dbName = process.env.MONGODB_DB_NAME?.trim() || "ems"): string {
  const match = /^(mongodb(?:\+srv)?:\/\/[^/]+)(\/[^?]*)?(\?.*)?$/.exec(uri);
  if (!match) return uri;
  const [, base, pathPart, query = ""] = match;
  if (pathPart && pathPart.length > 1) return uri;
  return `${base}/${dbName}${query}`;
}

export async function connectDb(uri: string = env.MONGODB_URI): Promise<void> {
  await mongoose.connect(withDatabaseName(uri), {
    serverSelectionTimeoutMS: 15000,
  });
}

export async function disconnectDb(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export async function clearDb(): Promise<void> {
  if (mongoose.connection.readyState !== 1) return;
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
}
