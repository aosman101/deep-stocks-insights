/** One measure over time: a single line with a crosshair and tooltip. */
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useChartMotion } from '../../hooks/useChartMotion'
import { axisProps, CHART } from '../../lib/chart'
import { crosshair, TooltipBox, TooltipRow } from './ChartParts'

const formatDay = (day, options) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options })

function TrendTooltip({ active, payload, label, name, format }) {
  if (!active || !payload?.length) return null
  return (
    <TooltipBox title={formatDay(label, { day: 'numeric', month: 'short', year: 'numeric' })}>
      <TooltipRow label={name} value={format(payload[0].value)} />
    </TooltipBox>
  )
}

export default function TrendLine({ data, dataKey, name, format, reference, height = 200 }) {
  const motion = useChartMotion(900)
  return (
    <div role="img" aria-label={`${name} over the last year. Latest: ${format(data[data.length - 1]?.[dataKey] ?? 0)}`}>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 28, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis
            dataKey="date"
            {...axisProps}
            minTickGap={60}
            tickFormatter={(day) => formatDay(day, { month: 'short', year: '2-digit' })}
          />
          <YAxis
            {...axisProps}
            width={44}
            domain={[0, 'auto']}
            tickFormatter={format}
          />
          <Tooltip content={<TrendTooltip name={name} format={format} />} cursor={crosshair} isAnimationActive={false} />
          {reference != null && (
            <ReferenceLine
              y={reference}
              stroke={CHART.axis}
              strokeDasharray="4 4"
            />
          )}
          <Line
            type="linear"
            dataKey={dataKey}
            name={name}
            stroke={CHART.brand}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, stroke: CHART.surface, strokeWidth: 2 }}
            {...motion}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
