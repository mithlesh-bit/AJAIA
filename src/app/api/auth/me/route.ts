import { NextResponse } from "next/server";
import { handler, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/lib/models";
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
  return NextResponse.json({ user: { ...user, name, needsName: false } });
});
