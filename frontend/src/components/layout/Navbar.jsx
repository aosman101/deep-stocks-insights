import { useState, useEffect } from 'react'
import { useWebSocket } from '../../hooks/useWebSocket'
import { Menu, Radio, Clock, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { marketApi } from '../../services/api'
import AnimatedNumber from '../motion/AnimatedNumber'
import PriceFlash from '../motion/PriceFlash'

function PriceTicker({ asset, label, quote }) {
  const realtimeEnabled = asset === 'BTC' || asset === 'GOLD'
  const { data, connected } = useWebSocket(realtimeEnabled ? asset : null)

  const price     = data?.price          ?? quote?.price          ?? null
  const changePct = data?.change_24h_pct ?? quote?.change_24h_pct ?? null
  const isUp      = changePct >= 0
  const digits    = price !== null && price < 10 ? 4 : 2

  return (
    <Link
      to={`/graph-analysis?asset=${asset}`}
      title={`Open the ${asset} chart`}
      className="group flex items-center gap-2.5 border-r border-surface-border py-1 pr-5 last:border-r-0"
    >
      <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-parchment-faint transition-colors group-hover:text-ember-400">
        {label}
      </div>
      {price !== null ? (
        <>
          <PriceFlash value={price} className="font-mono text-[13px] tabular-nums text-parchment">
            <AnimatedNumber value={price} format={(value) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })} />
          </PriceFlash>
          {changePct !== null && (
            <span className={`font-mono text-[11px] tabular-nums hidden md:inline ${
              isUp ? 'text-bull' : 'text-bear'
            }`}>
              {isUp ? '▲' : '▼'}{Math.abs(changePct).toFixed(2)}%
            </span>
          )}
          {realtimeEnabled && (
            <span className={`h-1 w-1 rounded-full hidden lg:block ${
              connected ? 'bg-bull animate-pulse' : 'bg-parchment-faint'
            }`} />
          )}
        </>
      ) : (
        <span className="font-mono text-[11px] text-parchment-faint animate-shimmer">
          ──
        </span>
      )}
    </Link>
  )
}

export default function Navbar({ onMenuToggle, onSearch }) {
  const [lastRefresh, setLastRefresh] = useState(null)
  const [quotes, setQuotes] = useState({})

  useEffect(() => {
    let active = true
    const refresh = () => {
      if (document.hidden) return   // no requests from tabs nobody is looking at
      marketApi.getQuotes(['BTC', 'GOLD', 'TSLA', 'ETH'])
        .then(r => {
          if (!active || !r.data?.length) return
          setQuotes(prev => ({ ...prev, ...Object.fromEntries(r.data.map(q => [q.asset, q])) }))
          setLastRefresh(new Date())
        })
        .catch(() => {})
    }
    refresh()
    const id = setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const issueDate = new Date().toLocaleDateString('en-GB', {
    weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
  }).toUpperCase()

  return (
    <header className="relative flex-shrink-0 border-b border-surface-border bg-surface-card/70 backdrop-blur-md">
      {/* Top meta strip */}
      <div className="hidden lg:flex items-center justify-between px-8 py-1.5 border-b border-surface-border/60 font-mono text-[9px] uppercase tracking-[0.22em] text-parchment-faint">
        <span>{issueDate}</span>
        <span className="flex items-center gap-2">
          <Radio className="w-2.5 h-2.5 text-bull animate-pulse" />
          Live · NYSE · NASDAQ · CME · BINANCE
        </span>
      </div>

      {/* Main nav row */}
      <div className="flex items-center justify-between px-4 sm:px-6 lg:px-8 h-14">
        <div className="flex items-center gap-5 min-w-0">
          <button
            onClick={onMenuToggle}
            aria-label="Open menu"
            className="lg:hidden p-1.5 text-parchment-muted hover:text-parchment transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-5 min-w-0 overflow-hidden">
            <PriceTicker asset="BTC"  label="BTC"  quote={quotes.BTC} />
            <div className="hidden sm:flex">
              <PriceTicker asset="GOLD" label="Au"  quote={quotes.GOLD} />
            </div>
            <div className="hidden md:flex">
              <PriceTicker asset="ETH"  label="ETH" quote={quotes.ETH} />
            </div>
            <div className="hidden xl:flex">
              <PriceTicker asset="TSLA" label="TSLA" quote={quotes.TSLA} />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-5">
        <button
          type="button" onClick={onSearch} aria-label="Search pages and assets" aria-keyshortcuts="Control+K"
          className="group flex items-center gap-2.5 border border-surface-border bg-surface-deep/50 px-3 py-1.5 text-xs text-parchment-muted transition-colors hover:border-ember-500/50 hover:text-parchment"
        >
          <Search className="h-3.5 w-3.5 transition-colors group-hover:text-ember-400" />
          <span className="hidden md:inline">Search</span>
          <kbd className="hidden border border-surface-border px-1.5 text-[10px] text-parchment-faint md:inline">Ctrl K</kbd>
        </button>
        <div className="hidden lg:flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.18em] text-parchment-muted">
          <Clock className="w-3 h-3" />
          <span className="hidden md:inline">Updated</span>
          <span className="text-parchment">
            {lastRefresh ? lastRefresh.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '──'}
          </span>
          <span className="h-1 w-1 rounded-full bg-bull animate-pulse" />
        </div>
        </div>
      </div>
    </header>
  )
}
