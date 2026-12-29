import { useId } from 'react'

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))

/** A number box with a slider under it. The box also takes values beyond the slider's end. */
export default function SliderField({ label, value, onChange, min = 0, max = 100, step = 1, prefix, suffix, inputMax }) {
  const id = useId()
  const number = Number(value) || 0
  const top = Math.max(max, min + step)
  const filled = ((clamp(number, min, top) - min) / (top - min)) * 100
  return (
    <div className="space-y-2">
      <div className="flex items-end justify-between gap-3">
        <label htmlFor={id} className="text-xs text-parchment-muted">{label}</label>
        <div className="flex items-center gap-1 font-mono text-xs text-parchment-muted">
          {prefix}
          <input
            id={id} type="number" min="0" max={inputMax} step="any" value={value}
            onChange={(event) => onChange(event.target.value)}
            className="input w-24 px-2 py-1 text-right"
          />
          {suffix}
        </div>
      </div>
      <input
        type="range" aria-label={`${label} slider`} min={min} max={top} step={step}
        value={clamp(number, min, top)}
        onChange={(event) => onChange(event.target.value)}
        className="slider" style={{ '--filled': `${filled}%` }}
      />
    </div>
  )
}
