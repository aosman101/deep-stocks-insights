import { useState, useLayoutEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { scannerApi } from '../services/api'
import { errorText } from '../lib/errorText'
import SignalBadge from '../components/ui/SignalBadge'
import LoadingSpinner from '../components/ui/LoadingSpinner'
import DivergingBar from '../components/ui/DivergingBar'
import PageHeader from '../components/ui/PageHeader'
import SegmentedControl from '../components/ui/SegmentedControl'
import { Skeleton } from '../components/ui/Skeleton'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import Expandable from '../components/motion/Expandable'
import { Reveal, Stagger, StaggerItem } from '../components/motion/Reveal'
import { AnimatePresence, motion } from 'motion/react'
import { EASE, SPRING } from '../lib/motion'
import { insightText, withoutModel } from '../lib/scan'
import {
  Sparkles, RefreshCw, TrendingUp, TrendingDown, Minus,
  ChevronDown, BarChart2, Activity, Gauge, Target,
  ArrowUpRight, ArrowDownRight, Zap, Grid3X3, Info, Search,
} from 'lucide-react'

const ASSET_TYPES = [{ value: 'all', label: 'All' }, { value: 'crypto', label: 'Crypto' }, { value: 'stocks', label: 'Stocks' }]
const SORTS = [{ value: 'score', label: 'Score' }, { value: 'change', label: 'Change' }, { value: 'name', label: 'Name' }]
const MAX_LISTED = 60

// ─── Score bar ─────────────────────────────────────────────────
/** The model's forecast change, or a plain note when there is no trained model behind it. */
function ForecastChange({ row, className = '' }) {
  const change = row.predicted_change_pct
  if (withoutModel(row) || change == null) return <p className={`${className} text-parchment-muted`}>no forecast</p>
  return <p className={`${className} ${change >= 0 ? 'text-green-400' : 'text-red-400'}`}>{change >= 0 ? '+' : ''}{change.toFixed(2)}%</p>
}

function ScoreBar({ score }) {
  const tone = score > 0.25 ? 'text-bull' : score < -0.25 ? 'text-bear' : 'text-parchment-dim'
  return (
    <div className="flex items-center gap-2">
      <DivergingBar score={score} className="h-1.5 flex-1" />
      <span className={`w-14 text-right font-mono text-xs ${tone}`}>{score >= 0 ? '+' : ''}{score.toFixed(3)}</span>
    </div>
  )
}

// ─── Market sentiment gauge ────────────────────────────────────
function SentimentGauge({ buyCount, sellCount, holdCount, bias }) {
  const total = buyCount + sellCount + holdCount
  const buyPct = total ? (buyCount / total * 100) : 0
  const holdPct = total ? (holdCount / total * 100) : 0
  const sellPct = total ? (sellCount / total * 100) : 0

  return (
    <div className="card">
      <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
        <Gauge className="w-4 h-4 text-accent-blue" />
        Market sentiment
      </h2>
      <div className="mb-3 flex h-6 gap-0.5" aria-hidden="true">
        {[['bg-green-500', buyPct], ['bg-yellow-500', holdPct], ['bg-red-500', sellPct]].filter(([, share]) => share > 0).map(([tone, share], index) => (
          <motion.div
            key={tone} className={`h-full ${tone}`}
            initial={{ width: 0 }} animate={{ width: `${share}%` }}
            transition={{ duration: 0.8, ease: EASE, delay: index * 0.12 }}
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-green-400 font-medium">{buyCount} Buy ({buyPct.toFixed(0)}%)</span>
        <span className="text-yellow-400 font-medium">{holdCount} Hold ({holdPct.toFixed(0)}%)</span>
        <span className="text-red-400 font-medium">{sellCount} Sell ({sellPct.toFixed(0)}%)</span>
      </div>
      <div className={`mt-3 text-center py-2 rounded-lg border text-sm font-bold ${
        bias === 'BULLISH' ? 'bg-green-500/10 border-green-500/30 text-green-400' :
        bias === 'BEARISH' ? 'bg-red-500/10 border-red-500/30 text-red-400' :
        'bg-yellow-500/10 border-yellow-500/30 text-yellow-400'
      }`}>
        Overall: {bias.charAt(0) + bias.slice(1).toLowerCase()}
      </div>
    </div>
  )
}

// ─── Top mover card ────────────────────────────────────────────
function MoverCard({ r, rank, type }) {
  const navigate = useNavigate()
  const isGainer = type === 'gainer'
  const color = isGainer ? 'text-green-400' : 'text-red-400'
  const bg = isGainer ? 'bg-green-500/10 border-green-500/20' : 'bg-red-500/10 border-red-500/20'

  return (
    <button
      onClick={() => navigate(`/markets?asset=${r.symbol}`)}
      type="button"
      className={`h-full w-full rounded-xl border p-4 text-left transition-all duration-300 hover:-translate-y-1 hover:border-ember-500/50 ${bg}`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500">#{rank}</span>
          <span className="font-mono font-bold text-white text-sm">{r.symbol}</span>
        </div>
        <SignalBadge signal={r.signal} size="sm" />
      </div>
      <p className="text-lg font-bold font-mono text-white">
        ${r.current_price?.toLocaleString('en-US', { maximumFractionDigits: 2 })}
      </p>
      <div className={`flex items-center gap-1 text-sm font-medium mt-1 ${color}`}>
        {isGainer ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
        {r.predicted_change_pct >= 0 ? '+' : ''}{r.predicted_change_pct?.toFixed(2)}%
      </div>
      <p className="text-xs text-gray-500 mt-1 truncate">{r.name}</p>
    </button>
  )
}

// ─── Heatmap grid cell ─────────────────────────────────────────
function HeatmapCell({ r, onClick, dimmed, onPoint }) {
  const score = r.score ?? 0
  const intensity = Math.min(Math.abs(score) * 2, 1)
  const bg = score > 0.15
    ? `rgba(34, 197, 94, ${intensity * 0.4})`
    : score < -0.15
      ? `rgba(239, 68, 68, ${intensity * 0.4})`
      : 'rgba(234, 179, 8, 0.1)'
  const border = score > 0.15
    ? `rgba(34, 197, 94, ${intensity * 0.3})`
    : score < -0.15
      ? `rgba(239, 68, 68, ${intensity * 0.3})`
      : 'rgba(234, 179, 8, 0.15)'

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => onPoint(r)}
      onFocus={() => onPoint(r)}
      aria-label={`${r.symbol}, ${r.name}: score ${score.toFixed(2)}. Open forecast`}
      className={`relative w-full rounded-lg border p-3 text-center transition-all duration-200 hover:z-10 hover:scale-110 hover:shadow-ember-glow focus-visible:z-10 focus-visible:scale-110 ${dimmed ? 'opacity-20' : ''}`}
      style={{ background: bg, borderColor: border }}
    >
      <p className="font-mono font-bold text-white text-xs">{r.symbol}</p>
      <p className="mt-0.5 font-mono text-xs text-parchment-dim">{score >= 0 ? '+' : ''}{score.toFixed(2)}</p>
    </button>
  )
}

// ─── Detailed expanded asset row ───────────────────────────────
function AssetRow({ r, expanded, onToggle }) {
  const navigate = useNavigate()

  return (
    <div className="border-b border-surface-border/50 last:border-0">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-surface-hover transition-colors text-left"
      >
        <div className="w-16 flex-1 sm:flex-none">
          <span className="font-mono font-bold text-white text-sm">{r.symbol}</span>
          <p className="text-xs text-gray-500 truncate">{r.name}</p>
        </div>
        <div className="hidden flex-1 min-w-0 sm:block">
          <ScoreBar score={r.score} />
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <div className="text-right w-24">
            <p className="text-sm font-mono text-white">${r.current_price?.toLocaleString('en-US', { maximumFractionDigits: 2 })}</p>
            <ForecastChange row={r} className="font-mono text-xs" />
          </div>
          <SignalBadge signal={r.signal} size="sm" />
          <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform duration-300 ${expanded ? 'rotate-180' : ''}`} />
        </div>
      </button>

      <Expandable open={expanded}>
        <div className="px-4 pb-4 pt-1 space-y-3">
          {/* Insight text */}
          <p className="text-sm text-gray-300 leading-relaxed bg-surface-hover rounded-lg px-3 py-2">
            {insightText(r)}
          </p>

          {/* Indicator details grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {r.rsi_14 != null && (
              <div className="bg-surface rounded-lg px-3 py-2">
                <p className="text-xs text-gray-500 mb-1">RSI (14)</p>
                <p className={`text-sm font-bold font-mono ${r.rsi_14 < 35 ? 'text-green-400' : r.rsi_14 > 65 ? 'text-red-400' : 'text-white'}`}>
                  {r.rsi_14?.toFixed(1)}
                </p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {r.rsi_14 < 30 ? 'Oversold' : r.rsi_14 < 35 ? 'Near oversold' : r.rsi_14 > 70 ? 'Overbought' : r.rsi_14 > 65 ? 'Near overbought' : 'Neutral'}
                </p>
              </div>
            )}
            {r.macd_histogram != null && (
              <div className="bg-surface rounded-lg px-3 py-2">
                <p className="text-xs text-gray-500 mb-1">MACD Histogram</p>
                <p className={`text-sm font-bold font-mono ${r.macd_histogram > 0 ? 'text-green-400' : 'text-red-400'}`}>
                  {r.macd_histogram?.toFixed(4)}
                </p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {r.macd_histogram > 0 ? 'Bullish momentum' : 'Bearish momentum'}
                </p>
              </div>
            )}
            {r.adx_14 != null && (
              <div className="bg-surface rounded-lg px-3 py-2">
                <p className="text-xs text-gray-500 mb-1">ADX (14)</p>
                <p className={`text-sm font-bold font-mono ${r.adx_14 > 25 ? 'text-accent-blue' : 'text-gray-400'}`}>
                  {r.adx_14?.toFixed(1)}
                </p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {r.adx_14 > 40 ? 'Very strong trend' : r.adx_14 > 25 ? 'Trending' : 'Weak/ranging'}
                </p>
              </div>
            )}
            {r.bb_percent != null && (
              <div className="bg-surface rounded-lg px-3 py-2">
                <p className="text-xs text-gray-500 mb-1">Bollinger %B</p>
                <p className={`text-sm font-bold font-mono ${r.bb_percent < 0.2 ? 'text-green-400' : r.bb_percent > 0.8 ? 'text-red-400' : 'text-white'}`}>
                  {r.bb_percent?.toFixed(3)}
                </p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {r.bb_percent < 0.2 ? 'Near lower band' : r.bb_percent > 0.8 ? 'Near upper band' : 'Mid-band'}
                </p>
              </div>
            )}
          </div>

          {/* Indicator signal summary */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-gray-500">Indicators:</span>
            <span className="text-xs text-green-400">{r.bullish_count ?? 0} bullish</span>
            <span className="text-xs text-gray-600">|</span>
            <span className="text-xs text-red-400">{r.bearish_count ?? 0} bearish</span>
            <span className="text-xs text-gray-600">|</span>
            <span className="text-xs text-gray-400">Overall: {r.overall_indicator_signal ?? '—'}</span>
            <span className="text-xs text-gray-600">|</span>
            <span className="text-xs text-gray-400">Model: {r.model_used === 'lightgbm' ? 'LightGBM' : 'Indicators only'}</span>
            {r.confidence != null && !withoutModel(r) && (
              <>
                <span className="text-xs text-gray-600">|</span>
                <span className="text-xs text-gray-400">Confidence: {r.confidence.toFixed(1)}%</span>
              </>
            )}
          </div>

          {/* Score components */}
          {r.score_components && (
            <div>
              <p className="text-xs text-gray-500 mb-2">Score breakdown</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {Object.entries(r.score_components).map(([k, v]) => (
                  <div key={k} className="bg-surface rounded px-2 py-1.5 flex items-center justify-between">
                    <span className="text-xs text-gray-400 capitalize">{k.replace('_signal', '')}</span>
                    <span className={`text-xs font-mono font-semibold ${v > 0 ? 'text-green-400' : v < 0 ? 'text-red-400' : 'text-gray-500'}`}>
                      {v >= 0 ? '+' : ''}{v.toFixed(4)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center gap-2 pt-1">
            <button
              onClick={() => navigate(`/markets?asset=${r.symbol}`)}
              className="btn-primary text-xs py-1.5"
            >
              <Target className="w-3.5 h-3.5" /> Predict
            </button>
            <button
              onClick={() => navigate(`/markets?asset=${r.symbol}&view=chart`)}
              className="btn-ghost text-xs py-1.5"
            >
              <BarChart2 className="w-3.5 h-3.5" /> Chart
            </button>
          </div>
        </div>
      </Expandable>
    </div>
  )
}

// ─── Sector breakdown bar ──────────────────────────────────────
function SectorBar({ name, data, widest, delay }) {
  const tone = data.avg_score > 0.15 ? 'text-bull' : data.avg_score < -0.15 ? 'text-bear' : 'text-parchment-dim'
  return (
    <div className="group flex items-center gap-3">
      <span className="w-24 truncate text-xs capitalize text-parchment-muted transition-colors group-hover:text-parchment">{name}</span>
      <DivergingBar score={data.avg_score} range={widest} className="h-2.5 flex-1" delay={delay} />
      <span className={`w-14 text-right font-mono text-xs ${tone}`}>{data.avg_score >= 0 ? '+' : ''}{data.avg_score.toFixed(3)}</span>
      <span className="w-8 text-right text-xs text-parchment-faint">({data.count})</span>
    </div>
  )
}

// ─── Main page ─────────────────────────────────────────────────
export default function AIInsightsPage() {
  const navigate = useNavigate()
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [assetType, setAssetType] = useState('all')
  const [tab, setTab] = useState('buy')
  const [query, setQuery] = useState('')
  const [pointed, setPointed] = useState(null)   // the heatmap square under the cursor
  const [expanded, setExpanded] = useState({})
  const [sortBy, setSortBy] = useState('score') // score | change | name

  const latestScan = useRef(0)

  const runScan = async () => {
    const scan = ++latestScan.current   // answers for a filter already left must not show
    setPointed(null)
    setError('')
    const request = scannerApi.run(assetType, 40)
    setLoading(true)
    setResult(request.last?.data ?? null)   // the last scan stays up while a new one runs
    try {
      const res = await request
      if (scan === latestScan.current) setResult(res.data)
    } catch (e) {
      if (scan === latestScan.current && !request.last) setError(errorText(e, 'Scanner failed. Try again.'))
    } finally {
      if (scan === latestScan.current) setLoading(false)
    }
  }

  useLayoutEffect(() => { runScan() }, [assetType])

  const toggleExpand = (sym) => setExpanded(e => ({ ...e, [sym]: !e[sym] }))

  const matches = (r) => `${r.symbol} ${r.name ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())
  const listed = useMemo(() => {
    const rows = { buy: result?.buy_signals, hold: result?.hold_signals, sell: result?.sell_signals }[tab] ?? []
    return rows.filter(matches).sort((a, b) => {
      if (sortBy === 'change') return Math.abs(b.predicted_change_pct ?? 0) - Math.abs(a.predicted_change_pct ?? 0)
      if (sortBy === 'name') return a.symbol.localeCompare(b.symbol)
      return tab === 'sell' ? a.score - b.score : b.score - a.score   // strongest first
    }).slice(0, MAX_LISTED)
  }, [result, tab, sortBy, query])

  // Top gainers and losers
  const allResults = result?.all_results ?? []
  const unmodelled = allResults.filter(withoutModel).length
  const topGainers = [...allResults].filter(r => r.predicted_change_pct > 0).sort((a, b) => b.predicted_change_pct - a.predicted_change_pct).slice(0, 4)
  const topLosers = [...allResults].filter(r => r.predicted_change_pct < 0).sort((a, b) => a.predicted_change_pct - b.predicted_change_pct).slice(0, 4)

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <PageHeader
        title="AI market insights"
        description={`Model and indicator scores for ${result?.total_scanned ?? 'all'} assets, ranked. These signals are experimental, not proven calls.`}
      >
          <SegmentedControl label="Assets to scan" options={ASSET_TYPES} value={assetType} onChange={setAssetType} />
          <button
            onClick={runScan}
            disabled={loading}
            type="button"
            className="btn-ghost"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Scan again
          </button>
      </PageHeader>

      {loading && !result && (
        <div className="card space-y-6 py-10" role="status" aria-label="Scanning">
          <div className="flex flex-col items-center gap-3 text-center">
            <LoadingSpinner size="lg" />
            <p className="text-sm text-parchment">Scanning {assetType === 'all' ? 'all' : assetType} assets</p>
            <p className="text-xs text-parchment-muted">Fetching prices, working out indicators and running the models. The first scan can take a minute.</p>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10">
            {Array.from({ length: 30 }, (_, index) => <Skeleton key={index} className="h-14" />)}
          </div>
        </div>
      )}

      {error && <div className="card text-center py-10 text-red-400 text-sm">{error}</div>}

      {result && (
        <>
          {/* ─── Summary Stats + Sentiment ─── */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Sentiment gauge */}
            <SentimentGauge
              buyCount={result.summary.buy_count}
              sellCount={result.summary.sell_count}
              holdCount={result.summary.hold_count}
              bias={result.summary.market_bias}
            />

            {/* Stat cards */}
            <Stagger className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StaggerItem className="card flex items-center gap-3">
                <Sparkles className="w-5 h-5 text-white flex-shrink-0" />
                <div>
                  <p className="text-xs text-gray-400">Scanned</p>
                  <p className="text-xl font-bold text-white"><AnimatedNumber value={result.total_scanned} from={0} /></p>
                </div>
              </StaggerItem>
              <StaggerItem className="card flex items-center gap-3">
                <TrendingUp className="w-5 h-5 text-green-400 flex-shrink-0" />
                <div>
                  <p className="text-xs text-gray-400">Buy signals</p>
                  <p className="text-xl font-bold text-green-400"><AnimatedNumber value={result.summary.buy_count} from={0} /></p>
                </div>
              </StaggerItem>
              <StaggerItem className="card flex items-center gap-3">
                <Minus className="w-5 h-5 text-yellow-400 flex-shrink-0" />
                <div>
                  <p className="text-xs text-gray-400">Hold signals</p>
                  <p className="text-xl font-bold text-yellow-400"><AnimatedNumber value={result.summary.hold_count} from={0} /></p>
                </div>
              </StaggerItem>
              <StaggerItem className="card flex items-center gap-3">
                <TrendingDown className="w-5 h-5 text-red-400 flex-shrink-0" />
                <div>
                  <p className="text-xs text-gray-400">Sell signals</p>
                  <p className="text-xl font-bold text-red-400"><AnimatedNumber value={result.summary.sell_count} from={0} /></p>
                </div>
              </StaggerItem>
            </Stagger>
          </div>

          {unmodelled > 0 && (
            <p className="flex items-start gap-2 rounded-lg border border-gold/40 bg-surface-card px-4 py-3 text-sm text-parchment-dim">
              <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-gold" aria-hidden="true" />
              {unmodelled} of these assets have no trained LightGBM model yet. They are scored from indicators alone and show no forecast. An admin can train the models on the Admin page.
            </p>
          )}

          {/* ─── Top Movers ─── */}
          {(topGainers.length > 0 || topLosers.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Top gainers */}
              {topGainers.length > 0 && (
                <div>
                  <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                    <ArrowUpRight className="w-4 h-4 text-green-400" />
                    Largest forecast gains
                  </h2>
                  <Stagger className="grid grid-cols-2 gap-3">
                    {topGainers.map((r, i) => (
                      <StaggerItem key={r.symbol}><MoverCard r={r} rank={i + 1} type="gainer" /></StaggerItem>
                    ))}
                  </Stagger>
                </div>
              )}
              {/* Top losers */}
              {topLosers.length > 0 && (
                <div>
                  <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                    <ArrowDownRight className="w-4 h-4 text-red-400" />
                    Largest forecast falls
                  </h2>
                  <Stagger className="grid grid-cols-2 gap-3">
                    {topLosers.map((r, i) => (
                      <StaggerItem key={r.symbol}><MoverCard r={r} rank={i + 1} type="loser" /></StaggerItem>
                    ))}
                  </Stagger>
                </div>
              )}
            </div>
          )}

          {/* ─── Market heatmap ─── */}
          <Reveal className="card">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Grid3X3 className="w-4 h-4 text-accent-blue" />
                Market heatmap
              </h2>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm bg-green-500/40 inline-block" /> Bullish</span>
                <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm bg-yellow-500/20 inline-block" /> Neutral</span>
                <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm bg-red-500/40 inline-block" /> Bearish</span>
              </div>
            </div>
            <p className="mb-3 min-h-5 text-sm text-parchment-muted" aria-live="polite">
              {pointed ? (
                <>
                  <span className="font-mono text-parchment">{pointed.symbol}</span> {pointed.name}: score {pointed.score?.toFixed(2)}, ${pointed.current_price?.toLocaleString('en-US', { maximumFractionDigits: 2 })}, {withoutModel(pointed) ? 'indicators say' : `forecast ${pointed.predicted_change_pct >= 0 ? '+' : ''}${pointed.predicted_change_pct?.toFixed(2)}%, scanner says`} {pointed.signal}. Click to open its forecast.
                </>
              ) : 'Each square shows its score from −1 to +1. Point at one for details.'}
            </p>
            <Stagger gap={0.012} className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2" onMouseLeave={() => setPointed(null)}>
              {allResults.map(r => (
                <StaggerItem key={r.symbol}>
                  <HeatmapCell r={r} dimmed={!matches(r)} onPoint={setPointed} onClick={() => navigate(`/markets?asset=${r.symbol}`)} />
                </StaggerItem>
              ))}
            </Stagger>
          </Reveal>

          {/* ─── Top Opportunities (AI Insights) ─── */}
          {result.top_opportunities?.length > 0 && (
            <Reveal className="card">
              <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                <Zap className="w-4 h-4 text-yellow-400" />
                Highest-ranked assets
              </h2>
              <Stagger className="space-y-3">
                {result.top_opportunities.map((r, i) => (
                  <StaggerItem key={r.symbol} className="panel-hover flex items-start gap-3 p-3">
                    <span className="text-xs text-gray-600 w-4 flex-shrink-0 mt-0.5 font-bold">#{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-mono font-bold text-white text-sm">{r.symbol}</span>
                        <SignalBadge signal={r.signal} size="sm" />
                        <span className="text-xs text-gray-500">{r.name}</span>
                        {r.confidence != null && !withoutModel(r) && (
                          <span className="text-xs text-gray-600 ml-auto">{r.confidence.toFixed(0)}% conf</span>
                        )}
                      </div>
                      <p className="text-xs text-gray-400 leading-relaxed">{insightText(r)}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-sm font-mono text-white">${r.current_price?.toLocaleString('en-US', { maximumFractionDigits: 2 })}</p>
                      <ForecastChange row={r} className="text-xs font-medium" />
                    </div>
                  </StaggerItem>
                ))}
              </Stagger>
            </Reveal>
          )}

          {/* ─── Strength by sector ─── */}
          {result.sector_breakdown && Object.keys(result.sector_breakdown).length > 0 && (
            <div className="card">
              <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                <Activity className="w-4 h-4 text-accent-blue" />
                Strength by sector
              </h2>
              <div className="space-y-2.5">
                {Object.entries(result.sector_breakdown)
                  .sort(([, a], [, b]) => b.avg_score - a.avg_score)
                  .map(([name, data], index, all) => (
                    <SectorBar
                      key={name} name={name} data={data} delay={index * 0.05}
                      widest={Math.max(...all.map(([, sector]) => Math.abs(sector.avg_score)), 0.2)}
                    />
                  ))}
              </div>
            </div>
          )}

          {/* ─── All Results (Tabbed List) ─── */}
          <div className="card p-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-surface-border">
              <SegmentedControl
                variant="underline" label="Signal" value={tab} onChange={setTab}
                options={[
                  { value: 'buy', label: `Buy (${result.summary.buy_count})`, tone: 'text-green-400' },
                  { value: 'hold', label: `Hold (${result.summary.hold_count})`, tone: 'text-yellow-400' },
                  { value: 'sell', label: `Sell (${result.summary.sell_count})`, tone: 'text-red-400' },
                ]}
              />
              <div className="flex flex-wrap items-center gap-3 p-2">
                <label className="relative">
                  <span className="sr-only">Find an asset</span>
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-parchment-faint" />
                  <input className="input w-40 py-1.5 pl-8 text-xs" placeholder="Find an asset" value={query} onChange={(event) => setQuery(event.target.value)} />
                </label>
                <SegmentedControl size="sm" label="Sort by" options={SORTS} value={sortBy} onChange={setSortBy} />
              </div>
            </div>

            {listed.length === 0 && (
              <p className="py-8 text-center text-sm text-parchment-muted">{query ? `Nothing here matches “${query}”.` : `No ${tab} signals found`}</p>
            )}
            <AnimatePresence initial={false} mode="popLayout">
              {listed.map((r) => (
                <motion.div
                  key={r.symbol} layout="position"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
                  transition={SPRING}
                >
                  <AssetRow r={r} expanded={!!expanded[r.symbol]} onToggle={() => toggleExpand(r.symbol)} />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          {/* Disclaimer */}
          <div className="flex items-start gap-2 rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-xs text-yellow-300">
            <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>
              Scores are algorithmic signals combining LightGBM predictions with technical indicators.
              They should not be used as sole investment advice. Always do your own research.
              Scanned at {new Date(result.scanned_at).toLocaleTimeString()}.
            </span>
          </div>
        </>
      )}
    </div>
  )
}
