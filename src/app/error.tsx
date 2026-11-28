"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Icon } from "@/components/Icon";
import { buttonClass } from "@/components/styles";

/** Error boundary for any page: a calm message and a retry, never a blank screen or stack trace. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-5 py-16 text-center">
      <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-3xl bg-red-50 text-red-600">
        <Icon name="alert" size={28} />
      </span>
      <h1 className="font-serif text-3xl font-semibold tracking-tight">Something went wrong</h1>
      <p className="mt-2 max-w-sm text-[15px] text-muted">
        This page hit an unexpected error. Your saved work is safe. Try again, or head back to your documents.
      </p>
      {error.digest && <p className="mt-3 font-mono text-xs text-faint">Reference: {error.digest}</p>}
      <div className="mt-7 flex gap-3">
        <button onClick={reset} className={buttonClass("primary")}>
          Try again
        </button>
        <Link href="/" className={buttonClass("secondary")}>
          My documents
        </Link>
      </div>
    </main>
  );
}
