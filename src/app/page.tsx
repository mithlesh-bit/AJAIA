import { redirect } from "next/navigation";
import { Dashboard } from "@/components/Dashboard";
import { getCurrentUser } from "@/lib/auth";
import { listDocuments } from "@/lib/documents";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user || user.needsName) redirect("/login");
  // Send the list with the page: no second request before anything shows.
  const initialLists = await listDocuments(user.id).catch(() => null);
  return <Dashboard user={user} initialLists={initialLists} />;
}
