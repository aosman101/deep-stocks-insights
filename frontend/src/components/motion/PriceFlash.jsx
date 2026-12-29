import { useEffect, useRef, useState } from 'react'

/** Flashes green or red behind its content when `value` rises or falls. */
export default function PriceFlash({ value, children, className = '' }) {
  const previous = useRef(value)
  const [flash, setFlash] = useState({ direction: '', count: 0 })

  useEffect(() => {
    const before = previous.current
    previous.current = value
    if (before == null || value == null || before === value) return
    setFlash((old) => ({ direction: value > before ? 'up' : 'down', count: old.count + 1 }))
  }, [value])

  return (
    <span className={`relative inline-block ${className}`} data-flash={flash.direction || undefined}>
      {flash.count > 0 && (
        <span
          key={flash.count}
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-x-1.5 -inset-y-0.5 opacity-0 animate-flash ${flash.direction === 'up' ? 'bg-bull/40' : 'bg-bear/40'}`}
        />
      )}
      <span className="relative">{children}</span>
    </span>
  )
}
