import { useEffect, useRef } from 'react'
import { animate, useReducedMotion } from 'motion/react'
import { EASE } from '../../lib/motion'

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const plain = (value) => Math.round(value).toLocaleString('en-US')

/**
 * Rolls from the old value to the new one. `from` sets where the first roll starts; leave it
 * out for prices, so a wrong price is never on screen while the page opens.
 * Writes straight to the page rather than through React, so many can run at once.
 */
export default function AnimatedNumber({ value, format = plain, from, duration = 0.8, className = '', fallback = '—' }) {
  const node = useRef(null)
  const shown = useRef(isNumber(from) ? from : null)
  const formatter = useRef(format)
  formatter.current = format
  const reduced = useReducedMotion()
  const target = isNumber(value) ? format(value) : fallback
  const firstText = useRef(isNumber(value) && isNumber(from) && !reduced ? format(from) : target)

  useEffect(() => {
    const write = (text) => { if (node.current) node.current.textContent = text }
    if (!isNumber(value) || reduced || shown.current === null || shown.current === value) {
      shown.current = isNumber(value) ? value : null
      write(target)
      return undefined
    }
    const roll = animate(shown.current, value, {
      duration,
      ease: EASE,
      onUpdate: (current) => { shown.current = current; write(formatter.current(current)) },
      onComplete: () => { shown.current = value; write(target) },
    })
    return () => roll.stop()
  }, [value, target, duration, reduced])

  return <span ref={node} className={className}>{firstText.current}</span>
}
