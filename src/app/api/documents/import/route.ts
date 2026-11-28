import { NextResponse } from "next/server";
import { handler } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createDocument } from "@/lib/documents";
import { HttpError, badRequest } from "@/lib/errors";
import { MAX_IMPORT_BYTES, fileToDocument } from "@/lib/import";
import { rateLimit } from "@/lib/rateLimit";

/** POST /api/documents/import (multipart, field "file": .txt | .md | .docx, <= 2 MB) -> 201 DocumentDetail */
export const POST = handler(async (request: Request) => {
  const user = await requireUser();
  await rateLimit("importFile", user.id);
  // Refuse obviously oversized uploads before reading the body into memory.
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_IMPORT_BYTES + 64 * 1024) throw new HttpError(413, "File is larger than 2 MB");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw badRequest("Expected a multipart form upload");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Choose a file to upload");

  const { title, html } = await fileToDocument(file.name, Buffer.from(await file.arrayBuffer()));
  const doc = await createDocument(user.id, { title, content: html, importedFrom: file.name.slice(0, 200) });
  return NextResponse.json(doc, { status: 201 });
});
