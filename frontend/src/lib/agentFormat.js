/** Number and date wording shared by the Agent Desk. */
const isNumber = (value) => typeof value === 'number' && !Number.isNaN(value)

export function formatMoney(value) {
  if (!isNumber(value)) return '—'
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: Math.abs(value) >= 1000 ? 0 : 2 })
}

export const formatPercent = (value, digits = 1) => (isNumber(value) ? `${value.toFixed(digits)}%` : '—')

export function formatConfidence(value, digits = 0) {
  if (!isNumber(value)) return '—'
  return `${(value <= 1 ? value * 100 : value).toFixed(digits)}%`
}

export const formatMultiplier = (value) => `${(isNumber(value) ? value : 1).toFixed(2)}x`

export function formatDate(value) {
  const date = new Date(value ?? NaN)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
