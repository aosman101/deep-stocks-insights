/** A strip of prices that scrolls by, and pauses while the pointer or keyboard is on it. */
import { Link } from 'react-router-dom'
import PriceFlash from '../motion/PriceFlash'
import { formatChartPrice } from '../../lib/chart'

function Strip({ items, copy }) {
  return (
    <ul className={`flex ${copy ? 'marquee-copy' : ''}`} aria-hidden={copy || undefined}>
      {items.map((quote) => {
        const up = quote.change_24h_pct >= 0
        return (
          <li key={quote.asset}>
            <Link
              to={`/markets?asset=${quote.asset}&view=chart`} tabIndex={copy ? -1 : undefined}
              className="group flex items-center gap-3 px-6 py-3 font-mono text-xs"
            >
              <span className="text-parchment-muted transition-colors group-hover:text-ember-400">{quote.asset}</span>
              <PriceFlash value={quote.price} className="text-parchment">${formatChartPrice(quote.price)}</PriceFlash>
              {quote.change_24h_pct != null && (
                <span className={up ? 'text-bull' : 'text-bear'}>{up ? '▲' : '▼'} {Math.abs(quote.change_24h_pct).toFixed(2)}%</span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export default function Ticker({ quotes }) {
  const items = Object.values(quotes).filter((quote) => quote.price != null)
  if (!items.length) return <div className="h-[41px] border-y border-surface-border" />
  // Repeated until one half is wider than any screen, so the loop has no gap.
  const half = Array.from({ length: Math.ceil(14 / items.length) })
  return (
    <nav aria-label="Latest prices" className="marquee border-y border-surface-border bg-surface-deep/40">
      <div className="marquee-track animate-marquee">
        {[...half, ...half].map((_, index) => <Strip key={index} items={items} copy={index > 0} />)}
      </div>
    </nav>
  )
}
