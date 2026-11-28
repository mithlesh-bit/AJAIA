import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/AuthScreen";
import { getCurrentUser, safeNextPath } from "@/lib/auth";
import { DEMO_OTP, SEED_USERS } from "@/lib/seed";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const nextPath = safeNextPath(typeof next === "string" ? next : null);
  const user = await getCurrentUser();
  if (user && !user.needsName) redirect(nextPath);

  return (
    <AuthScreen
      next={nextPath}
      initialStep={user ? "name" : "email"}
      demoUsers={SEED_USERS.map((u) => ({ ...u }))}
      demoCode={DEMO_OTP}
    />
  );
}
