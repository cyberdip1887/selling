export function AccountCardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      aria-label="Loading account cards"
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6"
    >
      {Array.from({ length: count }).map((_, slot) => (
        <div
          key={slot}
          className="market-card overflow-hidden flex flex-col"
          style={{ animationDelay: `${slot * 60}ms` }}
        >
          <div className="p-3 pb-0">
            <div className="aspect-video w-full rounded-xl skeleton-shimmer border border-purple/20" />
          </div>
          <div className="px-4 pt-3.5 pb-1 flex flex-col gap-2">
            <div className="h-5 w-2/3 rounded-md skeleton-shimmer" />
            <div className="h-3.5 w-1/2 rounded-md skeleton-shimmer" />
          </div>
          <div className="px-4 py-2.5 flex-1 flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="h-3 w-11/12 rounded skeleton-shimmer" />
              <div className="h-3 w-4/5 rounded skeleton-shimmer" />
              <div className="h-3 w-2/3 rounded skeleton-shimmer" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="h-12 rounded-xl glass-tile skeleton-shimmer" />
              <div className="h-12 rounded-xl glass-tile skeleton-shimmer" />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-purple/15">
              <div className="h-9 rounded-md skeleton-shimmer" />
              <div className="h-9 rounded-md skeleton-shimmer" />
            </div>
          </div>
          <div className="px-4 py-3 glass-footer flex items-center justify-between gap-2">
            <div className="h-6 w-16 rounded-md skeleton-shimmer" />
            <div className="flex items-center gap-1.5">
              <div className="h-8 w-16 rounded-xl skeleton-shimmer" />
              <div className="h-8 w-16 rounded-xl skeleton-shimmer" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function PageReloadSkeleton() {
  return (
    <main
      aria-label="Reloading store content"
      className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-4 flex flex-col gap-8"
    >
      {/* Search bar placeholder */}
      <div className="h-[54px] rounded-xl glass-tile skeleton-shimmer border border-purple/20" />

      {/* Title placeholder */}
      <div className="flex flex-col gap-2">
        <div className="h-8 w-64 rounded-lg skeleton-shimmer" />
        <div className="h-4 w-96 max-w-full rounded-md skeleton-shimmer" />
      </div>

      {/* Product cards skeleton */}
      <AccountCardsSkeleton count={4} />

      {/* Protection cards skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[0, 1].map((idx) => (
          <div key={idx} className="section-card p-6 flex flex-col gap-3">
            <div className="w-10 h-10 rounded-xl skeleton-shimmer" />
            <div className="h-5 w-44 rounded-md skeleton-shimmer" />
            <div className="h-3.5 w-full rounded skeleton-shimmer" />
            <div className="h-3.5 w-5/6 rounded skeleton-shimmer" />
            <div className="h-3.5 w-4/6 rounded skeleton-shimmer" />
          </div>
        ))}
      </div>
    </main>
  );
}
