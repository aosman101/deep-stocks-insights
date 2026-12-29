/** Colours and helpers shared by every chart. The line colours were checked for colour-blind readers. */
export const CHART = {
  grid: '#26304f',
  axis: '#a0a9c8',
  ink: '#e8ebf7',
  quiet: '#7f89ab',
  up: '#34d399',
  down: '#f87171',
  brand: '#6ea0ff',
  blue: '#3987e5',
  amber: '#c98500',
  pink: '#d55181',
  surface: '#141a2e',
}

export const axisProps = { tick: { fill: CHART.axis, fontSize: 10 }, tickLine: false, axisLine: false }

export const formatAxisPrice = (value) =>
  value === 0 ? '$0' : Math.abs(value) >= 1000 ? `$${(value / 1000).toFixed(1)}k` : `$${value.toFixed(Math.abs(value) < 10 ? 3 : 0)}`

export const formatChartPrice = (value) =>
  value == null ? '—' : Number(value).toLocaleString('en-US', { maximumFractionDigits: Math.abs(value) < 10 ? 4 : 2 })

export const formatCompact = (value) => Number(value).toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 })

/** Day labels, with the year added when the chart covers more than about ten months. */
export function dayFormatter(first, last) {
  const long = new Date(last) - new Date(first) > 300 * 86_400_000
  const options = long ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }
  return (day) => (day ? new Date(day).toLocaleDateString('en-GB', options) : '')
}

export const MIN_POINTS = 10

/** Keeps a zoom window in order, at least MIN_POINTS wide and inside the data. */
export function clampWindow(start, end, length) {
  if (length <= MIN_POINTS) return [0, Math.max(length - 1, 0)]
  let [low, high] = start <= end ? [start, end] : [end, start]
  const missing = MIN_POINTS - (high - low + 1)
  if (missing > 0) {
    low -= Math.floor(missing / 2)
    high = low + MIN_POINTS - 1
  }
  if (low < 0) { high -= low; low = 0 }
  if (high > length - 1) { low -= high - (length - 1); high = length - 1 }
  return [Math.max(Math.round(low), 0), Math.round(high)]
}
