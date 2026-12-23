export function FeedSkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5" aria-label="Loading items">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="bg-surface rounded-3xl overflow-hidden shadow-[var(--shadow-soft)]">
          <div className="aspect-[4/3] skeleton" />
          <div className="p-5 space-y-3">
            <div className="h-4 w-28 rounded skeleton" />
            <div className="h-5 w-3/4 rounded skeleton" />
            <div className="h-3.5 w-1/2 rounded skeleton" />
            <div className="pt-3 flex items-center gap-3 border-t border-slate-100">
              <div className="h-9 w-16 rounded-xl skeleton" />
              <div className="h-9 w-16 rounded-xl skeleton" />
              <div className="h-9 flex-1 rounded-xl skeleton" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
