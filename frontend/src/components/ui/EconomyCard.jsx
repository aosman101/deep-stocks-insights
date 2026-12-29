import { useState } from 'react'
import AnimatedNumber from '../motion/AnimatedNumber'
import { Skeleton } from './Skeleton'

const SERIES = [
  { key: 'fed_funds_rate', label: 'US interest rate', unit: '%', about: 'What banks pay to borrow overnight. Higher rates usually weigh on shares and crypto.' },
  { key: 'cpi_yoy', label: 'Inflation, yearly', unit: '%', about: 'How much US prices rose in a year. High inflation makes rate cuts less likely.' },
  { key: 'treasury_10y', label: '10-year Treasury', unit: '%', about: 'What the US pays to borrow for ten years. Rising yields can pressure growth shares.' },
  { key: 'unemployment', label: 'Unemployment', unit: '%', about: 'The share of US workers looking for a job. A quick rise can signal a slowdown.' },
  { key: 'usd_index', label: 'US dollar index', unit: '', about: 'The dollar against other currencies. A strong dollar often weighs on gold and crypto.' },
  { key: 'vix', label: 'Volatility (VIX)', unit: '', about: 'How much movement traders expect in US shares. Above 30 is usually a nervous market.' },
  { key: 'cpi', label: 'Consumer prices (CPI)', unit: '', about: 'The price index that yearly inflation is worked out from.' },
  { key: 'gdp', label: 'US GDP, $bn', unit: '', about: 'The size of the US economy. Two falling quarters in a row are often called a recession.' },
]

/** Every economic figure in one card. Pointing at one, or tapping it, explains what it means. */
export default function EconomyCard({ macro, loading }) {
  const [shown, setShown] = useState(null)
  const figures = SERIES.filter((item) => typeof macro?.[item.key]?.value === 'number')
  const live = (macro?.live_series ?? []).length > 0   // without a FRED key the server can only send samples
  const about = figures.find((item) => item.key === shown)?.about

  return (
    <div className="card">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h3 className="font-display text-base font-semibold text-parchment">Economic indicators</h3>
        {!loading && macro && (
          <p className={`text-right text-[11px] ${live ? 'text-parchment-faint' : 'text-ember-500'}`}>
            {live ? 'Source: FRED' : 'Sample figures. Add a FRED key for live data'}
          </p>
        )}
      </div>
      {loading ? (
        <div className="grid grid-cols-2 gap-2">{SERIES.map((item) => <Skeleton key={item.key} className="h-12" />)}</div>
      ) : figures.length === 0 ? (
        <p className="text-sm text-parchment-muted">Economic figures are unavailable right now.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-surface-border">
            {figures.map((item) => (
              <button
                key={item.key} type="button" aria-describedby="economy-about"
                onPointerEnter={() => setShown(item.key)} onFocus={() => setShown(item.key)} onClick={() => setShown(item.key)}
                className={`px-3 py-2.5 text-left transition-colors ${shown === item.key ? 'bg-surface-hover' : 'bg-surface-card'}`}
              >
                <span className="block text-xs text-parchment-faint">{item.label}</span>
                <span className="mt-0.5 block font-mono text-[15px] tabular-nums text-parchment">
                  <AnimatedNumber value={macro[item.key].value} from={0} format={(number) => `${number.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${item.unit}`} />
                </span>
              </button>
            ))}
          </div>
          <p id="economy-about" aria-live="polite" className="mt-3 min-h-[2.5rem] text-xs leading-relaxed text-parchment-muted">
            {about ?? 'Point at a figure, or tap it, to see what it means.'}
          </p>
        </>
      )}
    </div>
  )
}
