const SIZES = { sm: 'h-4', md: 'h-7', lg: 'h-10' }

/** Three rising bars, like a small chart being drawn. */
export default function LoadingSpinner({ size = 'md', className = '' }) {
  return (
    <div className={`flex items-center justify-center ${className}`} role="status" aria-label="Loading">
      <div className={`flex items-end gap-1 ${SIZES[size]}`}>
        {[0, 1, 2, 3].map((bar) => (
          <span key={bar} className="loader-bar h-full w-1 bg-ember-500" style={{ animationDelay: `${bar * 130}ms` }} />
        ))}
      </div>
    </div>
  )
}
