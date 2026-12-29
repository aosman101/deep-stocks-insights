import { useReducedMotion } from 'motion/react'

/** Props for a Recharts series: it draws in quickly, or not at all if the device asks for less motion. */
export function useChartMotion(duration = 700) {
  const reduced = useReducedMotion()
  return { isAnimationActive: !reduced, animationDuration: duration, animationEasing: 'ease-out' }
}
