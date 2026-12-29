export default function StatCard({ title, value, sub, trend, icon: Icon, accent = false }) {
  const isUp = trend === 'up'
  const isDown = trend === 'down'
  return (
    <div className={`card-hover flex h-full flex-col justify-between gap-3 ${accent ? '!border-ember-500/40' : ''}`}>
      <div className="flex items-center justify-between">
        <span className="eyebrow">{title}</span>
        {Icon && <Icon className="h-4 w-4 text-parchment-faint" aria-hidden="true" />}
      </div>
      <div>
        <div className="font-display font-semibold text-2xl leading-none text-parchment">{value ?? '—'}</div>
        {sub && (
          <p className={`mt-1.5 text-sm ${isUp ? 'stat-up' : isDown ? 'stat-down' : 'text-parchment-muted'}`}>
            {isUp ? '▲ ' : isDown ? '▼ ' : ''}{sub}
          </p>
        )}
      </div>
    </div>
  )
}
