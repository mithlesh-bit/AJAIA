import { NextResponse } from "next/server";
import { handler, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { setLinkAccess } from "@/lib/documents";
import { rateLimit } from "@/lib/rateLimit";
import { linkAccessSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PUT /api/documents/:id/link { enabled, role } -> DocumentDetail
 * "Anyone with the link" access. Owner only. Link visitors must still sign in.
 */
export const PUT = handler(async (request: Request, { params }: Ctx) => {
  const user = await requireUser();
  await rateLimit("share", user.id);
  const { id } = await params;
  const input = await parseJson(request, linkAccessSchema);
  return NextResponse.json(await setLinkAccess(user.id, id, input));
});
