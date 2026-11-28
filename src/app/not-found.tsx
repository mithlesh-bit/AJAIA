import Link from "next/link";
import { Icon } from "@/components/Icon";
import { buttonClass } from "@/components/styles";
import { Logo } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col px-5 py-6">
      <Logo />
      <main className="flex flex-1 flex-col items-center justify-center text-center">
        <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-50 text-brand">
          <Icon name="search" size={28} />
        </span>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Page not found</h1>
        <p className="mt-2 max-w-sm text-[15px] text-muted">The page you&apos;re looking for doesn&apos;t exist or has moved.</p>
        <Link href="/" className={`${buttonClass("primary")} mt-7`}>
          <Icon name="arrowLeft" size={16} /> Back to my documents
        </Link>
      </main>
    </div>
  );
}
