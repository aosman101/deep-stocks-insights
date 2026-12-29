import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { macroApi } from '../services/api'
import { useQuotes } from '../hooks/useQuotes'
import { SPRING } from '../lib/motion'
import { followPointer } from '../lib/spotlight'
import { formatChartPrice } from '../lib/chart'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import Meter from '../components/motion/Meter'
import PriceFlash from '../components/motion/PriceFlash'
import { Reveal, Stagger, StaggerItem } from '../components/motion/Reveal'
import SegmentedControl from '../components/ui/SegmentedControl'
import { Skeleton, SkeletonCard } from '../components/ui/Skeleton'
import Ticker from '../components/ui/Ticker'
import { useAuth } from '../context/AuthContext'
import FearGreedGauge from '../components/ui/FearGreedGauge'
import MacroCard from '../components/ui/MacroCard'
import SignalBadge from '../components/ui/SignalBadge'
import NewsFeed from '../components/ui/NewsFeed'
import {
  TrendingUp, TrendingDown, Activity, BarChart2,
  Zap, Globe, ArrowUpRight, Bot, LineChart, Briefcase, BookOpen,
} from 'lucide-react'

const TOP_ASSETS = ['BTC', 'ETH', 'GOLD', 'TSLA', 'AAPL', 'MSFT', 'NVDA', 'AMZN']

const GRID = 'grid grid-cols-[2rem_1fr_auto_auto] items-center gap-3 px-5'
const SORTS = [
  { value: 'desk', label: 'My order' },
  { value: 'up', label: 'Rising' },
  { value: 'down', label: 'Falling' },
]

/* One asset in the movers list. The bar shows its move against the day's biggest move. */
function QuoteRow({ symbol, quote, loading, index, biggest }) {
  const navigate = useNavigate()
  const number = <div className="font-mono text-[10px] text-parchment-faint">{String(index + 1).padStart(2, '0')}</div>

  if (!quote) {
    return (
      <div className={`${GRID} border-b border-surface-border py-3.5`}>
        {number}
        <div className="font-mono text-[13px] text-parchment-muted">{symbol}</div>
        {loading
          ? <><Skeleton className="h-3 w-16" /><Skeleton className="h-3 w-20" /></>
          : <div className="col-span-2 text-right font-mono text-[11px] text-parchment-faint">unavailable</div>}
      </div>
    )
  }

  const change = quote.change_24h_pct
  const isUp = change >= 0
  return (
    <button
      type="button"
      onClick={() => navigate('/graph-analysis?asset=' + symbol)}
      aria-label={`${symbol}: open chart`}
      className={`group relative ${GRID} w-full border-b border-surface-border py-3.5 text-left transition-colors hover:bg-surface-hover/50`}
    >
      {number}
      <span className="flex min-w-0 items-center gap-3">
        <span className="font-mono text-[13px] tracking-wide text-parchment transition-all duration-200 group-hover:translate-x-1 group-hover:text-ember-400">{symbol}</span>
        {change != null && (
          <Meter
            value={(Math.abs(change) / biggest) * 100}
            className="hidden h-1 w-28 bg-surface-hover sm:block"
            barClassName={isUp ? 'bg-bull' : 'bg-bear'}
            delay={index * 0.05}
          />
        )}
        <ArrowUpRight className="h-3.5 w-3.5 -translate-x-1 text-ember-400 opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100" aria-hidden="true" />
      </span>
      <PriceFlash value={quote.price} className="text-right font-mono text-[13px] tabular-nums text-parchment">
        <AnimatedNumber value={quote.price} format={(value) => `$${formatChartPrice(value)}`} />
      </PriceFlash>
      <span className={`flex w-20 items-center justify-end gap-1.5 font-mono text-[11px] tabular-nums ${change == null ? 'text-parchment-faint' : isUp ? 'text-bull' : 'text-bear'}`}>
        {change == null ? '—' : (
          <>
            {isUp ? <TrendingUp className="h-3 w-3" aria-hidden="true" /> : <TrendingDown className="h-3 w-3" aria-hidden="true" />}
            <AnimatedNumber value={change} format={(value) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`} />
          </>
        )}
      </span>
    </button>
  )
}

/* A department tile: a glow follows the cursor and the icon lifts. */
function DeskTile({ label, desc, icon: Icon, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerMove={followPointer}
      className="group spotlight h-full w-full overflow-hidden border border-surface-border bg-surface-card/40 p-6 text-left transition-all duration-300 hover:-translate-y-1 hover:border-ember-500/50 hover:bg-surface-card/80 hover:shadow-card-hover"
    >
      <span className="absolute left-0 top-0 h-px w-full origin-left scale-x-0 bg-ember-500 transition-transform duration-500 ease-out group-hover:scale-x-100" />
      <span className="mb-8 flex items-start justify-between">
        <Icon className="h-5 w-5 text-ember-500 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-125" strokeWidth={1.5} />
        <ArrowUpRight className="h-3.5 w-3.5 text-parchment-faint transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ember-500" />
      </span>
      <span className="mb-1.5 block font-display text-xl leading-tight tracking-tight text-parchment">{label}</span>
      <span className="block text-xs leading-relaxed text-parchment-muted">{desc}</span>
    </button>
  )
}

export default function HomePage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const { quotes, loading: quotesLoading, updatedAt } = useQuotes(TOP_ASSETS)
  const [sort, setSort] = useState('desk')
  const [macro,  setMacro]  = useState(null)
  const [fng,    setFng]    = useState(null)
  const [macroLoading,  setMacroLoading]  = useState(true)
  const [fngLoading,    setFngLoading]    = useState(true)

  useEffect(() => {
    let active = true

    setMacroLoading(true)
    macroApi.getSummary()
      .then((response) => { if (active) setMacro(response?.data ?? null) })
      .catch(() => { if (active) setMacro(null) })
      .finally(() => { if (active) setMacroLoading(false) })

    setFngLoading(true)
    macroApi.getFearGreed()
      .then((response) => { if (active) setFng(response?.data ?? null) })
      .catch(() => { if (active) setFng(null) })
      .finally(() => { if (active) setFngLoading(false) })

    return () => { active = false }
  }, [])

  const symbols = useMemo(() => {
    if (sort === 'desk') return TOP_ASSETS
    const change = (symbol) => quotes[symbol]?.change_24h_pct ?? null
    const side = sort === 'up' ? -1 : 1
    return [...TOP_ASSETS].sort((a, b) => {
      if (change(a) == null || change(b) == null) return (change(a) == null) - (change(b) == null)
      return (change(a) - change(b)) * side
    })
  }, [quotes, sort])
  const biggest = Math.max(...TOP_ASSETS.map((symbol) => Math.abs(quotes[symbol]?.change_24h_pct ?? 0)), 0.01)

  const macroIndicators = macro ? Object.fromEntries(
    Object.entries(macro)
      .filter(([, v]) => v && typeof v === 'object' && 'value' in v)
      .map(([k, v]) => [k, v.value])
  ) : {}
  const macroInsights = macro?.insights ?? []
  // Without a FRED key the backend can only send fixed example values.
  const macroIsLive = (macro?.live_series ?? []).length > 0

  const today = new Date().toLocaleDateString('en-GB', {
    weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
  })

  return (
    <div className="max-w-7xl mx-auto">

      {/* ── Masthead / Editorial Hero ── */}
      <section className="relative pt-4 pb-8 border-b border-surface-border">
        <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.22em] text-parchment-faint mb-5">
          <span className="flex items-center gap-2">
            <span className="h-1 w-1 rounded-full bg-ember-500 animate-pulse" />
            Today's Desk
          </span>
          <span className="hidden sm:inline">{today}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-8 items-end">
          <div>
            <div className="eyebrow mb-3 animate-fade-in">
              Welcome back · <span className="text-ember-500">{user?.full_name || user?.username}</span>
            </div>

            <h1
              className="font-display font-light text-parchment tracking-tightest animate-rise"
              style={{
                fontSize: 'clamp(2.25rem, 5.5vw, 4.75rem)',
                lineHeight: 0.92,
                animationDelay: '100ms',
                fontVariationSettings: '"opsz" 144, "SOFT" 30',
              }}
            >
              The market
              <br />
              <span className="italic text-ember-500" style={{ fontVariationSettings: '"opsz" 144, "SOFT" 100' }}>
                reads you back.
              </span>
            </h1>

            <p
              className="mt-5 max-w-xl text-[14px] text-parchment-dim leading-relaxed animate-rise"
              style={{ animationDelay: '250ms' }}
            >
              Live quotes, macro context, and the fastest routes into forecasts, charts, and scanner signals so you can move from market read to decision quickly.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 animate-rise" style={{ animationDelay: '350ms' }}>
            <button onClick={() => navigate('/agent')} className="btn-ghost">
              <Bot className="w-3.5 h-3.5" /> Agent Desk
            </button>
            <button onClick={() => navigate('/graph-analysis')} className="btn-ghost">
              <LineChart className="w-3.5 h-3.5" /> Charts
            </button>
            <button onClick={() => navigate('/ai-insights')} className="btn-primary">
              <Zap className="w-3.5 h-3.5" /> AI Insights
            </button>
          </div>
        </div>

        {/* Quick-stat strip — visual anchor under hero */}
        <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-px bg-surface-border border border-surface-border animate-rise" style={{ animationDelay: '450ms' }}>
          {[
            { k: 'Forecasts', v: '7d', sub: 'ahead' },
            { k: 'Assets',   v: '50', sub: 'tracked' },
            { k: 'Latency',  v: '30s', sub: 'stream push' },
            { k: 'Coverage', v: '24/7', sub: 'global desks' },
          ].map(s => (
            <div key={s.k} className="group bg-surface-card/90 px-5 py-4 transition-colors duration-300 hover:bg-surface-hover">
              <div className="eyebrow">{s.k}</div>
              <div className="font-display text-2xl text-parchment mt-1 leading-none tabular-nums">{s.v}</div>
              <div className="font-mono text-[10px] text-parchment-faint uppercase tracking-wider mt-1.5">{s.sub}</div>
            </div>
          ))}
        </div>
      </section>

      <Ticker quotes={quotes} />

      {/* ── Main grid: Movers + Sentiment ── */}
      <section className="py-8 border-b border-surface-border">
        <div className="flex items-baseline justify-between mb-5">
          <div>
            <div className="eyebrow mb-1">Live Desk</div>
            <h2 className="section-title mb-0">Market pulse</h2>
          </div>
          <div className="hidden md:flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-parchment-faint">
            <span className="h-1 w-1 rounded-full bg-bull animate-pulse" />
            {updatedAt ? `Updated ${updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}, then every minute` : 'Loading prices'}
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-6">

          {/* Live movers — editorial leaderboard */}
          <div className="card p-0 corners">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-surface-border">
              <div>
                <div className="eyebrow mb-1">Live Feed</div>
                <h3 className="font-display text-xl text-parchment tracking-tight" style={{ fontVariationSettings: '"opsz" 144, "SOFT" 50' }}>
                  Today's movers
                </h3>
              </div>
              <SegmentedControl size="sm" label="Sort the list" options={SORTS} value={sort} onChange={setSort} />
            </div>

            {/* Column headers */}
            <div className={`${GRID} py-2 border-b border-surface-border/60 bg-surface/40`}>
              <div className="eyebrow">№</div>
              <div className="eyebrow">Symbol</div>
              <div className="eyebrow text-right">Last</div>
              <div className="eyebrow w-20 text-right">24h Δ</div>
            </div>

            <div>
              {symbols.map((sym, i) => (
                <motion.div key={sym} layout="position" transition={SPRING}>
                  <QuoteRow symbol={sym} quote={quotes[sym]} loading={quotesLoading} index={i} biggest={biggest} />
                </motion.div>
              ))}
            </div>
          </div>

          {/* Sentiment column */}
          <div className="space-y-5">
            {/* Fear & Greed */}
            {fngLoading ? (
              <SkeletonCard lines={2} className="h-64"><Skeleton className="mx-auto h-24 w-48" /></SkeletonCard>
            ) : (
              <div className="corners">
                <FearGreedGauge
                  value={fng?.value}
                  classification={fng?.classification ?? fng?.value_classification}
                  updated={fng?.updated_at}
                />
              </div>
            )}

            {/* Macro headline */}
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <div className="eyebrow mb-1">Macro</div>
                  <h4 className="font-display text-base text-parchment tracking-tight">
                    Global pulse
                  </h4>
                  {!macroLoading && macro && !macroIsLive && (
                    <p className="mt-1 text-[11px] text-ember-500">Example values, not live data</p>
                  )}
                </div>
                <Globe className="w-3.5 h-3.5 text-ember-500" />
              </div>
              {macroLoading ? (
                <div className="grid grid-cols-2 gap-2">{[0, 1, 2, 3, 4, 5].map((cell) => <Skeleton key={cell} className="h-12" />)}</div>
              ) : (
                <div className="grid grid-cols-2 gap-px bg-surface-border">
                  {Object.entries(macroIndicators).slice(0, 6).map(([key, val]) => (
                    <div key={key} className="bg-surface-card px-3 py-2.5 transition-colors hover:bg-surface-hover">
                      <p className="font-mono text-[9px] uppercase tracking-[0.15em] text-parchment-faint capitalize">
                        {key.replace(/_/g, ' ')}
                      </p>
                      <p className="font-mono text-[15px] tabular-nums text-parchment mt-0.5">
                        {typeof val === 'number' ? <AnimatedNumber value={val} from={0} format={(number) => number.toFixed(2)} /> : val ?? '—'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── Desk tiles ── */}
      <section className="py-8 border-b border-surface-border">
        <div className="flex items-baseline justify-between mb-5">
          <div>
            <div className="eyebrow mb-1">Dispatches</div>
            <h2 className="section-title mb-0">Choose your desk</h2>
          </div>
          <div className="hidden md:block font-mono text-[10px] uppercase tracking-[0.22em] text-parchment-faint">
            8 departments
          </div>
        </div>

        <Stagger className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <StaggerItem><DeskTile label="Predict"     desc="How far a price could move over 1, 3 and 7 days, with likely price ranges." icon={TrendingUp} onClick={() => navigate('/predict')} /></StaggerItem>
          <StaggerItem><DeskTile label="Charts"      desc="Price action, indicators, overlays, and correlation views in one workspace."  icon={Activity}  onClick={() => navigate('/graph-analysis')} /></StaggerItem>
          <StaggerItem><DeskTile label="Comparison"  desc="Check how often each model was right, against using no model at all."       icon={BarChart2}  onClick={() => navigate('/comparison')} /></StaggerItem>
          <StaggerItem><DeskTile label="AI Insights" desc="Scanner signals, sentiment, and ranked setups across the market."             icon={Zap}        onClick={() => navigate('/ai-insights')} /></StaggerItem>
          <StaggerItem><DeskTile label="Agent Desk"  desc="Track paper-trading sessions, equity curves, telemetry, and execution flow." icon={Bot}        onClick={() => navigate('/agent')} /></StaggerItem>
          <StaggerItem><DeskTile label="World"       desc="Geopolitical risk, world headlines by topic, and the markets to watch."       icon={Globe}      onClick={() => navigate('/world')} /></StaggerItem>
          <StaggerItem><DeskTile label="Online Income" desc="Shopify, dropshipping, YouTube and more, with sources and calculators."     icon={Briefcase}  onClick={() => navigate('/income')} /></StaggerItem>
          <StaggerItem><DeskTile label="Learn"       desc="The ideas and indicators that matter, with a short quiz to check yourself."  icon={BookOpen}   onClick={() => navigate('/learn')} /></StaggerItem>
        </Stagger>
      </section>

      {/* ── Macro indicator cards ── */}
      {!macroLoading && macroIndicators && Object.keys(macroIndicators).length > 0 && (
        <section className="py-8 border-b border-surface-border">
          <div className="flex items-baseline justify-between mb-5">
            <div>
              <div className="eyebrow mb-1">Fixtures</div>
              <h2 className="section-title mb-0">Macro indicators</h2>
            </div>
            <div className="hidden md:flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-parchment-faint">
              <Globe className="w-3 h-3" />
              {macroIsLive ? 'Source · FRED' : 'Example values · add a FRED key for live data'}
            </div>
          </div>
          <Stagger className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { id: 'fed_rate',     key: 'fed_funds_rate' },
              { id: 'cpi_yoy',      key: 'cpi_yoy' },
              { id: 'treasury_10y', key: 'treasury_10y' },
              { id: 'dxy',          key: 'usd_index' },
              { id: 'unemployment', key: 'unemployment' },
              { id: 'vix',          key: 'vix' },
            ].map(({ id, key }) => {
              const raw = macroIndicators[key] ?? macroIndicators[id]
              const val = typeof raw === 'object' && raw !== null ? raw.value : raw
              return (
                <StaggerItem key={id}>
                  <MacroCard seriesId={id} value={val != null ? Number(val) : null} />
                </StaggerItem>
              )
            })}
          </Stagger>
        </section>
      )}

      {/* ── AI macro insights ── */}
      {!macroLoading && macroInsights.length > 0 && (
        <section className="py-8 border-b border-surface-border">
          <div className="flex items-baseline justify-between mb-5">
            <div>
              <div className="eyebrow mb-1">Editorial</div>
              <h2 className="section-title mb-0">Macro AI insights</h2>
            </div>
          </div>
          <Reveal className="card">
            <div className="space-y-4">
              {macroInsights.map((insight, i) => (
                <div key={i} className="flex items-start gap-4 pb-4 last:pb-0 border-b last:border-b-0 border-surface-border">
                  <div className="flex-shrink-0 pt-0.5">
                    <SignalBadge signal={insight.sentiment ?? insight.signal} size="sm" />
                  </div>
                  <div className="flex-1 text-sm">
                    <div className="font-display text-base text-parchment tracking-tight mb-1">
                      {insight.title ?? insight.asset}
                    </div>
                    <div className="text-parchment-muted leading-relaxed">
                      {insight.body ?? insight.message}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
        </section>
      )}

      {/* ── News feed ── */}
      <section className="py-8 border-b border-surface-border">
        <div className="flex items-baseline justify-between mb-5">
          <div>
            <div className="eyebrow mb-1">Wires</div>
            <h2 className="section-title mb-0">From the market desk</h2>
          </div>
        </div>
        <Reveal><NewsFeed category="general" maxItems={6} /></Reveal>
      </section>

      {/* ── Colophon ── */}
      <footer className="py-8 text-center">
        <div className="eyebrow mb-3">Disclaimer</div>
        <p className="max-w-xl mx-auto text-[11px] text-parchment-faint leading-relaxed">
          All forecasts are generated by machine learning models and should be treated as
          one tool among many in your research. Past performance is not indicative of future returns.
        </p>
        <div className="mt-4 font-mono text-[9px] uppercase tracking-[0.22em] text-parchment-faint">
          Deep Stock Insights · A Birkbeck Research Project
        </div>
      </footer>
    </div>
  )
}
