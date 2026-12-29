import { CHART } from '../../lib/chart'

export function TooltipBox({ title, children }) {
  return (
    <div className="border border-surface-ring bg-surface-card/95 px-3 py-2 text-xs shadow-2xl backdrop-blur">
      {title && <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-parchment-muted">{title}</p>}
      <div className="space-y-1">{children}</div>
    </div>
  )
}

export function TooltipRow({ color, label, value }) {
  return (
    <p className="flex items-center justify-between gap-5">
      <span className="flex items-center gap-2 text-parchment-muted">
        {color && <span className="h-0.5 w-3" style={{ background: color }} />}
        {label}
      </span>
      <span className="font-mono text-parchment">{value}</span>
    </p>
  )
}

/** Series names in plain ink with a coloured mark beside them. */
export function ChartLegend({ items, className = '' }) {
  return (
    <ul className={`flex flex-wrap gap-x-5 gap-y-1 text-xs text-parchment-muted ${className}`}>
      {items.map(({ label, color, dashed, block }) => (
        <li key={label} className="flex items-center gap-2">
          {block
            ? <span className="h-2.5 w-2.5" style={{ background: color }} />
            : <span className="w-4 border-t-2" style={{ borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }} />}
          {label}
        </li>
      ))}
    </ul>
  )
}

export const crosshair = { stroke: CHART.quiet, strokeWidth: 1, strokeDasharray: '3 3' }
