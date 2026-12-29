import { motion } from 'motion/react'
import { useSeen } from '../../hooks/useSeen'
import { EASE } from '../../lib/motion'

/** A score from -1 to +1, drawn left or right of a centre line. `range` is the score that fills a side. */
export default function DivergingBar({ score, range = 1, className = 'h-2', delay = 0 }) {
  const share = Math.min(Math.abs(score) / range, 1)
  const up = score >= 0
  const [track, seen] = useSeen()
  return (
    <div ref={track} className={`relative overflow-hidden rounded-full bg-surface-deep ${className}`} aria-hidden="true">
      <motion.div
        className={`absolute inset-y-0 w-1/2 ${up ? 'left-1/2 origin-left bg-bull' : 'right-1/2 origin-right bg-bear'}`}
        initial={{ scaleX: 0 }} animate={{ scaleX: seen ? share : 0 }}
        transition={{ duration: 0.7, ease: EASE, delay }}
      />
      <div className="absolute inset-y-0 left-1/2 w-px bg-parchment-faint" />
    </div>
  )
}
