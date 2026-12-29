import { useId } from 'react'

/** The mark (first light behind a price line) and the name beside it. */
export default function Logo({ className = '' }) {
  const id = useId()
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <svg viewBox="0 0 32 32" className="h-9 w-9 flex-shrink-0" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="1" x2="1" y2="0">
            <stop stopColor="#6ea0ff" /><stop offset=".4" stopColor="#b597f2" />
            <stop offset=".7" stopColor="#f29fb0" /><stop offset="1" stopColor="#f9c27a" />
          </linearGradient>
        </defs>
        <rect x=".5" y=".5" width="31" height="31" rx="8" fill="#141a2e" stroke="#3b4873" />
        <path d="M8 21a8 8 0 0 1 16 0z" fill={`url(#${id})`} />
        <path d="M5 21l6 0 3 4 4-7 3 3h6" fill="none" stroke="#e8ebf7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="whitespace-nowrap font-display text-base [word-spacing:0] font-semibold leading-tight text-parchment">Deep Stock Insights</span>
    </div>
  )
}
