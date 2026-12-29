import { useState, useEffect, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { macroApi } from '../services/api'
import { useQuotes } from '../hooks/useQuotes'
import { SPRING } from '../lib/motion'
import { NAV_ITEMS } from '../lib/siteMap'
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
import DawnScene from '../components/layout/DawnScene'
import FearGreedGauge from '../components/ui/FearGreedGauge'
import MacroCard from '../components/ui/MacroCard'
import SignalBadge from '../components/ui/SignalBadge'
import NewsFeed from '../components/ui/NewsFeed'
import { TrendingUp, TrendingDown, Zap, Globe, ArrowUpRight, Bot, LineChart } from 'lucide-react'

const TOP_ASSETS = ['BTC', 'ETH', 'GOLD', 'TSLA', 'AAPL', 'MSFT', 'NVDA', 'AMZN']

const FACTS = [
  ['Forecast range', '7 days', 'with likely price ranges'],
  ['Assets covered', '50', 'crypto, stocks and commodities'],
  ['Price updates', 'Every 30s', 'for Bitcoin and gold'],
  ['Crypto coverage', '24/7', 'including weekends'],
]
const MACRO_LABELS = {
  fed_funds_rate: 'US interest rate', cpi: 'Consumer prices (CPI)', cpi_yoy: 'Inflation, yearly',
  treasury_10y: '10-year Treasury', usd_index: 'US dollar index', gdp: 'US GDP, $bn',
}

function greeting(hour = new Date().getHours()) {
  if (hour < 5) return 'Good evening'
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
}

const TILE_TEXT = {
  '/predict': 'See how far a price could move over 1, 3 and 7 days, and size your risk around it.',
  '/graph-analysis': 'Explore up to 25 years of prices with indicators, overlays and correlations.',
  '/comparison': 'Check how often each model was right, compared with using no model at all.',
  '/ai-insights': 'Scan crypto, stocks and commodities for ranked signals and sector strength.',
  '/agent': 'Run paper-trading agents and review the reasoning behind every decision.',
  '/world': 'Follow global tension, world headlines and the markets to watch.',
  '/income': 'Compare Shopify, dropshipping, YouTube and more, with working calculators.',
  '/learn': 'Learn the ideas and indicators that matter, then test yourself.',
}

const GRID = 'grid grid-cols-[2rem_1fr_auto_auto] items-center gap-3 px-5'
const SORTS = [
  { value: 'desk', label: 'Default' },
  { value: 'up', label: 'Rising' },
  { value: 'down', label: 'Falling' },
]

/* One asset in the movers list. The bar shows its move against the day's biggest move. */
function QuoteRow({ symbol, quote, loading, index, biggest }) {
  const navigate = useNavigate()
  const number = <div className="font-mono text-[10px] text-parchment-faint">{String(index + 1).padStart(2, '0')}</div>

  if (!quote) {
    return (
      <div className={`${GRID} w-full border-b border-surface-border py-3.5`}>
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
function DeskTile({ label, desc, icon: Icon, to, tint }) {
  return (
    <Link
      to={to}
      onPointerMove={followPointer}
      className="group spotlight block h-full w-full overflow-hidden rounded-xl border border-surface-border bg-surface-card/40 p-6 text-left transition-all duration-300 hover:-translate-y-1 hover:border-surface-ring hover:shadow-card-hover"
      style={{ background: `linear-gradient(150deg, color-mix(in srgb, ${tint} 16%, #141a2e), #141a2e 65%)` }}
    >
      <span className="absolute left-0 top-0 h-px w-full origin-left scale-x-0 transition-transform duration-500 ease-out group-hover:scale-x-100" style={{ background: tint }} />
      <span className="mb-8 flex items-start justify-between">
        <Icon className="h-5 w-5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-125" style={{ color: tint }} strokeWidth={1.75} />
        <ArrowUpRight className="h-3.5 w-3.5 text-parchment-faint transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ember-500" />
      </span>
      <span className="mb-1.5 block font-display font-semibold text-xl leading-tight text-parchment">{label}</span>
      <span className="block text-[13px] leading-relaxed text-parchment-muted [text-wrap:pretty]">{desc}</span>
    </Link>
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

      {/* ── Opening ── */}
      <section className="pb-8">
        <div className="relative grid grid-cols-1 items-end gap-8 overflow-hidden rounded-2xl border border-surface-ring/70 px-6 py-9 sm:px-9 sm:py-11 lg:grid-cols-[1fr_auto]">
          <DawnScene banner />
          <div aria-hidden="true" className="absolute inset-0 bg-surface/70 lg:bg-transparent lg:bg-gradient-to-r lg:from-surface lg:via-surface/75 lg:to-surface/5" />
          <div className="relative">
            <p className="mb-3 animate-fade-in text-sm text-parchment-dim">
              {greeting()}, <span className="font-medium text-parchment">{user?.username}</span>. It’s {today}.
            </p>
            <h1 className="headline animate-rise text-4xl leading-[1.05] tracking-tightest sm:text-5xl lg:text-6xl" style={{ animationDelay: '100ms' }}>
              Today’s markets at a glance
            </h1>
            <p className="mt-5 max-w-xl animate-rise text-base leading-relaxed text-parchment-dim" style={{ animationDelay: '250ms' }}>
              Prices, economic conditions and model forecasts in one place, so you can see what matters before you decide.
            </p>
          </div>

          <div className="relative flex flex-wrap gap-2 animate-rise" style={{ animationDelay: '350ms' }}>
            <button onClick={() => navigate('/agent')} className="btn-ghost !bg-surface/80 backdrop-blur">
              <Bot className="w-3.5 h-3.5" /> Agent desk
            </button>
            <button onClick={() => navigate('/graph-analysis')} className="btn-ghost !bg-surface/80 backdrop-blur">
              <LineChart className="w-3.5 h-3.5" /> Charts
            </button>
            <button onClick={() => navigate('/ai-insights')} className="btn-primary">
              <Zap className="w-3.5 h-3.5" /> AI insights
            </button>
          </div>
        </div>

        <dl className="mt-8 grid animate-rise grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4" style={{ animationDelay: '450ms' }}>
          {FACTS.map(([label, value, note]) => (
            <div key={label}>
              <dt className="eyebrow">{label}</dt>
              <dd className="mt-1 text-2xl font-semibold tracking-headline text-parchment">{value}</dd>
              <dd className="mt-0.5 text-xs text-parchment-faint">{note}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Ticker quotes={quotes} />

      {/* ── Main grid: Movers + Sentiment ── */}
      <section className="py-8 border-b border-surface-border">
        <div className="flex items-baseline justify-between mb-5">
          <div>
            <h2 className="section-title mb-0">Markets today</h2>
          </div>
          <div className="hidden md:flex items-center gap-2 text-xs text-parchment-faint">
            <span className="h-1 w-1 rounded-full bg-bull animate-pulse" />
            {updatedAt ? `Updated ${updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}, then every minute` : 'Loading prices'}
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-6">

          {/* Live movers — editorial leaderboard */}
          <div className="card flex flex-col overflow-hidden p-0">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-surface-border">
              <div>
                <h3 className="font-display font-semibold text-xl text-parchment ">
                  Biggest names, last 24 hours
                </h3>
              </div>
              <SegmentedControl size="sm" label="Sort the list" options={SORTS} value={sort} onChange={setSort} />
            </div>

            {/* Column headers */}
            <div className={`${GRID} py-2 border-b border-surface-border/60 bg-surface/40`}>
              <div className="eyebrow">#</div>
              <div className="eyebrow">Asset</div>
              <div className="eyebrow text-right">Price</div>
              <div className="eyebrow w-20 text-right">Change</div>
            </div>

            <div className="flex flex-1 flex-col">
              {symbols.map((sym, i) => (
                <motion.div key={sym} layout="position" transition={SPRING} className="flex flex-1">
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
              <div>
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
                  <h4 className="font-display font-semibold text-base text-parchment ">
                    Economic snapshot
                  </h4>
                  {!macroLoading && macro && !macroIsLive && (
                    <p className="mt-1 text-[11px] text-ember-500">Sample figures, not live data</p>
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
                      <p className="text-xs text-parchment-faint">
                        {MACRO_LABELS[key] ?? key[0].toUpperCase() + key.slice(1).replace(/_/g, ' ')}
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
            <h2 className="section-title mb-0">Explore the platform</h2>
          </div>
        </div>

        <Stagger className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {NAV_ITEMS.filter((item) => TILE_TEXT[item.to]).map((item) => (
            <StaggerItem key={item.to}><DeskTile {...item} desc={TILE_TEXT[item.to]} /></StaggerItem>
          ))}
        </Stagger>
      </section>

      {/* ── Macro indicator cards ── */}
      {!macroLoading && macroIndicators && Object.keys(macroIndicators).length > 0 && (
        <section className="py-8 border-b border-surface-border">
          <div className="flex items-baseline justify-between mb-5">
            <div>
              <h2 className="section-title mb-0">Economic indicators</h2>
            </div>
            <div className="hidden md:flex items-center gap-2 text-xs text-parchment-faint">
              <Globe className="w-3 h-3" />
              {macroIsLive ? 'Source: FRED' : 'Sample figures. Add a FRED key for live data'}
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
              <h2 className="section-title mb-0">What the data suggests</h2>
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
                    <div className="font-display font-semibold text-base text-parchment mb-1">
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
            <h2 className="section-title mb-0">Latest news</h2>
          </div>
        </div>
        <Reveal><NewsFeed category="general" maxItems={6} /></Reveal>
      </section>

      {/* ── Colophon ── */}
      <footer className="py-8 text-center">
        <div className="eyebrow mb-3">Disclaimer</div>
        <p className="max-w-xl mx-auto text-[11px] text-parchment-faint leading-relaxed">
          Forecasts come from statistical and machine learning models. Treat them as one input to your
          own research. Past performance does not guarantee future returns.
        </p>
        <div className="mt-4 text-xs text-parchment-faint">
          Deep Stock Insights
        </div>
      </footer>
    </div>
  )
}
