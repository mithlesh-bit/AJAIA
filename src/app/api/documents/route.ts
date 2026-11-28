import { NextResponse } from "next/server";
import { handler, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { createDocument, listDocuments } from "@/lib/documents";
import { rateLimit } from "@/lib/rateLimit";
import { createDocumentSchema } from "@/lib/validation";

/** GET /api/documents -> { owned: DocumentSummary[], shared: DocumentSummary[] } */
export const GET = handler(async () => {
  const t0 = performance.now();
  const user = await requireUser();
  const t1 = performance.now();
  await connectDb();
  const t2 = performance.now();
  const lists = await listDocuments(user.id);
  const t3 = performance.now();
  // Server-Timing shows up in browser devtools: where the time on this request goes.
  const timing = `auth;dur=${(t1 - t0).toFixed(1)}, db-connect;dur=${(t2 - t1).toFixed(1)}, queries;dur=${(t3 - t2).toFixed(1)}`;
  return NextResponse.json(lists, { headers: { "Server-Timing": timing } });
});

/** POST /api/documents { title? } -> 201 DocumentDetail */
export const POST = handler(async (request: Request) => {
  const user = await requireUser();
  await rateLimit("createDocument", user.id);
  const input = await parseJson(request, createDocumentSchema);
  return NextResponse.json(await createDocument(user.id, input), { status: 201 });
});
