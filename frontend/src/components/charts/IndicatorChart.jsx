/** RSI, MACD and the other indicators, each in its own pane, sharing the price chart's crosshair. */
import { useMemo } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useChartMotion } from '../../hooks/useChartMotion'
import { axisProps, CHART, formatCompact } from '../../lib/chart'
import { EASE } from '../../lib/motion'
import { ChartLegend, crosshair, TooltipBox, TooltipRow } from './ChartParts'

const MAX_ANIMATED = 800

const PANES = {
  RSI: {
    title: 'RSI (14)', domain: [0, 100], ticks: [30, 50, 70],
    guides: [[70, CHART.down], [30, CHART.up]],
    lines: [['rsi_14', 'RSI', CHART.blue]],
  },
  MACD: {
    title: 'MACD (12,26,9)', guides: [[0, CHART.quiet]],
    bar: ['macd_histogram', 'Histogram'],
    lines: [['macd', 'MACD', CHART.blue], ['macd_signal', 'Signal', CHART.amber]],
  },
  Stochastic: {
    title: 'Stochastic (14,3,3)', domain: [0, 100], ticks: [20, 50, 80],
    guides: [[80, CHART.down], [20, CHART.up]],
    lines: [['stoch_k', '%K', CHART.blue], ['stoch_d', '%D', CHART.amber]],
  },
  ADX: {
    title: 'ADX (14)', domain: [0, 100], ticks: [25, 50, 75], guides: [[25, CHART.quiet]],
    lines: [['adx_14', 'ADX', CHART.blue], ['plus_di', '+DI', CHART.up], ['minus_di', '-DI', CHART.down]],
  },
  ATR: { title: 'ATR (14)', guides: [], lines: [['atr_14', 'ATR', CHART.blue]] },
  Williams: {
    title: 'Williams %R (14)', domain: [-100, 0], ticks: [-80, -50, -20],
    guides: [[-20, CHART.down], [-80, CHART.up]],
    lines: [['williams_r', '%R', CHART.blue]],
  },
  CCI: {
    title: 'CCI (20)', guides: [[100, CHART.down], [-100, CHART.up], [0, CHART.quiet]],
    lines: [['cci_20', 'CCI', CHART.blue]],
  },
}

function PaneTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  return (
    <TooltipBox>
      {payload.map((entry) => entry.value != null && (
        <TooltipRow key={entry.dataKey} label={entry.name} color={entry.stroke ?? entry.fill} value={Number(entry.value).toFixed(2)} />
      ))}
    </TooltipBox>
  )
}

function Pane({ pane, rows, syncId, height }) {
  const chartMotion = useChartMotion(600)
  const series = rows.length <= MAX_ANIMATED ? chartMotion : { isAnimationActive: false }
  return (
    <div className="pt-4">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-parchment">{pane.title}</p>
        {pane.lines.length > 1 && <ChartLegend items={pane.lines.map(([, label, color]) => ({ label, color }))} />}
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={rows} syncId={syncId} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="index" hide />
          <YAxis domain={pane.domain ?? ['auto', 'auto']} ticks={pane.ticks} {...axisProps} width={60} tickFormatter={formatCompact} />
          <Tooltip content={<PaneTooltip />} cursor={crosshair} isAnimationActive={false} />
          {pane.guides.map(([level, color]) => <ReferenceLine key={level} y={level} stroke={color} strokeDasharray="3 3" strokeOpacity={0.6} />)}
          {pane.bar && (
            <Bar dataKey={pane.bar[0]} name={pane.bar[1]} fill={CHART.quiet} maxBarSize={6} isAnimationActive={false}>
              {rows.map((row) => <Cell key={row.index} fill={row[pane.bar[0]] >= 0 ? CHART.up : CHART.down} fillOpacity={0.6} />)}
            </Bar>
          )}
          {pane.lines.map(([key, label, color]) => (
            <Line key={key} type="monotone" dataKey={key} name={label} stroke={color} strokeWidth={1.75} dot={false} connectNulls {...series} />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

export default function IndicatorChart({ data = [], indicators = ['RSI', 'MACD'], syncId, height = 110 }) {
  const rows = useMemo(() => data.map((day, index) => ({ ...day, index })), [data])
  if (!rows.length) return null
  return (
    <AnimatePresence initial={false}>
      {Object.keys(PANES).filter((key) => indicators.includes(key)).map((key) => (
        <motion.div
          key={key}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
          exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
          transition={{ duration: 0.35, ease: EASE }}
          style={{ overflow: 'hidden' }}
        >
          <Pane pane={PANES[key]} rows={rows} syncId={syncId} height={height} />
        </motion.div>
      ))}
    </AnimatePresence>
  )
}
