/** Instant skeleton for the dashboard. */
export default function DashboardLoading() {
  return (
    <div className="flex min-h-dvh flex-1" aria-busy="true" aria-label="Loading documents">
      <aside className="hidden w-[264px] shrink-0 border-r border-line bg-surface/70 px-4 py-5 lg:block">
        <div className="h-8 w-32 rounded-lg bg-black/[0.05]" />
        <div className="mt-7 h-12 rounded-xl bg-black/[0.06]" />
        <div className="mt-2 h-10 rounded-xl bg-black/[0.04]" />
      </aside>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 sm:px-8 lg:pt-10">
        <div className="h-4 w-28 animate-pulse rounded bg-black/[0.05]" />
        <div className="mt-2 h-10 w-44 animate-pulse rounded-lg bg-black/[0.07]" />
        <div className="mt-8 grid max-w-xl grid-cols-2 gap-3 sm:gap-4">
          <div className="h-20 animate-pulse rounded-2xl bg-black/[0.04]" />
          <div className="h-20 animate-pulse rounded-2xl bg-black/[0.04]" />
        </div>
        <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-56 animate-pulse rounded-2xl bg-black/[0.04]" />
          ))}
        </div>
      </main>
    </div>
  );
}
