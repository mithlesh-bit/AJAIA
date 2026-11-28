import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, beforeAll } from "vitest";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/errors";
import { User } from "@/lib/models";
import { ensureSeedUsers } from "@/lib/seed";

/** Starts a throwaway MongoDB for the current test file and connects the app to it. */
export function setupTestDb() {
  let mongo: MongoMemoryServer;
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongo.getUri();
    await connectDb();
    await ensureSeedUsers(); // the app seeds in the background; tests need the users now
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
}

export async function userId(email: string) {
  return String((await User.findOne({ email }).lean())!._id);
}

/** Resolves to the HttpError status a promise rejects with (fails if it resolves). */
export async function status(promise: Promise<unknown>) {
  const err = await promise.then(() => null, (e) => e);
  if (!(err instanceof HttpError)) throw new Error(`Expected HttpError, got ${err}`);
  return err.status;
}
