import { NextResponse } from "next/server";
import { handler } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { removeShare } from "@/lib/documents";
import { rateLimit } from "@/lib/rateLimit";

type Ctx = { params: Promise<{ id: string; userId: string }> };

/** DELETE /api/documents/:id/shares/:userId -> DocumentDetail. Revokes access; owner only. */
export const DELETE = handler(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser();
  await rateLimit("share", user.id);
  const { id, userId } = await params;
  return NextResponse.json(await removeShare(user.id, id, userId));
});
