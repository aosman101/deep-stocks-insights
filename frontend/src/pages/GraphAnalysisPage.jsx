import { useState, useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { marketApi } from '../services/api'
import { errorText } from '../lib/errorText'
import AssetSelector from '../components/ui/AssetSelector'
import SignalBadge from '../components/ui/SignalBadge'
import LoadingSpinner from '../components/ui/LoadingSpinner'
import PageHeader from '../components/ui/PageHeader'
import SegmentedControl from '../components/ui/SegmentedControl'
import { SkeletonChart } from '../components/ui/Skeleton'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import Expandable from '../components/motion/Expandable'
import { Reveal, Stagger, StaggerItem } from '../components/motion/Reveal'
import { useChartZoom } from '../hooks/useChartZoom'
import { formatChartPrice, formatCompact } from '../lib/chart'
import PriceChart from '../components/charts/PriceChart'
import IndicatorChart from '../components/charts/IndicatorChart'
import CorrelationHeatmap from '../components/charts/CorrelationHeatmap'
import { Check, ChevronDown, ChevronLeft, ChevronRight, LineChart, Maximize2, RefreshCw, Settings2, ZoomIn, ZoomOut } from 'lucide-react'

const PERIOD_OPTIONS = ['1mo','3mo','6mo','1y','2y','5y','25y']

const INDICATOR_OPTIONS = [
  { id: 'RSI',       label: 'RSI (14)' },
  { id: 'MACD',      label: 'MACD (12,26,9)' },
  { id: 'Stochastic',label: 'Stochastic (14,3,3)' },
  { id: 'ADX',       label: 'ADX (14)' },
  { id: 'ATR',       label: 'ATR (14)' },
  { id: 'Williams',  label: "Williams %R" },
  { id: 'CCI',       label: 'CCI (20)' },
]

const OVERLAY_OPTIONS = [
  { id: 'sma',  label: 'SMA 20/50' },
  { id: 'ema',  label: 'EMA 20' },
  { id: 'bb',   label: 'Bollinger Bands' },
]

function ToggleChip({ label, active, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex items-center border px-3 py-1.5 text-xs font-medium transition-all duration-200 active:scale-95 ${
        active
          ? 'border-ember-500/50 bg-ember-500/15 text-ember-300'
          : 'border-surface-border text-parchment-muted hover:border-surface-ring hover:text-parchment'
      }`}
    >
      <Check className={`h-3 w-3 transition-all duration-200 ${active ? 'mr-1.5 w-3 opacity-100' : 'w-0 opacity-0'}`} aria-hidden="true" />
      {label}
    </button>
  )
}

/** Price levels on a vertical ladder, with today's price marked where it falls. */
function PriceLadder({ levels, price }) {
  const known = levels.filter((level) => level.value != null).sort((a, b) => b.value - a.value)
  if (!known.length) return null
  const below = price != null ? known.findIndex((level) => level.value < price) : -1
  const at = price == null ? -1 : below === -1 ? known.length : below
  const rows = known.map((level) => ({ ...level, distance: price ? ((level.value - price) / price) * 100 : null }))
  if (at >= 0) rows.splice(at, 0, { label: 'Price', value: price, now: true })
  return (
    <Stagger as="ul" gap={0.035} className="mt-3 text-sm">
      {rows.map((row) => (
        <StaggerItem
          as="li" key={row.label}
          className={`grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 border-l-2 px-3 py-2 transition-colors ${
            row.now ? 'border-parchment bg-surface-hover' : row.value > price ? 'border-bear/50 hover:bg-surface-hover/50' : 'border-bull/50 hover:bg-surface-hover/50'
          }`}
        >
          <span className={row.now ? 'font-semibold text-parchment' : 'text-parchment-muted'}>{row.label}</span>
          <span className="font-mono text-parchment">{formatChartPrice(row.value)}</span>
          <span className="font-mono text-xs text-parchment-muted">{row.now ? 'now' : row.distance != null ? `${row.distance >= 0 ? '+' : ''}${row.distance.toFixed(1)}%` : ''}</span>
        </StaggerItem>
      ))}
    </Stagger>
  )
}

export default function GraphAnalysisPage() {
  const [params]  = useSearchParams()
  const [asset,   setAsset]   = useState(params.get('asset') ?? 'BTC')
  const [period,  setPeriod]  = useState(params.get('period') ?? '1y')
  const [indicators, setIndicators] = useState(['RSI', 'MACD'])
  const [overlays,   setOverlays]   = useState(['sma'])
  const [data,    setData]    = useState([])
  const [indData, setIndData] = useState(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [indicatorsLoading, setIndicatorsLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [indicatorsError, setIndicatorsError] = useState('')
  const [showSettings, setShowSettings] = useState(false)
  const requestIdRef = useRef(0)

  const fetchData = async () => {
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId

    setHistoryError('')
    setIndicatorsError('')
    setHistoryLoading(true)
    setIndicatorsLoading(true)

    marketApi.getHistorical(asset, period)
      .then((response) => {
        if (requestIdRef.current !== requestId) return
        setData(response.data?.data ?? response.data ?? [])
      })
      .catch((error) => {
        if (requestIdRef.current !== requestId) return
        setData([])
        setHistoryError(errorText(error, 'Failed to load price history'))
      })
      .finally(() => {
        if (requestIdRef.current === requestId) {
          setHistoryLoading(false)
        }
      })

    marketApi.getIndicators(asset, period)
      .then((response) => {
        if (requestIdRef.current !== requestId) return
        setIndData(response.data ?? null)
      })
      .catch((error) => {
        if (requestIdRef.current !== requestId) return
        setIndData(null)
        setIndicatorsError(errorText(error, 'Failed to load technical indicators'))
      })
      .finally(() => {
        if (requestIdRef.current === requestId) {
          setIndicatorsLoading(false)
        }
      })
  }

  useEffect(() => { fetchData() }, [asset, period])

  const toggleIndicator = (id) => {
    setIndicators(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    )
  }
  const toggleOverlay = (id) => {
    setOverlays(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    )
  }

  // Merge indicator values into OHLCV data for sub-charts
  const chartData = useMemo(() => data.map((candle, i) => ({
    ...candle,
    ...(indData?.series?.[i] ?? {}),
  })), [data, indData])
  const zoom = useChartZoom(chartData, `${asset}-${period}`)

  const summary = indData?.summary ?? indData ?? {}
  const pivots  = indData?.pivot_points ?? summary.pivot_points ?? null
  const fib     = indData?.fibonacci ?? summary.fibonacci ?? null
  const corr    = indData?.correlation_matrix ?? null
  const lastClose = chartData[chartData.length - 1]?.close
  const firstPoint = zoom.visible[0]
  const lastPoint = zoom.visible[zoom.visible.length - 1]
  const dateRangeLabel = firstPoint && lastPoint
    ? [firstPoint, lastPoint].map((day) => new Date(day.timestamp ?? day.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })).join(' to ')
    : null
  const windowChange = firstPoint?.close ? ((lastPoint.close - firstPoint.close) / firstPoint.close) * 100 : null
  const ZOOM_BUTTONS = [
    ['Earlier', ChevronLeft, zoom.back, zoom.atStart],
    ['Later', ChevronRight, zoom.forward, zoom.atEnd],
    ['Zoom in', ZoomIn, zoom.zoomIn, !zoom.canZoomIn],
    ['Zoom out', ZoomOut, zoom.zoomOut, !zoom.zoomed],
    ['Show everything', Maximize2, zoom.reset, !zoom.zoomed],
  ]

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <PageHeader
        eyebrow="Chart desk" icon={LineChart} title="Graph" accent="analysis"
        description="Up to 25 years of prices with indicators. Drag across the chart to zoom in."
      >
          <AssetSelector value={asset} onChange={setAsset} />
          <SegmentedControl label="Period" size="sm" options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
          <button type="button" onClick={fetchData} aria-label="Refresh" className="icon-btn border-surface-border">
            <RefreshCw className={`h-4 w-4 ${historyLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button" aria-expanded={showSettings} aria-controls="overlay-settings"
            onClick={() => setShowSettings(s => !s)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm transition-colors ${
              showSettings ? 'bg-accent-blue/20 border-accent-blue/40 text-accent-blue' : 'bg-surface-hover border-surface-border text-gray-400 hover:text-white'
            }`}
          >
            <Settings2 className="w-4 h-4" />
            <span>Overlays</span>
            <ChevronDown className={`w-3 h-3 transition-transform ${showSettings ? 'rotate-180' : ''}`} />
          </button>
      </PageHeader>

      {/* Overlay settings */}
      <Expandable open={showSettings} id="overlay-settings">
        <div className="card space-y-3">
          <div>
            <p className="text-xs text-gray-400 font-medium mb-2">Lines drawn over the price</p>
            <div className="flex flex-wrap gap-2">
              {OVERLAY_OPTIONS.map(o => (
                <ToggleChip key={o.id} label={o.label} active={overlays.includes(o.id)} onClick={() => toggleOverlay(o.id)} />
              ))}
            </div>
          </div>
        </div>
      </Expandable>

      {historyLoading && <div className="card"><SkeletonChart height={400} /></div>}

      {historyError && (
        <div className="card text-center py-10 text-red-400 text-sm">{historyError}</div>
      )}

      {!historyLoading && chartData.length > 0 && (
        <>
          {/* Overall signal */}
          {summary.overall_signal && (
            <div className="flex items-center gap-4 flex-wrap px-4 py-3 bg-surface-card border border-surface-border">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400">Overall signal:</span>
                <SignalBadge signal={summary.overall_signal} />
              </div>
              <div className="flex items-center gap-4 text-xs text-gray-400">
                <span className="text-green-400">▲ {summary.bullish_count ?? 0} bullish</span>
                <span className="text-red-400">▼ {summary.bearish_count ?? 0} bearish</span>
                {summary.current_price != null && (
                  <span className="text-white font-mono">
                    ${summary.current_price.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Main price chart */}
          <Reveal className="card">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-light text-parchment">{asset}</h2>
                <p className="text-xs text-parchment-muted" aria-live="polite">
                  {dateRangeLabel} · {zoom.visible.length.toLocaleString('en-US')} sessions
                  {windowChange != null && (
                    <span className={`ml-2 font-mono ${windowChange >= 0 ? 'text-bull' : 'text-bear'}`}>
                      {windowChange >= 0 ? '▲' : '▼'} <AnimatedNumber value={windowChange} duration={0.5} format={(value) => `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`} />
                    </span>
                  )}
                </p>
              </div>
              <div className="flex gap-1" role="group" aria-label="Zoom">
                {ZOOM_BUTTONS.map(([label, Icon, action, off]) => (
                  <button key={label} type="button" title={label} aria-label={label} disabled={off} onClick={action} className="icon-btn border-surface-border disabled:opacity-30">
                    <Icon className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </div>
            <PriceChart
              data={zoom.visible}
              height={360}
              syncId="analysis"
              onSelect={zoom.select}
              showSMA={overlays.includes('sma')}
              showEMA={overlays.includes('ema')}
              showBB={overlays.includes('bb')}
            />
          </Reveal>

          {/* Sub-chart indicators */}
          {indicatorsLoading && (
            <div className="card flex items-center justify-center py-8">
              <LoadingSpinner />
            </div>
          )}

          {indicatorsError && (
            <div className="card text-center py-6 text-yellow-400 text-sm">{indicatorsError}</div>
          )}

          {indData && (
            <Reveal className="card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-white">Technical Indicators</h2>
                <div className="flex flex-wrap gap-1.5">
                  {INDICATOR_OPTIONS.map((option) => (
                    <ToggleChip key={option.id} label={option.id} active={indicators.includes(option.id)} onClick={() => toggleIndicator(option.id)} />
                  ))}
                </div>
              </div>
              <IndicatorChart data={zoom.visible} indicators={indicators} syncId="analysis" />
            </Reveal>
          )}

          {/* Key indicator values */}
          {indData && summary && Object.keys(summary).length > 0 && (
            <div className="card">
              <h2 className="text-sm font-semibold text-white mb-3">Current Indicator Values</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {[
                  { key: 'rsi_14',        label: 'RSI (14)' },
                  { key: 'macd',          label: 'MACD' },
                  { key: 'macd_signal',   label: 'MACD Signal' },
                  { key: 'adx_14',        label: 'ADX (14)' },
                  { key: 'atr_14',        label: 'ATR (14)' },
                  { key: 'bb_percent',    label: 'BB %B' },
                  { key: 'stoch_k',       label: 'Stoch %K' },
                  { key: 'williams_r',    label: "Williams %R" },
                  { key: 'cci_20',        label: 'CCI (20)' },
                  { key: 'obv',           label: 'OBV' },
                ].map(({ key, label }) => summary[key] != null && (
                  <div key={key} className="panel-hover px-3 py-2">
                    <p className="text-xs text-gray-500">{label}</p>
                    <p className="text-sm font-bold text-white font-mono mt-0.5">
                      {typeof summary[key] === 'number'
                        ? summary[key] >= 10000
                          ? summary[key].toExponential(2)
                          : Math.abs(summary[key]) >= 1e6 ? formatCompact(summary[key]) : summary[key].toFixed(2)
                        : summary[key]}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {indData && (pivots || fib) && (
            <div className="grid gap-4 md:grid-cols-2">
              {pivots && (
                <Reveal className="card">
                  <h2 className="text-sm font-semibold text-white">Pivot Points</h2>
                  <p className="text-xs text-gray-500">Classic levels where price has a habit of pausing</p>
                  <PriceLadder price={summary.current_price ?? lastClose} levels={['r3', 'r2', 'r1', 'pp', 's1', 's2', 's3'].map((key) => ({ label: key.toUpperCase(), value: pivots[key] }))} />
                </Reveal>
              )}
              {fib && (
                <Reveal className="card" delay={0.08}>
                  <h2 className="text-sm font-semibold text-white">Fibonacci Retracement</h2>
                  <p className="text-xs text-gray-500">Levels based on the recent swing high and low</p>
                  <PriceLadder price={summary.current_price ?? lastClose} levels={Object.entries(fib).filter(([, value]) => typeof value === 'number').map(([key, value]) => ({ label: key.replace('fib_', ''), value }))} />
                </Reveal>
              )}
            </div>
          )}

          {/* Correlation heatmap */}
          {indData && corr && (
            <div className="card">
              <h2 className="text-sm font-semibold text-white mb-3">Correlation Matrix</h2>
              <CorrelationHeatmap matrix={corr} />
            </div>
          )}
        </>
      )}
    </div>
  )
}
