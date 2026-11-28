import { NextResponse } from "next/server";
import { handler, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/lib/session";
import { profileSchema } from "@/lib/validation";

/** GET /api/auth/me -> { user } (401 when signed out) */
export const GET = handler(async () => {
  return NextResponse.json({ user: await requireUser() });
});

/** PATCH /api/auth/me { name } -> { user }. Used on first sign-in to set a display name. */
export const PATCH = handler(async (request: Request) => {
  const user = await requireUser();
  const { name } = await parseJson(request, profileSchema);
  await connectDb();
  await User.updateOne({ _id: user.id }, { $set: { name } });
  const res = NextResponse.json({ user: { ...user, name, needsName: false } });
  // The session token carries the name, so issue a fresh one.
  res.cookies.set(SESSION_COOKIE, await signSession({ id: user.id, name, email: user.email }), sessionCookieOptions);
  return res;
});
