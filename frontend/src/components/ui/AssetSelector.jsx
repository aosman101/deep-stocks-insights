import { useState, useEffect, useRef } from 'react'
import { showLatest } from '../../lib/showLatest'
import { AnimatePresence, motion } from 'motion/react'
import { Search, ChevronDown, X } from 'lucide-react'
import { EASE } from '../../lib/motion'
import { scannerApi } from '../../services/api'

const FEATURED = [
  { symbol: 'BTC',  name: 'Bitcoin',    type: 'crypto' },
  { symbol: 'ETH',  name: 'Ethereum',   type: 'crypto' },
  { symbol: 'GOLD', name: 'Gold',       type: 'commodity' },
  { symbol: 'GAS',  name: 'Gasoline',   type: 'commodity' },
  { symbol: 'OIL',  name: 'Crude Oil',  type: 'commodity' },
  { symbol: 'DIESEL', name: 'Diesel',   type: 'commodity' },
  { symbol: 'TSLA', name: 'Tesla',      type: 'stock' },
  { symbol: 'AAPL', name: 'Apple',      type: 'stock' },
  { symbol: 'MSFT', name: 'Microsoft',  type: 'stock' },
]

export default function AssetSelector({ value, onChange, assetType = 'all', allowedSymbols = null }) {
  const [open, setOpen]       = useState(false)
  const [query, setQuery]     = useState('')
  const [assets, setAssets]   = useState(FEATURED)
  const [loading, setLoading] = useState(false)
  const [active, setActive]   = useState(0)
  const ref = useRef(null)
  const listRef = useRef(null)
  const allowedSet = allowedSymbols ? new Set(allowedSymbols.map(s => s.toUpperCase())) : null

  // Load full asset list from API
  useEffect(() => {
    setLoading(true)
    showLatest(
      scannerApi.getAssets(),
      (r) => {
        const all = [...(r.data.crypto ?? []), ...(r.data.stocks ?? [])]
        setAssets(all.length ? all : FEATURED)
        setLoading(false)
      },
      () => setAssets(FEATURED),
    ).finally(() => setLoading(false))
  }, [])

  // Close on outside click
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const filtered = assets.filter(a => {
    const matchAllowed = !allowedSet || allowedSet.has(a.symbol.toUpperCase())
    const matchType = assetType === 'all' || a.type === assetType
    const matchQuery = !query || a.symbol.toLowerCase().includes(query.toLowerCase()) ||
      a.name?.toLowerCase().includes(query.toLowerCase())
    return matchAllowed && matchType && matchQuery
  }).slice(0, 30)

  const selected = assets.find(a => a.symbol === value) ?? (value ? { symbol: value, name: value } : null)

  const choose = (asset) => {
    if (!asset) return
    onChange(asset.symbol)
    setOpen(false)
    setQuery('')
  }

  const onKeyDown = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step && filtered.length) {
      event.preventDefault()
      setActive((now) => (Math.min(now, filtered.length - 1) + step + filtered.length) % filtered.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(filtered[Math.min(active, filtered.length - 1)])
    } else if (event.key === 'Escape') {
      setOpen(false)
      ref.current?.querySelector('button')?.focus()
    }
  }

  useEffect(() => {
    if (open) listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [active, open])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => { setActive(Math.max(filtered.findIndex((item) => item.symbol === value), 0)); setOpen((was) => !was) }}
        className="flex min-w-[180px] items-center gap-2 rounded-lg border border-surface-border bg-surface-deep/60 px-3 py-2 text-sm text-parchment transition-colors hover:border-ember-500/50"
      >
        {selected ? (
          <span className="flex-1 truncate text-left font-mono font-medium">
            {selected.symbol}
            <span className="ml-2 font-sans text-xs font-normal text-parchment-muted">{selected.name !== selected.symbol && selected.name}</span>
          </span>
        ) : (
          <span className="flex-1 text-left text-parchment-muted">Select asset…</span>
        )}
        <ChevronDown className={`h-4 w-4 flex-shrink-0 text-parchment-muted transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22, ease: EASE }}
            className="absolute left-0 top-full z-50 mt-1 w-72 overflow-hidden rounded-xl border border-surface-ring bg-surface-card shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-surface-border px-3 py-2.5">
              <Search className="h-4 w-4 flex-shrink-0 text-ember-500" />
              <input
                autoFocus
                value={query}
                onKeyDown={onKeyDown}
                onChange={(event) => { setQuery(event.target.value); setActive(0) }}
                aria-label="Search assets"
                placeholder="Search symbol or name…"
                className="flex-1 bg-transparent text-sm text-parchment placeholder-parchment-faint outline-none focus-visible:outline-none"
              />
              {query && (
                <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>
                  <X className="h-3 w-3 text-parchment-muted" />
                </button>
              )}
            </div>

            <div ref={listRef} role="listbox" aria-label="Assets" className="max-h-64 overflow-y-auto py-1">
              {loading && <p className="px-4 py-3 text-xs text-parchment-muted">Loading assets…</p>}
              {!loading && filtered.length === 0 && <p className="px-4 py-3 text-xs text-parchment-muted">No assets found</p>}
              {filtered.map((item, index) => (
                <button
                  key={item.symbol}
                  type="button"
                  role="option"
                  aria-selected={item.symbol === value}
                  data-active={index === active}
                  onMouseMove={() => setActive(index)}
                  onClick={() => choose(item)}
                  className={`flex w-full items-center gap-3 border-l-2 px-4 py-2 text-sm transition-colors ${
                    index === active ? 'border-ember-500 bg-surface-hover' : 'border-transparent'
                  } ${item.symbol === value ? 'text-ember-400' : 'text-parchment'}`}
                >
                  <span className="w-14 text-left font-mono font-semibold">{item.symbol}</span>
                  <span className="flex-1 truncate text-left text-xs text-parchment-muted">{item.name}</span>
                  <span className="text-xs text-parchment-faint">{item.type}</span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
