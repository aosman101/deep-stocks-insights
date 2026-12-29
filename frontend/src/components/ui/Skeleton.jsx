/** Grey shapes that hold the page's layout while its data loads. */
export function Skeleton({ className = '' }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />
}

export function SkeletonCard({ lines = 3, className = '', children }) {
  return (
    <div className={`card space-y-3 ${className}`} role="status" aria-label="Loading">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-7 w-2/5" />
      {children}
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} className={`h-3 ${index === lines - 1 ? 'w-3/5' : 'w-full'}`} />
      ))}
    </div>
  )
}

const BARS = [38, 52, 44, 61, 55, 70, 64, 48, 58, 74, 66, 82, 71, 88, 79, 68, 84, 92, 80, 95]

export function SkeletonChart({ height = 260, className = '' }) {
  return (
    <div className={`flex items-end gap-1.5 ${className}`} style={{ height }} role="status" aria-label="Loading chart">
      {BARS.map((bar, index) => (
        <div key={index} className="skeleton flex-1" style={{ height: `${bar}%`, animationDelay: `${index * 45}ms` }} />
      ))}
    </div>
  )
}

export function PageSkeleton() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-3">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-9 w-72 max-w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <SkeletonCard lines={2} /><SkeletonCard lines={2} /><SkeletonCard lines={2} />
      </div>
      <SkeletonCard lines={5} />
    </div>
  )
}
