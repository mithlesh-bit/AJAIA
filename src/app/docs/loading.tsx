/** Instant skeleton while a document (or a new one) loads, so clicks feel immediate. */
export default function DocumentLoading() {
  return (
    <div className="flex min-h-dvh flex-1 flex-col" aria-busy="true" aria-label="Loading document">
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-3 py-2.5 sm:px-6">
          <div className="h-10 w-10 rounded-xl bg-black/[0.04]" />
          <div className="flex-1 space-y-1.5">
            <div className="h-5 w-48 animate-pulse rounded-md bg-black/[0.06]" />
            <div className="h-3 w-24 animate-pulse rounded-md bg-black/[0.04]" />
          </div>
          <div className="h-10 w-24 animate-pulse rounded-full bg-black/[0.05]" />
          <div className="h-9 w-9 rounded-full bg-black/[0.05]" />
        </div>
      </header>
      <div className="px-2 pt-3 sm:px-6">
        <div className="mx-auto h-[50px] max-w-[860px] animate-pulse rounded-2xl border border-line bg-surface" />
      </div>
      <main className="flex-1 px-0 pt-3 sm:px-6 sm:pt-5">
        <div className="mx-auto min-h-[70vh] max-w-[794px] space-y-4 bg-surface px-6 py-12 sm:rounded-sm sm:px-[76px] sm:py-[72px] sm:shadow-[var(--shadow-card)]">
          <div className="h-8 w-2/3 animate-pulse rounded-md bg-black/[0.06]" />
          {[92, 100, 84, 96, 70].map((w, i) => (
            <div key={i} className="h-3.5 animate-pulse rounded bg-black/[0.045]" style={{ width: `${w}%` }} />
          ))}
        </div>
      </main>
    </div>
  );
}
