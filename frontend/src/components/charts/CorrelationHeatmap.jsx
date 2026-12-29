/**
 * An N×N correlation grid. Takes `matrix`: { labels: string[], values: number[][] }.
 * Pointing at a cell lights up its row and column and explains the number.
 */
import { useState } from 'react'

function explain(value) {
  if (value == null) return 'there is not enough data to compare them'
  const size = Math.abs(value)
  if (size < 0.2) return 'they move almost independently'
  const strength = size > 0.7 ? 'strongly' : size > 0.4 ? 'moderately' : 'weakly'
  return `they ${strength} move ${value > 0 ? 'together' : 'in opposite directions'}`
}

const cellColor = (value) => {
  if (value == null) return '#141a2e'
  const strength = Math.abs(value) * 0.7 + 0.04
  return value >= 0 ? `rgba(77, 130, 236, ${strength})` : `rgba(214, 125, 62, ${strength})`
}

export default function CorrelationHeatmap({ matrix }) {
  const [at, setAt] = useState(null)   // [row, column]
  if (!matrix?.labels?.length) {
    return <div className="flex h-40 items-center justify-center text-sm text-parchment-muted">No correlation data available</div>
  }

  const { labels } = matrix
  const values = matrix.values.map((row) => row.map((value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)))
  const lit = (row, column) => !at || at[0] === row || at[1] === column

  return (
    <div>
      <p className="mb-3 min-h-5 text-sm text-parchment-muted" aria-live="polite">
        {at && at[0] !== at[1] ? (
          <>
            <span className="font-mono text-parchment">{labels[at[0]]}</span> and{' '}
            <span className="font-mono text-parchment">{labels[at[1]]}</span>: {explain(values[at[0]][at[1]])}.
          </>
        ) : 'Point at a square to compare two measures.'}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0.5 text-xs" onMouseLeave={() => setAt(null)}>
          <thead>
            <tr>
              <th className="w-16" />
              {labels.map((label, column) => (
                <th key={label} scope="col" className={`w-14 px-1 py-1 text-center font-medium transition-colors ${at?.[1] === column ? 'text-ember-400' : 'text-parchment-muted'}`}>
                  <span className="block truncate">{label}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {values.map((row, rowIndex) => (
              <tr key={labels[rowIndex]}>
                <th scope="row" className={`whitespace-nowrap py-0.5 pr-2 text-right font-medium transition-colors ${at?.[0] === rowIndex ? 'text-ember-400' : 'text-parchment-muted'}`}>
                  {labels[rowIndex]}
                </th>
                {row.map((value, column) => (
                  <td
                    key={labels[column]}
                    tabIndex={0}
                    onMouseEnter={() => setAt([rowIndex, column])}
                    onFocus={() => setAt([rowIndex, column])}
                    onBlur={() => setAt(null)}
                    className="h-9 w-12 text-center font-mono text-parchment transition-opacity duration-200"
                    style={{ backgroundColor: cellColor(value), opacity: lit(rowIndex, column) ? 1 : 0.35 }}
                  >
                    {value == null ? '—' : value.toFixed(2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center gap-3 text-xs text-parchment-muted">
        <span>−1 opposite</span>
        <span className="h-2 w-40" style={{ background: 'linear-gradient(90deg, #9d6136, #1f2742, #3f69bb)' }} />
        <span>+1 together</span>
      </div>
    </div>
  )
}
