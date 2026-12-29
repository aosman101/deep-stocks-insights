/** Quick search (Ctrl+K): jump to any page, or to any asset's forecast or chart. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { CornerDownLeft, LineChart, Search, TrendingUp } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { scannerApi } from '../../services/api'
import { ADMIN_ITEM, NAV_ITEMS, PROFILE_ITEM } from '../../lib/siteMap'
import { EASE, SPRING } from '../../lib/motion'
import { useDialogKeys } from '../ui/Modal'

const MAX_ASSETS = 8

/** Pages first, then assets. An exact symbol ("BTC") outranks everything. */
export function searchSite(query, pages, assets) {
  const text = query.trim().toLowerCase()
  const pageItems = pages
    .filter((page) => !text || `${page.label} ${page.hint}`.toLowerCase().includes(text))
    .map((page) => ({ id: page.to, group: 'Pages', label: page.label, hint: page.hint, icon: page.icon, to: page.to }))
  if (!text) return pageItems

  const rank = (asset) => {
    const symbol = asset.symbol.toLowerCase()
    if (symbol === text) return 0
    if (symbol.startsWith(text)) return 1
    return asset.name?.toLowerCase().includes(text) || symbol.includes(text) ? 2 : 9
  }
  const matches = assets
    .map((asset) => ({ asset, score: rank(asset) }))
    .filter((match) => match.score < 9)
    .sort((a, b) => a.score - b.score)
    .slice(0, MAX_ASSETS)
  const assetItems = matches.flatMap(({ asset, score }, index) => {
    const name = asset.name && asset.name !== asset.symbol ? asset.name : asset.type ?? ''
    const items = [{ id: `predict-${asset.symbol}`, group: 'Assets', label: asset.symbol, hint: `${name} · forecast`, icon: TrendingUp, to: `/markets?asset=${asset.symbol}` }]
    if (index === 0 || score === 0) {
      items.push({ id: `chart-${asset.symbol}`, group: 'Assets', label: asset.symbol, hint: `${name} · chart`, icon: LineChart, to: `/markets?asset=${asset.symbol}&view=chart` })
    }
    return items
  })
  return matches[0]?.score === 0 ? [...assetItems, ...pageItems] : [...pageItems, ...assetItems]
}

export default function CommandPalette({ open, onClose }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [assets, setAssets] = useState([])
  const box = useRef(null)
  const list = useRef(null)
  useDialogKeys(open, onClose, box)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActive(0)
    scannerApi.getAssets().then(
      (res) => setAssets([...(res.data.crypto ?? []), ...(res.data.stocks ?? [])]),
      () => {},   // pages can still be searched
    )
  }, [open])

  const pages = useMemo(
    () => [...NAV_ITEMS, PROFILE_ITEM, ...(user?.role === 'admin' ? [ADMIN_ITEM] : [])],
    [user?.role],
  )
  const results = useMemo(() => searchSite(query, pages, assets), [query, pages, assets])
  const current = Math.min(active, results.length - 1)

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [current, results])

  const go = (item) => {
    if (!item) return
    onClose()
    navigate(item.to)
  }

  const onKeyDown = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step && results.length) {
      event.preventDefault()
      setActive((current + step + results.length) % results.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      go(results[current])
    }
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[95] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-sm"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE }}
          onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
        >
          <motion.div
            ref={box} role="dialog" aria-modal="true" aria-label="Quick search"
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-surface-ring bg-surface-card shadow-2xl"
            initial={{ opacity: 0, y: -14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: SPRING }}
            exit={{ opacity: 0, y: -8, transition: { duration: 0.12 } }}
          >
            <div className="flex items-center gap-3 border-b border-surface-border px-4">
              <Search className="h-4 w-4 flex-shrink-0 text-ember-500" aria-hidden="true" />
              <input
                autoFocus value={query} onKeyDown={onKeyDown}
                onChange={(event) => { setQuery(event.target.value); setActive(0) }}
                placeholder="Go to a page or an asset, such as Bitcoin or TSLA"
                role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
                aria-label="Search pages and assets"
                aria-activedescendant={results[current] ? `palette-${results[current].id}` : undefined}
                className="w-full bg-transparent py-4 text-sm text-parchment placeholder-parchment-faint outline-none focus-visible:outline-none"
              />
              <kbd className="rounded border border-surface-border px-1.5 py-0.5 text-[10px] text-parchment-faint">Esc</kbd>
            </div>
            <ul id="palette-list" ref={list} role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto py-2">
              {results.length === 0 && <li className="px-4 py-8 text-center text-sm text-parchment-muted">Nothing matches “{query}”.</li>}
              {results.map((item, index) => {
                const Icon = item.icon
                const selected = index === current
                return (
                  <li key={item.id} role="presentation">
                    {item.group !== results[index - 1]?.group && <p className="eyebrow px-4 pb-1.5 pt-3" aria-hidden="true">{item.group}</p>}
                    <div
                      id={`palette-${item.id}`} role="option" aria-selected={selected}
                      onClick={() => go(item)} onMouseMove={() => setActive(index)}
                      className="relative flex cursor-pointer items-center gap-3 px-4 py-2.5"
                    >
                      {selected && (
                        <motion.span layoutId="palette-active" transition={SPRING} className="absolute inset-0 border-l-2 border-ember-500 bg-ember-500/10" />
                      )}
                      <Icon className={`relative h-4 w-4 flex-shrink-0 ${selected ? 'text-ember-400' : 'text-parchment-muted'}`} aria-hidden="true" />
                      <span className="relative text-sm font-medium text-parchment">{item.label}</span>
                      <span className="relative min-w-0 flex-1 truncate text-xs text-parchment-muted">{item.hint}</span>
                      {selected && <CornerDownLeft className="relative h-3.5 w-3.5 text-parchment-faint" aria-hidden="true" />}
                    </div>
                  </li>
                )
              })}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
