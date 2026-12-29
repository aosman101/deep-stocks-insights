import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Activity, ExternalLink, Globe, Newspaper, Search } from 'lucide-react'
import { geopoliticsApi, volatilityApi } from '../services/api'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import Meter from '../components/motion/Meter'
import { Reveal } from '../components/motion/Reveal'
import PageHeader from '../components/ui/PageHeader'
import SegmentedControl from '../components/ui/SegmentedControl'
import { PageSkeleton, Skeleton } from '../components/ui/Skeleton'
import { SPRING } from '../lib/motion'
import TrendLine from '../components/charts/TrendLine'

const WATCHED = ['OIL', 'GAS', 'GOLD', 'SPY', 'TLT', 'BTC']

const formatTime = (value) =>
  new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function WorldPage() {
  const [topic, setTopic] = useState('')
  const [world, setWorld] = useState(null)
  const [markets, setMarkets] = useState(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [switching, setSwitching] = useState(false)

  useEffect(() => {
    let current = true
    setSwitching(true)
    geopoliticsApi.getOverview(topic || undefined).then(
      (res) => { if (current) { setWorld(res.data); setError('') } },
      () => { if (current) setError('World news could not be loaded. Refresh the page to try again.') },
    ).finally(() => { if (current) setSwitching(false) })
    return () => { current = false }
  }, [topic])

  useEffect(() => {
    volatilityApi.rank(WATCHED).then((res) => setMarkets(res.data.assets), () => setMarkets([]))
  }, [])

  if (error && !world) return <div className="card text-sm text-red-300">{error}</div>
  if (!world) return <PageSkeleton />

  const index = world.risk_index
  const words = query.trim().toLowerCase()
  const headlines = world.headlines.filter((item) => !words || `${item.title} ${item.source} ${item.topics.join(' ')}`.toLowerCase().includes(words))

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="World news and markets"
        description="Global tension today, the latest headlines, and how far the markets people watch could move."
      />

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Reveal className="card space-y-4">
          <h2 className="text-lg font-semibold text-white">Geopolitical risk</h2>
          {index ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <p className="font-display text-6xl font-semibold leading-none text-white"><AnimatedNumber value={index.week_average} from={0} duration={1.2} /></p>
                <p className="text-sm text-gray-300">
                  <span className="capitalize">{index.level}</span> and {index.trend}. Higher than {Math.round(index.percentile_10y)}% of the last 10 years.
                </p>
              </div>
              <div>
                <div className="relative">
                  <Meter value={index.percentile_10y} className="h-2 bg-surface-hover" style={{ background: 'linear-gradient(90deg, #6ea0ff, #b597f2 40%, #f29fb0 70%, #f9c27a)' }} />
                  {[25, 50, 75].map((mark) => <span key={mark} className="absolute inset-y-0 w-px bg-surface-card" style={{ left: `${mark}%` }} />)}
                </div>
                <p className="mt-1.5 flex justify-between text-xs text-gray-400"><span>Calmest day in 10 years</span><span>Tensest</span></p>
              </div>
              <TrendLine
                data={index.history}
                dataKey="value"
                name="7-day average"
                format={(value) => Math.round(value)}
                reference={100}
              />
              <p className="text-xs text-gray-400">
                {index.about} The dashed line marks it. Data to {index.as_of}.{' '}
                <a href={index.source_url} target="_blank" rel="noreferrer" className="text-accent-blue hover:underline">{index.source}</a>
              </p>
            </>
          ) : (
            <p className="text-sm text-gray-400">The risk index is unavailable right now. It is tried again every 10 minutes.</p>
          )}
        </Reveal>

        <Reveal delay={0.08} className="card space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Activity className="h-5 w-5 text-accent-blue" />
            Markets to watch
          </h2>
          <p className="text-xs text-gray-400">Likely size of the next day&apos;s move, compared with each market&apos;s usual day.</p>
          {markets === null && WATCHED.map((asset) => <Skeleton key={asset} className="h-9" />)}
          {markets?.length === 0 && <p className="text-sm text-gray-400">Market data is unavailable right now.</p>}
          {markets?.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-surface-border text-xs text-gray-400">
                  <th className="py-2 text-left font-medium">Market</th>
                  <th className="py-2 text-right font-medium">Move</th>
                  <th className="py-2 text-right font-medium">Vs usual</th>
                </tr>
              </thead>
              <tbody>
                {markets.map((row) => (
                  <tr key={row.asset} className="group border-b border-surface-border/50 transition-colors hover:bg-surface-hover/50">
                    <td className="py-2">
                      <Link to={`/predict?asset=${row.asset}`} className="font-medium text-white transition-colors group-hover:text-ember-400">{row.name}</Link>
                    </td>
                    <td className="py-2 text-right font-mono text-gray-200">±{row.horizons[0].expected_move_pct.toFixed(1)}%</td>
                    <td className="py-2 pl-4">
                      <div className="flex items-center justify-end gap-2 font-mono text-gray-200">
                        <Meter value={(row.versus_usual / Math.max(...markets.map((market) => market.versus_usual))) * 100} className="h-1.5 w-14 bg-surface-hover" barClassName="bg-ember-500" />
                        {row.versus_usual}×
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Reveal>
      </div>

      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Newspaper className="h-5 w-5 text-accent-blue" />
            Headlines
          </h2>
          <label className="relative">
            <span className="sr-only">Search the headlines</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-parchment-faint" />
            <input className="input w-56 py-2 pl-9" placeholder="Search the headlines" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        </div>
        <SegmentedControl
          size="sm" label="Topic" value={topic} onChange={setTopic}
          options={[{ value: '', label: 'All' }, ...world.topics.map((name) => ({ value: name, label: name }))]}
        />
        {error && <p className="text-sm text-red-300">{error}</p>}
        {headlines.length === 0 && <p className="text-sm text-gray-400">No matching headlines right now.</p>}
        <ul className={`divide-y divide-surface-border/50 transition-opacity duration-200 ${switching ? 'opacity-40' : ''}`} aria-busy={switching}>
          <AnimatePresence initial={false} mode="popLayout">
            {headlines.map((item) => (
              <motion.li
                key={item.url} layout="position" transition={SPRING}
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
                className="group relative -mx-3 px-3 py-3 transition-colors hover:bg-surface-hover/50"
              >
                <a href={item.url} target="_blank" rel="noreferrer" className="text-sm font-medium text-white transition-colors after:absolute after:inset-0 group-hover:text-ember-300">
                  {item.title} <ExternalLink className="inline h-3 w-3 text-gray-400" />
                </a>
                <p className="mt-1 text-xs text-gray-400">
                  {item.source} · {formatTime(item.published_at)} · {item.topics.join(', ')}
                  {item.markets_to_watch.length > 0 && ` · Often watched: ${item.markets_to_watch.join(', ')}`}
                </p>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        {world.unavailable.length > 0 && (
          <p className="text-xs text-gray-400">Not available right now: {world.unavailable.join(', ')}.</p>
        )}
        <p className="text-xs text-gray-400">Topics are matched by keyword, so some will be wrong. Headlines are not trading signals.</p>
      </div>
    </div>
  )
}
