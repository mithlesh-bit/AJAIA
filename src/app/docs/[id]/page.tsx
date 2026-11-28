import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { DocumentEditor } from "@/components/DocumentEditor";
import { getCurrentUser } from "@/lib/auth";
import { getDocument } from "@/lib/documents";
import { HttpError } from "@/lib/errors";

// One lookup per request, shared by generateMetadata and the page.
const loadDoc = cache(async (userId: string, id: string) =>
  getDocument(userId, id).catch((err) => {
    if (err instanceof HttpError && err.status === 404) return null;
    throw err;
  }),
);

export async function generateMetadata({ params }: PageProps<"/docs/[id]">): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const doc = user ? await loadDoc(user.id, id) : null;
  // The tab title doubles as the file name for "Save as PDF".
  return { title: doc?.title ?? "Document" };
}

export default async function DocumentPage({ params }: PageProps<"/docs/[id]">) {
  const { id } = await params;
  const user = await getCurrentUser();
  // Shared links send people here; bring them back after sign-in.
  if (!user || user.needsName) redirect(`/login?next=${encodeURIComponent(`/docs/${id}`)}`);

  const doc = await loadDoc(user.id, id);
  if (!doc) notFound();

  return <DocumentEditor initialDoc={doc} user={user} />;
}
