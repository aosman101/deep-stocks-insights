export default function SignalBadge({ signal, size = 'md' }) {
  const map = {
    BUY:  'badge-buy',
    SELL: 'badge-sell',
    HOLD: 'badge-hold',
  }
  const sizeClass = size === 'sm' ? 'text-xs px-2 py-0.5' : 'text-sm px-3 py-1'
  const word = signal ?? 'HOLD'
  const cls = map[signal?.toUpperCase()] ?? 'badge-hold'
  return (
    <span className={`${cls} ${sizeClass} font-semibold inline-block`}>
      {word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()}
    </span>
  )
}
