import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { crosshair, TooltipBox, TooltipRow } from '../charts/ChartParts'
import { useChartMotion } from '../../hooks/useChartMotion'
import { formatMoney } from '../../lib/agentFormat'
import { axisProps, CHART, formatAxisPrice } from '../../lib/chart'

function EquityTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const point = payload[0].payload
  return <TooltipBox title={point.timestampLabel}><TooltipRow label="Total value" value={formatMoney(Number(point.total_value))} /></TooltipBox>
}

/** The session's total value after each cycle, against the money it started with. */
export default function EquityCurve({ points, start }) {
  const chartMotion = useChartMotion(1000)
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={points} margin={{ top: 8, right: 44, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="equity-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={CHART.up} stopOpacity={0.28} />
            <stop offset="100%" stopColor={CHART.up} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="timestampLabel" {...axisProps} minTickGap={40} />
        <YAxis {...axisProps} width={60} domain={['auto', 'auto']} tickFormatter={formatAxisPrice} />
        <Tooltip content={<EquityTooltip />} cursor={crosshair} isAnimationActive={false} />
        {start != null && (
          <ReferenceLine y={start} stroke={CHART.quiet} strokeDasharray="4 4" ifOverflow="extendDomain" label={{ value: 'Start', position: 'insideTopLeft', fill: CHART.axis, fontSize: 10 }} />
        )}
        <Area type="monotone" dataKey="total_value" stroke={CHART.up} strokeWidth={2} fill="url(#equity-fill)" baseValue="dataMin" {...chartMotion} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
