import { cookies } from "next/headers";
import { isValidObjectId } from "mongoose";
import { connectDb } from "./db";
import { toPublicUser, type PublicUser } from "./documents";
import { HttpError } from "./errors";
import { User } from "./models";
import { SESSION_COOKIE, verifySession } from "./session";

export interface CurrentUser extends PublicUser {
  /** True until the person has told us their name (first sign-in). */
  needsName: boolean;
}

/** Resolves the signed-in user from the session cookie, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const userId = await verifySession(token);
  if (!userId || !isValidObjectId(userId)) return null;
  await connectDb();
  const user = await User.findById(userId).select("name email verifiedAt").lean();
  return user ? { ...toPublicUser(user), needsName: !user.name?.trim() } : null;
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Please sign in");
  return user;
}

/** Only allow same-site relative paths as post-login redirects (no open redirects). */
export function safeNextPath(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
