import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ExternalLink, Globe, Newspaper } from 'lucide-react'
import { geopoliticsApi, volatilityApi } from '../services/api'
import LoadingSpinner from '../components/ui/LoadingSpinner'
import TrendLine from '../components/charts/TrendLine'

const WATCHED = ['OIL', 'GAS', 'GOLD', 'SPY', 'TLT', 'BTC']

const formatTime = (value) =>
  new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function WorldPage() {
  const [topic, setTopic] = useState('')
  const [world, setWorld] = useState(null)
  const [markets, setMarkets] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    geopoliticsApi.getOverview(topic || undefined).then(
      (res) => { if (current) { setWorld(res.data); setError('') } },
      () => { if (current) setError('World news could not be loaded. Refresh the page to try again.') },
    )
    return () => { current = false }
  }, [topic])

  useEffect(() => {
    volatilityApi.rank(WATCHED).then((res) => setMarkets(res.data.assets), () => setMarkets([]))
  }, [])

  if (error && !world) return <div className="card text-sm text-red-300">{error}</div>
  if (!world) return <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>

  const index = world.risk_index

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <Globe className="h-5 w-5 text-accent-blue" />
          World &amp; Geopolitics
        </h1>
        <p className="mt-0.5 text-sm text-gray-400">World tension, the headlines behind it, and the markets people watch for it.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="card space-y-3">
          <h2 className="text-lg font-semibold text-white">Geopolitical risk</h2>
          {index ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <p className="text-3xl font-bold text-white">{Math.round(index.week_average)}</p>
                <p className="text-sm text-gray-300">
                  <span className="capitalize">{index.level}</span> and {index.trend}. Higher than {Math.round(index.percentile_10y)}% of the last 10 years.
                </p>
              </div>
              <TrendLine
                data={index.history}
                dataKey="value"
                name="7-day average"
                format={(value) => Math.round(value)}
                reference={100}
                referenceLabel="1985–2019 average"
              />
              <p className="text-xs text-gray-400">
                {index.about} Data to {index.as_of}.{' '}
                <a href={index.source_url} target="_blank" rel="noreferrer" className="text-accent-blue hover:underline">{index.source}</a>
              </p>
            </>
          ) : (
            <p className="text-sm text-gray-400">The risk index is unavailable right now. It is tried again every 10 minutes.</p>
          )}
        </div>

        <div className="card space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Activity className="h-5 w-5 text-accent-blue" />
            Markets to watch
          </h2>
          <p className="text-xs text-gray-400">Likely size of the next day&apos;s move, compared with each market&apos;s usual day.</p>
          {markets === null && <LoadingSpinner />}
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
                  <tr key={row.asset} className="border-b border-surface-border/50">
                    <td className="py-2">
                      <Link to={`/predict?asset=${row.asset}`} className="font-medium text-white hover:underline">{row.name}</Link>
                    </td>
                    <td className="py-2 text-right font-mono text-gray-200">±{row.horizons[0].expected_move_pct.toFixed(1)}%</td>
                    <td className="py-2 text-right font-mono text-gray-200">{row.versus_usual}×</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Newspaper className="h-5 w-5 text-accent-blue" />
            Headlines
          </h2>
          <div className="flex flex-wrap gap-2">
            {['', ...world.topics].map((name) => (
              <button
                key={name || 'all'}
                type="button"
                aria-pressed={topic === name}
                onClick={() => setTopic(name)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${topic === name ? 'bg-accent-blue/20 text-white' : 'bg-surface-hover text-gray-400 hover:text-white'}`}
              >
                {name || 'All'}
              </button>
            ))}
          </div>
        </div>
        {error && <p className="text-sm text-red-300">{error}</p>}
        {world.headlines.length === 0 && <p className="text-sm text-gray-400">No matching headlines right now.</p>}
        <ul className="divide-y divide-surface-border/50">
          {world.headlines.map((item) => (
            <li key={item.url} className="py-3">
              <a href={item.url} target="_blank" rel="noreferrer" className="text-sm font-medium text-white hover:underline">
                {item.title} <ExternalLink className="inline h-3 w-3 text-gray-400" />
              </a>
              <p className="mt-1 text-xs text-gray-400">
                {item.source} · {formatTime(item.published_at)} · {item.topics.join(', ')}
                {item.markets_to_watch.length > 0 && ` · Often watched: ${item.markets_to_watch.join(', ')}`}
              </p>
            </li>
          ))}
        </ul>
        {world.unavailable.length > 0 && (
          <p className="text-xs text-gray-400">Not available right now: {world.unavailable.join(', ')}.</p>
        )}
        <p className="text-xs text-gray-400">Topics are matched by keyword, so some will be wrong. Headlines are not trading signals.</p>
      </div>
    </div>
  )
}
