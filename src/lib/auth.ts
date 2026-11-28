import { cookies } from "next/headers";
import { isValidObjectId } from "mongoose";
import { cache } from "react";
import { connectDb } from "./db";
import { toPublicUser, type PublicUser } from "./documents";
import { HttpError } from "./errors";
import { User } from "./models";
import { SESSION_COOKIE, verifySession } from "./session";

export interface CurrentUser extends PublicUser {
  /** True until the person has told us their name (first sign-in). */
  needsName: boolean;
}

/**
 * Resolves the signed-in user from the session cookie, or null.
 * Fast path: identity comes from the signed token (no database call). Older tokens
 * without claims fall back to one lookup. Memoized per request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const claims = await verifySession(token);
  if (!claims || !isValidObjectId(claims.sub)) return null;
  if (claims.email !== undefined && claims.name !== undefined) {
    const name = claims.name.trim();
    return {
      id: claims.sub,
      email: claims.email,
      name: name || claims.email.split("@")[0],
      verified: true,
      needsName: !name,
    };
  }
  await connectDb();
  const user = await User.findById(claims.sub).select("name email verifiedAt").lean();
  return user ? { ...toPublicUser(user), needsName: !user.name?.trim() } : null;
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Please sign in");
  return user;
}

/** Only allow same-site relative paths as post-login redirects (no open redirects). */
export function safeNextPath(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
