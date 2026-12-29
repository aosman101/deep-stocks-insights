import { motion } from 'motion/react'
import { useSeen } from '../../hooks/useSeen'
import { EASE } from '../../lib/motion'

/** A bar that grows to `value` percent, and glides when the value changes. */
export default function Meter({ value, color, className = '', barClassName = '', delay = 0, style }) {
  const share = Math.max(0, Math.min(100, Number(value) || 0)) / 100
  const [track, seen] = useSeen()
  return (
    <div ref={track} className={`overflow-hidden rounded-full ${className}`} aria-hidden="true">
      <motion.div
        className={`h-full w-full origin-left rounded-full ${barClassName}`}
        style={{ background: color, ...style }}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: seen ? share : 0 }}
        transition={{ duration: 0.8, ease: EASE, delay }}
      />
    </div>
  )
}
