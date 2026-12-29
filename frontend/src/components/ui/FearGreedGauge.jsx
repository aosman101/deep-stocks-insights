/** A half-circle gauge from 0 (extreme fear) to 100 (extreme greed). The needle sweeps to its value. */
import { useEffect, useRef, useState } from 'react'
import { animate, useReducedMotion } from 'motion/react'

const ZONES = [
  { label: 'Extreme Fear', color: '#ef4444', from: 0, to: 25 },
  { label: 'Fear', color: '#f97316', from: 25, to: 45 },
  { label: 'Neutral', color: '#eab308', from: 45, to: 55 },
  { label: 'Greed', color: '#84cc16', from: 55, to: 75 },
  { label: 'Extreme Greed', color: '#22c55e', from: 75, to: 100 },
]
const [CX, CY, R] = [100, 100, 74]

const point = (value, radius = R) => {
  const angle = Math.PI * (1 + value / 100)
  return [CX + radius * Math.cos(angle), CY + radius * Math.sin(angle)]
}
const arc = (from, to) => `M ${point(from).join(' ')} A ${R} ${R} 0 0 1 ${point(to).join(' ')}`
export const zoneFor = (value) => ZONES.find((zone) => value <= zone.to) ?? ZONES[ZONES.length - 1]

export default function FearGreedGauge({ value, classification, updated }) {
  const known = value != null && Number.isFinite(Number(value))
  const target = known ? Math.max(0, Math.min(100, Number(value))) : 0
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(0)
  const latest = useRef(0)
  const [hovered, setHovered] = useState(null)

  useEffect(() => {
    if (reduced) { latest.current = target; setShown(target); return undefined }
    const sweep = animate(latest.current, target, {
      type: 'spring', stiffness: 45, damping: 11,
      onUpdate: (now) => { latest.current = now; setShown(Math.max(0, Math.min(100, now))) },
    })
    return () => sweep.stop()
  }, [target, reduced])

  const zone = zoneFor(shown)
  const [tipX, tipY] = point(shown, R - 14)
  const label = hovered ? `${hovered.label}: ${hovered.from} to ${hovered.to}` : (classification ?? zoneFor(target).label)

  return (
    <div className="card flex flex-col items-center gap-2">
      <div className="flex w-full items-center justify-between">
        <p className="eyebrow">Fear &amp; Greed</p>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-parchment-faint">Crypto sentiment</p>
      </div>
      {known ? (
        <>
          <svg viewBox="0 0 200 112" className="mt-2 h-32 w-56" role="img" aria-label={`Fear and greed index: ${target} out of 100, ${classification ?? zoneFor(target).label}`}>
            {ZONES.map((item) => (
              <path
                key={item.label} d={arc(item.from + 0.6, item.to - 0.6)} fill="none" stroke={item.color} strokeWidth="13"
                strokeOpacity={hovered === item || (!hovered && item === zone) ? 0.95 : 0.25}
                className="cursor-help transition-[stroke-opacity] duration-300"
                onMouseEnter={() => setHovered(item)} onMouseLeave={() => setHovered(null)}
              />
            ))}
            <line x1={CX} y1={CY} x2={tipX} y2={tipY} stroke="#e4e4e7" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx={CX} cy={CY} r="5" fill="#e4e4e7" />
          </svg>
          <div className="-mt-1 text-center">
            <p className="font-display text-4xl font-light leading-none tabular-nums text-parchment">{Math.round(shown)}</p>
            <p className="mt-2 flex items-center justify-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-parchment-dim">
              <span className="h-2 w-2" style={{ background: (hovered ?? zoneFor(target)).color }} />{label}
            </p>
          </div>
        </>
      ) : (
        <p className="py-14 text-center text-sm text-parchment-muted">The index is unavailable right now.</p>
      )}
      {known && updated && (
        <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-parchment-faint">
          Updated · {new Date(/Z|[+-]\d\d:\d\d$/.test(updated) ? updated : `${updated}Z`).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </p>
      )}
    </div>
  )
}
