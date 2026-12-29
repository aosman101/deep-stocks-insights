import { motion } from 'motion/react'
import { EASE, riseItem, staggerParent } from '../../lib/motion'

/** Fades and lifts its content in the first time it scrolls into view. */
export function Reveal({ children, className = '', delay = 0, ...rest }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.5, ease: EASE, delay }}
      {...rest}
    >
      {children}
    </motion.div>
  )
}

/** Brings its StaggerItem children in one after another. */
export function Stagger({ as = 'div', children, className = '', gap, delay, ...rest }) {
  const Tag = motion[as]
  return (
    <Tag
      className={className}
      variants={staggerParent(gap, delay)}
      initial="hidden"
      whileInView="shown"
      viewport={{ once: true, amount: 'some' }}
      {...rest}
    >
      {children}
    </Tag>
  )
}

export function StaggerItem({ as = 'div', children, className = '', ...rest }) {
  const Tag = motion[as]
  return <Tag className={className} variants={riseItem} {...rest}>{children}</Tag>
}
