/** Shared timing, so everything on the site moves the same way. */
export const EASE = [0.22, 1, 0.36, 1]
export const SPRING = { type: 'spring', stiffness: 420, damping: 36, mass: 0.8 }

/** The parent passes "hidden"/"shown" down; children wait their turn. */
export const staggerParent = (gap = 0.045, delay = 0) => ({
  hidden: {},
  shown: { transition: { staggerChildren: gap, delayChildren: delay } },
})

export const riseItem = {
  hidden: { opacity: 0, y: 14 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
}
