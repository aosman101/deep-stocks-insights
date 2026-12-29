/** Every built-in asset's direction test results, from the weekly run. */
import { useEffect, useState } from 'react'
import { ListChecks, Play, Search } from 'lucide-react'
import { directionApi } from '../../services/api'
import { Reveal } from '../motion/Reveal'
import SegmentedControl from '../ui/SegmentedControl'
import { CheckBadge } from './DirectionChecks'

const MODELS = [['next_day', 'Next-day guess'], ['trend', 'Trend (next month)']]

const SORTS = [{ value: 'name', label: 'A to Z' }, { value: 'edge', label: 'Closest to passing' }]

/** How far the asset's best model is ahead of plain guessing, in points. */
export function bestEdge(models) {
  const edges = MODELS.map(([key]) => models[key]).filter((check) => check?.accuracy_pct != null).map((check) => check.accuracy_pct - check.baseline_pct)
  return edges.length ? Math.max(...edges) : -Infinity
}

function Score({ check }) {
  return (
    <td className="py-2 pr-4 align-top">
      <CheckBadge check={check} />
      {check?.accuracy_pct != null && (
        <span className="block font-mono text-xs text-gray-400">
          {check.accuracy_pct}% vs {check.baseline_pct}% · {check.tests} tests
        </span>
      )}
    </td>
  )
}

export default function DirectionCheckTable({ highlight, isAdmin }) {
  const [checks, setChecks] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('name')

  useEffect(() => {
    directionApi.getChecks().then(
      (res) => setChecks(res.data),
      () => setError('The test results are unavailable right now.'),
    )
  }, [])

  const runNow = async () => {
    try {
      const res = await directionApi.runChecks()
      setNotice(res.data.message)
    } catch {
      setNotice('Could not start the tests.')
    }
  }

  const rows = Object.entries(checks?.assets ?? {})
  const passes = rows.reduce((total, [, models]) => total + MODELS.filter(([key]) => models[key]?.passed).length, 0)

  const shown = rows
    .filter(([asset]) => asset.toLowerCase().includes(query.trim().toLowerCase()))
    .sort(([nameA, a], [nameB, b]) => (sort === 'edge' ? bestEdge(b) - bestEdge(a) : 0) || nameA.localeCompare(nameB))

  return (
    <Reveal className="card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <ListChecks className="h-5 w-5 text-accent-blue" />
            Direction tests for every asset
          </h2>
          <p className="mt-1 text-sm text-gray-400">
            Each model must beat always guessing the more common direction on prices it never saw, by more
            than luck would explain (under a 1% chance), and still beat it over the most recent half of the test.
          </p>
        </div>
        {isAdmin && (
          <button type="button" className="btn-ghost" onClick={runNow}>
            <Play className="h-4 w-4" /> Run tests now
          </button>
        )}
      </div>

      {notice && <p className="text-sm text-gray-300">{notice}</p>}
      {error && <p className="text-sm text-red-300">{error}</p>}
      {checks && !rows.length && <p className="text-sm text-gray-400">{checks.message}</p>}

      {rows.length > 0 && (
        <>
          <p className="text-sm text-gray-300">
            {passes} of {rows.length * MODELS.length} model and asset pairs passed. Tested{' '}
            {new Date(checks.checked_at + 'Z').toLocaleString()} in {checks.seconds} seconds.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="relative">
              <span className="sr-only">Find an asset</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-parchment-faint" />
              <input className="input w-52 py-2 pl-9" placeholder="Find an asset" value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <SegmentedControl size="sm" label="Sort" options={SORTS} value={sort} onChange={setSort} />
          </div>
          <div className="max-h-[32rem] overflow-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Direction test results by asset</caption>
              <thead className="sticky top-0 z-10 bg-surface-card">
                <tr className="text-left text-xs text-gray-400">
                  <th className="py-2 pr-4 font-normal">Asset</th>
                  {MODELS.map(([key, label]) => <th key={key} className="py-2 pr-4 font-normal">{label}</th>)}
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={3} className="py-6 text-center text-parchment-muted">No asset matches “{query}”.</td></tr>}
                {shown.map(([asset, models]) => (
                  <tr key={asset} className={`border-t border-surface-border transition-colors hover:bg-surface-hover/60 ${asset === highlight ? 'bg-accent-blue/10' : ''}`}>
                    <th scope="row" className="py-2 pr-4 text-left align-top font-medium text-white">{asset}</th>
                    {MODELS.map(([key]) => <Score key={key} check={models[key]} />)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Reveal>
  )
}
