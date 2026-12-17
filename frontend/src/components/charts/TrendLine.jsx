/** One measure over time: a single line with a crosshair and tooltip. */
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

const formatDay = (day, options) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options })

function TrendTooltip({ active, payload, label, name, format }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-surface-border bg-surface-card px-3 py-2 text-xs">
      <p className="mb-1 text-gray-400">{formatDay(label, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
      <p className="text-white">{name}: <span className="font-mono">{format(payload[0].value)}</span></p>
    </div>
  )
}

export default function TrendLine({ data, dataKey, name, format, reference, referenceLabel, height = 200 }) {
  return (
    <div role="img" aria-label={`${name} over the last year. Latest: ${format(data[data.length - 1]?.[dataKey] ?? 0)}`}>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#2a3347" strokeOpacity={0.5} vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: '#9ca3af', fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            minTickGap={60}
            tickFormatter={(day) => formatDay(day, { month: 'short', year: '2-digit' })}
          />
          <YAxis
            tick={{ fill: '#9ca3af', fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            width={44}
            domain={[0, 'auto']}
            tickFormatter={format}
          />
          <Tooltip content={<TrendTooltip name={name} format={format} />} cursor={{ stroke: '#6b7280', strokeWidth: 1 }} />
          {reference != null && (
            <ReferenceLine
              y={reference}
              stroke="#9ca3af"
              strokeDasharray="4 4"
              label={{ value: referenceLabel, position: 'insideTopLeft', fill: '#9ca3af', fontSize: 10 }}
            />
          )}
          <Line
            type="linear"
            dataKey={dataKey}
            name={name}
            stroke="#10b981"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, stroke: '#0b0b0f', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
