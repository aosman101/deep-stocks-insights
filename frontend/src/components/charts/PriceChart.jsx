/**
 * Price candles with optional overlays, and volume in its own pane below.
 * Drag across the chart to zoom: `onSelect(from, to)` gets positions within `data`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { useChartMotion } from '../../hooks/useChartMotion'
import { axisProps, CHART, dayFormatter, formatAxisPrice, formatChartPrice, formatCompact } from '../../lib/chart'
import { ChartLegend, crosshair, TooltipBox, TooltipRow } from './ChartParts'

// More sessions than this are drawn as a line: candles would be thinner than a pixel
// and thousands of them make the page slow.
const MAX_CANDLES = 520
const MAX_ANIMATED = 800

const OVERLAYS = {
  sma: [
    { key: 'sma_20', label: 'SMA 20', color: CHART.blue },
    { key: 'sma_50', label: 'SMA 50', color: CHART.amber },
  ],
  ema: [{ key: 'ema_20', label: 'EMA 20', color: CHART.pink }],
  bb: [
    { key: 'bb_upper', label: 'Bollinger upper', color: CHART.axis, dashed: true },
    { key: 'bb_lower', label: 'Bollinger lower', color: CHART.axis, dashed: true },
  ],
}

// The bar spans low to high, so its box gives the price scale. Rising days are hollow and
// falling days solid, so the direction does not depend on colour alone.
function CandleShape({ x, y, width, height, payload }) {
  if (!payload) return null
  const { open, close, high, low } = payload
  if ([open, close, high, low].some((value) => value == null)) return null

  const rising = close >= open
  const color = rising ? CHART.up : CHART.down
  const top = Math.min(y, y + height)
  const size = Math.abs(height)
  const toY = (price) => (high > low ? top + ((high - price) / (high - low)) * size : top)
  const bodyTop = toY(Math.max(open, close))
  const bodyBottom = toY(Math.min(open, close))
  const bodyWidth = Math.max(width * 0.7, 1)
  const center = x + width / 2

  return (
    <g>
      <line x1={center} y1={top} x2={center} y2={bodyTop} stroke={color} />
      <line x1={center} y1={bodyBottom} x2={center} y2={top + size} stroke={color} />
      <rect
        x={center - bodyWidth / 2} y={bodyTop} width={bodyWidth} height={Math.max(bodyBottom - bodyTop, 1)}
        fill={rising && bodyWidth > 3 ? CHART.surface : color} stroke={color}
      />
    </g>
  )
}

function PriceTooltip({ active, payload, overlays }) {
  const day = active && payload?.[0]?.payload
  if (!day) return null
  const change = day.open ? ((day.close - day.open) / day.open) * 100 : null
  return (
    <TooltipBox title={new Date(day.when).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}>
      {['open', 'high', 'low', 'close'].map((key) => (
        <TooltipRow key={key} label={key[0].toUpperCase() + key.slice(1)} value={formatChartPrice(day[key])} />
      ))}
      {change != null && <TooltipRow label="Open to close" value={`${change >= 0 ? '▲ +' : '▼ '}${change.toFixed(2)}%`} />}
      {overlays.map(({ key, label, color }) => day[key] != null && (
        <TooltipRow key={key} label={label} color={color} value={formatChartPrice(day[key])} />
      ))}
    </TooltipBox>
  )
}

function VolumeTooltip({ active, payload }) {
  if (!active || payload?.[0]?.value == null) return null
  return <TooltipBox><TooltipRow label="Volume" value={formatCompact(payload[0].value)} /></TooltipBox>
}

export default function PriceChart({ data = [], height = 320, showSMA = true, showEMA = false, showBB = false, onSelect, syncId }) {
  const motion = useChartMotion(500)
  const [drag, setDrag] = useState(null)   // { from, to } while the mouse is held down
  const dragRef = useRef(null)
  const select = useRef(onSelect)
  select.current = onSelect

  const rows = useMemo(() => data.map((day, index) => ({
    ...day,
    index,
    when: day.timestamp ?? day.date,
    span: day.low != null && day.high != null ? [day.low, day.high] : null,
  })), [data])

  const updateDrag = useCallback((next) => { dragRef.current = next; setDrag(next) }, [])

  // Letting go anywhere ends the drag, even outside the chart.
  useEffect(() => {
    const finish = () => {
      const range = dragRef.current
      if (!range) return
      updateDrag(null)
      if (Math.abs(range.to - range.from) >= 2) select.current?.(Math.min(range.from, range.to), Math.max(range.from, range.to))
    }
    window.addEventListener('mouseup', finish)
    return () => window.removeEventListener('mouseup', finish)
  }, [updateDrag])

  if (!rows.length) {
    return <div className="flex items-center justify-center text-sm text-parchment-muted" style={{ height }}>No data available</div>
  }

  const overlays = [...(showSMA ? OVERLAYS.sma : []), ...(showEMA ? OVERLAYS.ema : []), ...(showBB ? OVERLAYS.bb : [])]
  let low = Infinity
  let high = -Infinity
  rows.forEach((day) => {
    if (day.low) low = Math.min(low, day.low)
    if (day.high) high = Math.max(high, day.high)
  })
  const domain = Number.isFinite(low) ? [low * 0.995, high * 1.005] : ['auto', 'auto']
  const asCandles = rows.length <= MAX_CANDLES
  const series = rows.length <= MAX_ANIMATED ? motion : { isAnimationActive: false }
  const hasVolume = rows.some((day) => day.volume > 0)
  const formatDay = dayFormatter(rows[0].when, rows[rows.length - 1].when)
  const xAxis = { dataKey: 'index', ...axisProps, minTickGap: 48, tickFormatter: (index) => formatDay(rows[index]?.when) }

  const dragHandlers = onSelect ? {
    onMouseDown: (state) => { if (state?.activeTooltipIndex != null) updateDrag({ from: state.activeTooltipIndex, to: state.activeTooltipIndex }) },
    onMouseMove: (state) => {
      if (dragRef.current && state?.activeTooltipIndex != null) updateDrag({ ...dragRef.current, to: state.activeTooltipIndex })
    },
  } : {}

  return (
    <div className={onSelect ? 'cursor-crosshair select-none' : ''}>
      <ChartLegend
        className="mb-3"
        items={[
          ...(asCandles
            ? [{ label: 'Rising day (hollow)', color: CHART.up, block: true }, { label: 'Falling day (solid)', color: CHART.down, block: true }]
            : [{ label: 'Close', color: CHART.ink }]),
          ...overlays,
        ]}
      />
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={rows} syncId={syncId} margin={{ top: 8, right: 28, bottom: 4, left: 0 }} {...dragHandlers}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis {...xAxis} />
          <YAxis domain={domain} {...axisProps} tickFormatter={formatAxisPrice} width={60} />
          <Tooltip content={<PriceTooltip overlays={overlays} />} cursor={crosshair} isAnimationActive={false} />
          {asCandles
            ? <Bar dataKey="span" name="Price" shape={<CandleShape />} maxBarSize={12} isAnimationActive={false} />
            : <Line type="linear" dataKey="close" name="Close" stroke={CHART.ink} strokeWidth={1.25} dot={false} isAnimationActive={false} />}
          {overlays.map(({ key, label, color, dashed }) => (
            <Line
              key={key} type="monotone" dataKey={key} name={label} stroke={color} dot={false} connectNulls
              strokeWidth={dashed ? 1 : 1.75} strokeDasharray={dashed ? '4 3' : undefined} {...series}
            />
          ))}
          {drag && drag.from !== drag.to && (
            <ReferenceArea x1={Math.min(drag.from, drag.to)} x2={Math.max(drag.from, drag.to)} fill={CHART.brand} fillOpacity={0.14} stroke={CHART.brand} strokeOpacity={0.6} />
          )}
        </ComposedChart>
      </ResponsiveContainer>
      {hasVolume && (
        <>
          <p className="ml-[60px] mt-2 text-xs text-parchment-muted">Volume</p>
          <ResponsiveContainer width="100%" height={64}>
            <BarChart data={rows} syncId={syncId} margin={{ top: 4, right: 28, bottom: 0, left: 0 }}>
              <XAxis {...xAxis} hide />
              <YAxis {...axisProps} width={60} tickCount={2} tickFormatter={formatCompact} />
              <Tooltip content={<VolumeTooltip />} cursor={{ fill: CHART.ink, fillOpacity: 0.06 }} isAnimationActive={false} />
              <Bar dataKey="volume" fill={CHART.quiet} fillOpacity={0.55} maxBarSize={8} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </>
      )}
    </div>
  )
}
