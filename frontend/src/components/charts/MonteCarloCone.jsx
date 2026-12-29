/**
 * Simulated price paths: the past as a solid line, then bands holding 50% and 90% of the
 * simulations around a dashed middle.
 */
import { useMemo } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useChartMotion } from '../../hooks/useChartMotion'
import { axisProps, CHART, formatAxisPrice, formatChartPrice } from '../../lib/chart'
import { ChartLegend, crosshair, TooltipBox, TooltipRow } from './ChartParts'

const NAMES = { close: 'Actual', median: 'Middle of simulations', p25_p75: 'Half of simulations', p5_p95: '9 in 10 simulations' }

function ConeTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const day = payload[0].payload
  const keys = day.isJoin ? ['close'] : ['close', 'median', 'p25_p75', 'p5_p95']
  return (
    <TooltipBox title={label}>
      {keys.filter((key) => day[key] != null).map((key) => (
        <TooltipRow key={key} label={NAMES[key]} value={[].concat(day[key]).map((value) => `$${formatChartPrice(value)}`).join(' – ')} />
      ))}
    </TooltipBox>
  )
}

export default function MonteCarloCone({ historicalData = [], projectionData = [], height = 260 }) {
  const motion = useChartMotion(900)
  const { rows, today } = useMemo(() => {
    const past = historicalData.slice(-60).map((day) => ({
      date: new Date(day.timestamp ?? day.date).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' }),
      close: day.close,
    }))
    const future = projectionData.map((day, index) => ({
      date: `+${index + 1}d`, p5_p95: [day.p5, day.p95], p25_p75: [day.p25, day.p75], median: day.median,
    }))
    // The projection starts from the last real price, so the cone joins the line.
    const last = past[past.length - 1]
    if (last && future.length) {
      Object.assign(last, { isJoin: true, median: last.close, p5_p95: [last.close, last.close], p25_p75: [last.close, last.close] })
    }
    return { rows: [...past, ...future], today: last?.date }
  }, [historicalData, projectionData])

  return (
    <div>
      <ChartLegend
        className="mb-3"
        items={[
          { label: NAMES.close, color: CHART.ink },
          { label: NAMES.median, color: CHART.brand, dashed: true },
          { label: NAMES.p25_p75, color: 'rgba(110,160,255,0.5)', block: true },
          { label: NAMES.p5_p95, color: 'rgba(110,160,255,0.22)', block: true },
        ]}
      />
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={rows} margin={{ top: 16, right: 16, bottom: 4, left: 0 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="date" {...axisProps} minTickGap={36} />
          <YAxis {...axisProps} tickFormatter={formatAxisPrice} width={60} domain={['auto', 'auto']} />
          <Tooltip content={<ConeTooltip />} cursor={crosshair} isAnimationActive={false} />
          <Area type="monotone" dataKey="p5_p95" fill={CHART.brand} fillOpacity={0.18} stroke="none" {...motion} />
          <Area type="monotone" dataKey="p25_p75" fill={CHART.brand} fillOpacity={0.3} stroke="none" {...motion} />
          <Line type="monotone" dataKey="close" stroke={CHART.ink} strokeWidth={2} dot={false} {...motion} />
          <Line type="monotone" dataKey="median" stroke={CHART.brand} strokeWidth={2} strokeDasharray="5 4" dot={false} {...motion} />
          {today && <ReferenceLine x={today} stroke={CHART.quiet} strokeDasharray="2 3" label={{ value: 'Latest', position: 'top', fill: CHART.axis, fontSize: 10 }} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
