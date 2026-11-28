import { NextResponse } from "next/server";
import { handler, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { deleteDocument, getDocument, updateDocument } from "@/lib/documents";
import { rateLimit } from "@/lib/rateLimit";
import { updateDocumentSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/documents/:id -> DocumentDetail (404 if missing or no access) */
export const GET = handler(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  return NextResponse.json(await getDocument(user.id, id));
});

/** PATCH /api/documents/:id { title?, content?, version } -> DocumentDetail (403 viewer, 409 stale version) */
export const PATCH = handler(async (request: Request, { params }: Ctx) => {
  const user = await requireUser();
  await rateLimit("writeDocument", user.id);
  const { id } = await params;
  const input = await parseJson(request, updateDocumentSchema);
  return NextResponse.json(await updateDocument(user.id, id, input));
});

/** DELETE /api/documents/:id -> 204 (owner only) */
export const DELETE = handler(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  await deleteDocument(user.id, id);
  return new NextResponse(null, { status: 204 });
});
