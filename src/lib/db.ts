import mongoose from "mongoose";
import { ensureSeedUsers } from "./seed";

type Cache = { promise: Promise<typeof mongoose> | null };

// Cache the connection on globalThis so dev hot reloads and warm serverless
// invocations reuse one connection instead of opening a new pool per request.
const g = globalThis as unknown as { __ajaiaMongo?: Cache };
const cache: Cache = (g.__ajaiaMongo ??= { promise: null });

async function resolveUri(): Promise<string> {
  const uri = process.env.MONGODB_URI?.trim();
  if (uri) return uri;
  if (process.env.NODE_ENV === "production") {
    throw new Error("MONGODB_URI is not set. Add it to your environment variables.");
  }
  // Zero-setup local dev: spin up a throwaway MongoDB. Data resets when the server restarts.
  const { MongoMemoryServer } = await import("mongodb-memory-server");
  const server = await MongoMemoryServer.create();
  console.warn("[db] MONGODB_URI not set -> using in-memory MongoDB (data resets on restart)");
  return server.getUri();
}

export function connectDb(): Promise<typeof mongoose> {
  cache.promise ??= (async () => {
    const conn = await mongoose.connect(await resolveUri(), {
      dbName: process.env.MONGODB_DB || "ajaia_docs",
      serverSelectionTimeoutMS: 10_000,
    });
    // Make sure the demo accounts exist, without making this request wait for it.
    ensureSeedUsers().catch((err) => console.error("[db] seeding demo users failed", err));
    return conn;
  })().catch((err) => {
    cache.promise = null; // allow a retry on the next request
    throw err;
  });
  return cache.promise;
}
