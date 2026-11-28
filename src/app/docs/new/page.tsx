import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createDocument } from "@/lib/documents";
import { rateLimit } from "@/lib/rateLimit";

/**
 * "New document" in one hop: create it on the server and redirect straight into the editor.
 * (Linked only from a button with router.push, never a prefetched <Link>, so prefetching
 * can't create documents.)
 */
export default async function NewDocumentPage() {
  const user = await getCurrentUser();
  if (!user || user.needsName) redirect("/login?next=%2F");
  let id: string;
  try {
    await rateLimit("createDocument", user.id);
    id = (await createDocument(user.id)).id;
  } catch {
    redirect("/"); // rate limited or database hiccup: back to the dashboard
  }
  redirect(`/docs/${id}`);
}
