export function SkeletonCard({ className = '' }) {
  return (
    <div className={`card p-4 ${className}`}>
      <div className="skeleton h-3 w-20 mb-3 rounded-full" />
      <div className="skeleton h-8 w-32 mb-2 rounded-full" />
      <div className="skeleton h-3 w-16 rounded-full" />
    </div>
  )
}

export function SkeletonList({ rows = 5 }) {
  return (
    <div className="bg-white dark:bg-surface-card-dark rounded-card shadow-card dark:shadow-card-dark overflow-hidden">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i}>
          <div className="flex items-center gap-3 px-4 py-3">
            <div className="skeleton h-10 w-10 rounded-full flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-3 w-28 rounded-full" />
              <div className="skeleton h-3 w-20 rounded-full" />
            </div>
            <div className="skeleton h-4 w-14 rounded-full" />
          </div>
          {i < rows - 1 && (
            <div className="h-px bg-ios-gray5 dark:bg-surface-card-dark2 ml-16" />
          )}
        </div>
      ))}
    </div>
  )
}

export function SkeletonChart({ height = 200 }) {
  return (
    <div className="skeleton w-full rounded-card" style={{ height }} />
  )
}
