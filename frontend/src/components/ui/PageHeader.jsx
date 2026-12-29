import { motion } from 'motion/react'
import { EASE, riseItem, staggerParent } from '../../lib/motion'

/** The heading every page opens with. Stays above the cards so menus opened from it are not covered. */
export default function PageHeader({ title, description, children }) {
  return (
    <motion.header variants={staggerParent(0.07)} initial="hidden" animate="shown" className="relative z-30">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pb-6">
        <div className="min-w-0">
          <motion.h1 variants={riseItem} className="headline text-3xl leading-tight tracking-headline sm:text-4xl">{title}</motion.h1>
          {description && (
            <motion.p variants={riseItem} className="mt-2 max-w-2xl text-[15px] leading-relaxed text-parchment-muted">{description}</motion.p>
          )}
        </div>
        {children && <motion.div variants={riseItem} className="flex flex-wrap items-center gap-3">{children}</motion.div>}
      </div>
      <motion.div
        aria-hidden="true" className="dawn-line origin-left rounded-full opacity-80"
        initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1, ease: EASE }}
      />
    </motion.header>
  )
}
