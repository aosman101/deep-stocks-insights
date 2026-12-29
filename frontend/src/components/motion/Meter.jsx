import { motion } from 'motion/react'
import { EASE } from '../../lib/motion'

/** A bar that grows to `value` percent, and glides when the value changes. */
export default function Meter({ value, color, className = '', barClassName = '', delay = 0, style }) {
  const share = Math.max(0, Math.min(100, Number(value) || 0)) / 100
  return (
    <div className={`overflow-hidden ${className}`} aria-hidden="true">
      <motion.div
        className={`h-full w-full origin-left ${barClassName}`}
        style={{ background: color, ...style }}
        initial={{ scaleX: 0 }}
        whileInView={{ scaleX: share }}
        viewport={{ once: true }}
        transition={{ duration: 0.8, ease: EASE, delay }}
      />
    </div>
  )
}
