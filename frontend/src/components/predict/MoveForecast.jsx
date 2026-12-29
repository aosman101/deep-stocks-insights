/** How far the price is likely to move. Never which way. */
import { useState } from 'react'
import { motion } from 'motion/react'
import { Activity, AlertTriangle } from 'lucide-react'
import TrendLine from '../charts/TrendLine'
import AnimatedNumber from '../motion/AnimatedNumber'
import { Reveal, Stagger, StaggerItem } from '../motion/Reveal'
import { Skeleton, SkeletonCard } from '../ui/Skeleton'
import { useSeen } from '../../hooks/useSeen'
import { EASE } from '../../lib/motion'

const HORIZON_LABELS = { '1d': 'Next day', '3d': 'Next 3 days', '7d': 'Next 7 days' }

/** `scale` sets the decimals: pass the asset's price when showing a small change in it. */
export function formatPrice(value, scale = value) {
  if (value == null) return '—'
  const digits = Math.abs(scale) < 1 ? 5 : Math.abs(scale) < 10 ? 4 : 2
  return `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: digits })}`
}

const formatChance = (value) => (value < 1 ? 'under 1%' : `${Math.round(value)}%`)

/** Where the 50% and 90% ranges sit around today's price. They grow outwards from it. */
function RangeBar({ row, price, widest, focus }) {
  const [track, seen] = useSeen()
  const place = (value) => 50 + ((value - price) / widest) * 50
  const span = (range, tone, delay) => {
    const [left, right] = [place(range.lower), place(range.upper)]
    return (
      <motion.div
        key={tone}
        className={`absolute inset-y-0 ${tone}`}
        style={{ left: `${left}%`, width: `${right - left}%`, originX: (50 - left) / (right - left) }}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: seen ? 1 : 0 }}
        transition={{ duration: 0.9, ease: EASE, delay }}
      />
    )
  }
  return (
    <div ref={track} className="relative h-4" aria-hidden="true">
      {span(row.range_90, focus === '50' ? 'bg-emerald-500/10' : focus === '90' ? 'bg-emerald-500/60' : 'bg-emerald-500/25', 0.1)}
      {span(row.range_50, focus === '90' ? 'bg-emerald-500/60' : focus === '50' ? 'bg-emerald-400' : 'bg-emerald-500/70', 0.3)}
      <div className="absolute -inset-y-1 left-1/2 w-0.5 -translate-x-1/2 bg-parchment" />
    </div>
  )
}

function HorizonCard({ row, data, widest }) {
  const [focus, setFocus] = useState(null)   // the range being pointed at: '90', '50' or null
  const facts = [
    ['90', '9 in 10 closes', `${formatPrice(row.range_90.lower)} – ${formatPrice(row.range_90.upper)}`],
    ['50', 'Half of closes', `${formatPrice(row.range_50.lower)} – ${formatPrice(row.range_50.upper)}`],
    [null, 'Chance of over 5%', formatChance(row.chance_of_move_over['5'])],
  ]
  return (
    <StaggerItem className="panel-hover space-y-3 px-4 py-4">
      <p className="eyebrow">{HORIZON_LABELS[row.horizon]}</p>
      <p className="font-display text-4xl font-light leading-none text-parchment">
        <AnimatedNumber value={row.expected_move_pct} from={0} format={(value) => `±${value.toFixed(1)}%`} />
      </p>
      <p className="text-xs text-parchment-muted">typical move, about {formatPrice(row.expected_move, data.current_price)}</p>
      <RangeBar row={row} price={data.current_price} widest={widest} focus={focus} />
      <dl className="text-xs" onMouseLeave={() => setFocus(null)}>
        {facts.map(([key, label, value]) => (
          <div key={label} onMouseEnter={() => setFocus(key)} className="-mx-2 flex justify-between gap-3 px-2 py-1 transition-colors hover:bg-surface-hover">
            <dt className="text-parchment-muted">{label}</dt>
            <dd className="text-right font-mono text-parchment-dim">{value}</dd>
          </div>
        ))}
      </dl>
    </StaggerItem>
  )
}

export default function MoveForecast({ data, error, loading }) {
  if (!data) {
    return (
      loading ? (
        <SkeletonCard lines={1}>
          <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((card) => <Skeleton key={card} className="h-44" />)}</div>
        </SkeletonCard>
      ) : <div className="card text-sm text-parchment-muted">{error || 'The expected move is unavailable right now.'}</div>
    )
  }

  const widest = Math.max(
    ...data.horizons.flatMap((row) => [row.range_90.upper - data.current_price, data.current_price - row.range_90.lower]),
  )
  const test = data.model.test?.horizons?.['1d']

  return (
    <Reveal className="card space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Activity className="h-5 w-5 text-accent-blue" />
            How far {data.asset} could move
          </h2>
          <p className="mt-1 text-sm text-gray-400">
            The size of the move, not whether it goes up or down.
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase tracking-wider text-gray-400">Movement now</p>
          <p className="text-lg font-semibold capitalize text-white">{data.level}</p>
          <p className="text-xs text-gray-400">{data.versus_usual}× its usual day</p>
        </div>
      </div>

      {data.warnings?.length > 0 && (
        <ul className="space-y-2" aria-label="Warnings">
          {data.warnings.map((warning) => (
            <li
              key={warning.kind}
              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                warning.severity === 'high'
                  ? 'border-red-500/40 bg-red-500/10 text-red-200'
                  : 'border-yellow-500/40 bg-yellow-500/10 text-yellow-200'
              }`}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
              {warning.message}
            </li>
          ))}
        </ul>
      )}

      <Stagger key={data.asset} gap={0.08} className="grid gap-4 md:grid-cols-3">
        {data.horizons.map((row) => <HorizonCard key={row.horizon} row={row} data={data} widest={widest} />)}
      </Stagger>

      <div>
        <p className="text-sm font-medium text-white">Expected daily move over the last year</p>
        <p className="text-xs text-gray-400">The dashed line is {data.asset}&apos;s usual day.</p>
        <TrendLine
          data={data.history}
          dataKey="expected_move_pct"
          name="Expected move"
          format={(value) => `${Number(value).toFixed(1)}%`}
          reference={data.usual_daily_move_pct}
          height={170}
        />
      </div>

      <p className="text-xs text-gray-400">
        {data.track_record &&
          `Over ${data.asset}'s last ${data.track_record.forecasts} sessions, ${data.track_record.inside_90_range_pct}% of closes landed inside the 1-day range. `}
        {test &&
          `In a test on ${data.model.test.assets} assets with unseen prices, ${test.inside_90_range_pct}% did.`}
      </p>
    </Reveal>
  )
}
