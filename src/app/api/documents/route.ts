import { NextResponse } from "next/server";
import { handler, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createDocument, listDocuments } from "@/lib/documents";
import { rateLimit } from "@/lib/rateLimit";
import { createDocumentSchema } from "@/lib/validation";

/** GET /api/documents -> { owned: DocumentSummary[], shared: DocumentSummary[] } */
export const GET = handler(async () => {
  const user = await requireUser();
  return NextResponse.json(await listDocuments(user.id));
});

/** POST /api/documents { title? } -> 201 DocumentDetail */
export const POST = handler(async (request: Request) => {
  const user = await requireUser();
  await rateLimit("createDocument", user.id);
  const input = await parseJson(request, createDocumentSchema);
  return NextResponse.json(await createDocument(user.id, input), { status: 201 });
});
