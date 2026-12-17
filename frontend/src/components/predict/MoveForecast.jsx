/** How far the price is likely to move. Never which way. */
import { Activity, AlertTriangle } from 'lucide-react'
import TrendLine from '../charts/TrendLine'

const HORIZON_LABELS = { '1d': 'Next day', '3d': 'Next 3 days', '7d': 'Next 7 days' }

/** `scale` sets the decimals: pass the asset's price when showing a small change in it. */
export function formatPrice(value, scale = value) {
  if (value == null) return '—'
  const digits = Math.abs(scale) < 1 ? 5 : Math.abs(scale) < 10 ? 4 : 2
  return `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: digits })}`
}

const formatChance = (value) => (value < 1 ? 'under 1%' : `${Math.round(value)}%`)

/** Where the 50% and 90% ranges sit around today's price. */
function RangeBar({ row, price, widest }) {
  const place = (value) => `${50 + ((value - price) / widest) * 50}%`
  const span = (range) => ({ left: place(range.lower), right: `calc(100% - ${place(range.upper)})` })
  return (
    <div className="relative h-3" aria-hidden="true">
      <div className="absolute inset-y-0 rounded bg-emerald-500/25" style={span(row.range_90)} />
      <div className="absolute inset-y-0 rounded bg-emerald-500/70" style={span(row.range_50)} />
      <div className="absolute -inset-y-1 left-1/2 w-0.5 -translate-x-1/2 bg-white" />
    </div>
  )
}

export default function MoveForecast({ data, error, loading }) {
  if (!data) {
    return (
      <div className="card text-sm text-gray-400">
        {loading ? 'Working out the expected move…' : error || 'The expected move is unavailable right now.'}
      </div>
    )
  }

  const widest = Math.max(
    ...data.horizons.flatMap((row) => [row.range_90.upper - data.current_price, data.current_price - row.range_90.lower]),
  )
  const test = data.model.test?.horizons?.['1d']

  return (
    <div className="card space-y-5">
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

      <div className="grid gap-4 md:grid-cols-3">
        {data.horizons.map((row) => (
          <div key={row.horizon} className="space-y-3 rounded-xl bg-surface-hover px-4 py-4">
            <p className="text-xs uppercase tracking-wider text-gray-400">{HORIZON_LABELS[row.horizon]}</p>
            <p className="text-2xl font-bold text-white">±{row.expected_move_pct.toFixed(1)}%</p>
            <p className="text-xs text-gray-400">typical move, about {formatPrice(row.expected_move, data.current_price)}</p>
            <RangeBar row={row} price={data.current_price} widest={widest} />
            <dl className="space-y-1 text-xs">
              {[
                ['9 in 10 closes', `${formatPrice(row.range_90.lower)} – ${formatPrice(row.range_90.upper)}`],
                ['Half of closes', `${formatPrice(row.range_50.lower)} – ${formatPrice(row.range_50.upper)}`],
                ['Chance of over 5%', formatChance(row.chance_of_move_over['5'])],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-gray-400">{label}</dt>
                  <dd className="text-right font-mono text-gray-200">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>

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
    </div>
  )
}
