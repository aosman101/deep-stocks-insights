import { motion } from 'motion/react'
import { riseItem, staggerParent } from '../../lib/motion'

/** The heading every page opens with. Stays above the cards so menus opened from it are not covered. */
export default function PageHeader({ eyebrow, title, accent, description, icon: Icon, children }) {
  return (
    <motion.header
      variants={staggerParent(0.07)}
      initial="hidden"
      animate="shown"
      className="relative z-30 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 border-b border-surface-border pb-6"
    >
      <div className="min-w-0">
        <motion.p variants={riseItem} className="eyebrow mb-3 flex items-center gap-2">
          {Icon && <Icon className="h-3.5 w-3.5 text-ember-500" aria-hidden="true" />}
          {eyebrow}
        </motion.p>
        <motion.h1 variants={riseItem} className="headline text-4xl leading-none tracking-headline sm:text-5xl">
          {title}{accent && <> <span className="italic text-ember-500">{accent}</span></>}
        </motion.h1>
        {description && (
          <motion.p variants={riseItem} className="mt-3 max-w-2xl text-sm leading-relaxed text-parchment-muted">{description}</motion.p>
        )}
      </div>
      {children && <motion.div variants={riseItem} className="flex flex-wrap items-center gap-3">{children}</motion.div>}
    </motion.header>
  )
}
