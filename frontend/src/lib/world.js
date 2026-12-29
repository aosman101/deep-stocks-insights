/** Markets that world events usually reach first. */
export const WATCHED_MARKETS = ['OIL', 'GAS', 'GOLD', 'SPY', 'TLT', 'BTC']

const NAMES = {
  OIL: 'Crude oil', GAS: 'Gasoline', DIESEL: 'Diesel', GOLD: 'Gold', SPY: 'S&P 500', TLT: 'US bonds',
  BTC: 'Bitcoin', NVDA: 'Nvidia', QQQ: 'Nasdaq 100', BABA: 'Alibaba',
}
export const marketName = (symbol) => NAMES[symbol] ?? symbol

/** "just now", "3 hours ago" or "2 days ago". */
export function timeAgo(value, now = Date.now()) {
  const hours = Math.max(0, (now - new Date(value).getTime()) / 3_600_000)
  if (hours < 1) return hours < 0.1 ? 'just now' : `${Math.round(hours * 60)} minutes ago`
  const [count, unit] = hours < 24 ? [Math.round(hours), 'hour'] : [Math.round(hours / 24), 'day']
  return `${count} ${unit}${count === 1 ? '' : 's'} ago`
}
