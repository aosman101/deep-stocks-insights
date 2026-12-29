import { useRef } from 'react'
import { useInView } from 'motion/react'

/**
 * [ref, seen]: true once the element has been on screen. Put the ref on the full-width track,
 * not on a bar growing from nothing: browsers do not reliably report a zero-width element.
 */
export function useSeen() {
  const ref = useRef(null)
  return [ref, useInView(ref, { once: true })]
}
