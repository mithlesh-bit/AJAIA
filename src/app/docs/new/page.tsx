import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createDocument } from "@/lib/documents";
import { rateLimit } from "@/lib/rateLimit";

/**
 * "New document" in one hop: create it on the server and redirect straight into the editor.
 * It's opened only by the app's own button (router.push), never a prefetched <Link>. Because a
 * GET with a side effect could be triggered by another site linking here, cross-site requests
 * are sent to the dashboard instead of creating anything.
 */
export default async function NewDocumentPage() {
  const site = (await headers()).get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") redirect("/");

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
