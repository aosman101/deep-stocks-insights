import { useId } from 'react'
import { motion } from 'motion/react'
import { SPRING } from '../../lib/motion'

/**
 * A row of choices with a highlight that slides to the chosen one.
 * `options` holds values, or { value, label, tone } objects.
 */
export default function SegmentedControl({ options, value, onChange, label, className = '', size = 'md', variant = 'box' }) {
  const id = useId()
  const padding = { sm: 'px-2.5 py-1', lg: 'px-5 py-2 text-sm' }[size] ?? 'px-3 py-1.5'
  const underline = variant === 'underline'
  return (
    <div
      role="group"
      aria-label={label}
      className={`${underline ? 'flex' : 'inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-surface-border bg-surface-deep/60 p-1'} ${className}`}
    >
      {options.map((option) => {
        const item = typeof option === 'object' ? option : { value: option, label: option }
        const active = item.value === value
        const activeText = item.tone ?? (underline ? 'text-parchment' : 'text-ember-300')
        return (
          <button
            key={String(item.value)}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.value)}
            className={`relative rounded-md text-xs font-medium transition-colors duration-200 ${underline ? 'px-4 py-3 text-sm' : padding} ${
              active ? activeText : 'text-parchment-muted hover:text-parchment'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`segment-${id}`}
                transition={SPRING}
                className={underline ? 'absolute inset-x-0 -bottom-px h-0.5 bg-ember-500' : 'absolute inset-0 rounded-md border border-ember-500/40 bg-ember-500/20'}
              />
            )}
            <span className="relative whitespace-nowrap">{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
