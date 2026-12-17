/**
 * PriceChart — Candlestick-style OHLC + Volume bars using Recharts
 * Recharts doesn't have a native CandlestickChart, so we use ComposedChart
 * with a custom candlestick renderer via the Bar shape prop.
 */
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, ReferenceLine, Legend
} from 'recharts'

// More sessions than this are drawn as a line: candles would be thinner than a pixel
// and thousands of them make the page slow.
const MAX_CANDLES = 520

// Custom candlestick. The bar spans low to high, so its box gives the price scale.
function CandleShape({ x, y, width, height, payload }) {
  if (!payload) return null
  const { open, close, high, low } = payload
  if ([open, close, high, low].some(value => value == null)) return null

  const color = close >= open ? '#22c55e' : '#ef4444'
  const top   = Math.min(y, y + height)
  const size  = Math.abs(height)
  const toY   = price => (high > low ? top + ((high - price) / (high - low)) * size : top)
  const bodyY = toY(Math.max(open, close))
  const barW  = Math.max(width * 0.7, 1)
  const cx    = x + width / 2

  return (
    <g>
      <line x1={cx} y1={top} x2={cx} y2={top + size} stroke={color} strokeWidth={1} />
      <rect
        x={cx - barW / 2}
        y={bodyY}
        width={barW}
        height={Math.max(toY(Math.min(open, close)) - bodyY, 1)}
        fill={color}
      />
    </g>
  )
}

const formatPrice = value =>
  value == null ? '—' : value.toLocaleString('en-US', { maximumFractionDigits: value < 10 ? 4 : 2 })

// Custom tooltip
function PriceTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const d = payload[0]?.payload
  if (!d) return null
  const isUp = d.close >= d.open
  return (
    <div className="bg-surface-card border border-surface-border rounded-lg px-3 py-2 text-xs">
      <p className="text-gray-400 mb-1">{label}</p>
      <p className="text-white">O: <span className="font-mono">{formatPrice(d.open)}</span></p>
      <p className="text-white">H: <span className="font-mono">{formatPrice(d.high)}</span></p>
      <p className="text-white">L: <span className="font-mono">{formatPrice(d.low)}</span></p>
      <p className={`font-semibold ${isUp ? 'text-green-400' : 'text-red-400'}`}>
        C: <span className="font-mono">{formatPrice(d.close)}</span>
      </p>
      {d.volume != null && (
        <p className="text-gray-400 mt-1">Vol: {d.volume?.toLocaleString()}</p>
      )}
    </div>
  )
}

export default function PriceChart({ data = [], height = 320, showSMA = true, showEMA = false, showBB = false }) {
  if (!data.length) {
    return (
      <div className="flex items-center justify-center text-gray-500 text-sm" style={{ height }}>
        No data available
      </div>
    )
  }

  // Format x-axis timestamps
  const formatted = data.map(d => ({
    ...d,
    span: d.low != null && d.high != null ? [d.low, d.high] : null,
    date: new Date(d.timestamp ?? d.date).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' }),
  }))

  const allPrices = formatted.flatMap(d => [d.high, d.low]).filter(Boolean)
  const priceMin  = Math.min(...allPrices) * 0.995
  const priceMax  = Math.max(...allPrices) * 1.005
  const asCandles = formatted.length <= MAX_CANDLES

  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={formatted} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#2a3347" vertical={false} />
        <XAxis
          dataKey="date"
          tick={{ fill: '#6b7280', fontSize: 10 }}
          tickLine={false}
          axisLine={false}
          interval="preserveStartEnd"
        />
        <YAxis
          yAxisId="price"
          domain={[priceMin, priceMax]}
          tick={{ fill: '#6b7280', fontSize: 10 }}
          tickLine={false}
          axisLine={false}
          tickFormatter={v => v >= 1000 ? `$${(v/1000).toFixed(1)}k` : `$${v.toFixed(v < 10 ? 3 : 0)}`}
          width={60}
        />
        <YAxis
          yAxisId="volume"
          orientation="right"
          tick={{ fill: '#6b7280', fontSize: 9 }}
          tickLine={false}
          axisLine={false}
          tickFormatter={v => v >= 1e9 ? `${(v/1e9).toFixed(1)}B` : v >= 1e6 ? `${(v/1e6).toFixed(0)}M` : `${v}`}
          width={48}
        />
        <Tooltip content={<PriceTooltip />} />
        <Legend
          wrapperStyle={{ fontSize: '11px', color: '#9ca3af' }}
          iconType="line"
        />

        {/* Volume bars (behind candles) */}
        <Bar
          yAxisId="volume"
          dataKey="volume"
          name="Volume"
          fill="#3b82f640"
          stroke="#3b82f620"
          maxBarSize={6}
        />

        {asCandles ? (
          <Bar
            yAxisId="price"
            dataKey="span"
            name="Price"
            shape={<CandleShape />}
            legendType="none"
            maxBarSize={12}
            isAnimationActive={false}
          />
        ) : (
          <Line
            yAxisId="price"
            type="linear"
            dataKey="close"
            name="Price"
            stroke="#e5e7eb"
            strokeWidth={1.25}
            dot={false}
            isAnimationActive={false}
          />
        )}

        {/* Optional overlays */}
        {showSMA && (
          <Line
            yAxisId="price"
            type="monotone"
            dataKey="sma_20"
            name="SMA 20"
            stroke="#60a5fa"
            strokeWidth={1.5}
            dot={false}
            connectNulls
          />
        )}
        {showSMA && (
          <Line
            yAxisId="price"
            type="monotone"
            dataKey="sma_50"
            name="SMA 50"
            stroke="#a78bfa"
            strokeWidth={1.5}
            dot={false}
            connectNulls
          />
        )}
        {showEMA && (
          <Line
            yAxisId="price"
            type="monotone"
            dataKey="ema_20"
            name="EMA 20"
            stroke="#34d399"
            strokeWidth={1.5}
            dot={false}
            connectNulls
          />
        )}
        {showBB && (
          <>
            <Line yAxisId="price" type="monotone" dataKey="bb_upper" name="BB Upper" stroke="#f59e0b80" strokeWidth={1} dot={false} connectNulls strokeDasharray="4 2" />
            <Line yAxisId="price" type="monotone" dataKey="bb_lower" name="BB Lower" stroke="#f59e0b80" strokeWidth={1} dot={false} connectNulls strokeDasharray="4 2" />
          </>
        )}
      </ComposedChart>
    </ResponsiveContainer>
  )
}
