/** The page behind signing in and creating an account: the pitch on one side, the form on the other. */
import { AnimatePresence, motion } from 'motion/react'
import { AlertCircle } from 'lucide-react'
import AnimatedNumber from '../motion/AnimatedNumber'
import { Stagger, StaggerItem } from '../motion/Reveal'

// A drawn line for decoration only; it shows no real prices.
const SKYLINE = 'M0 210 L40 196 L75 204 L110 170 L150 182 L190 150 L225 160 L265 118 L300 134 L340 104 L380 122 L420 84 L455 98 L495 62 L535 78 L575 44 L620 58 L660 26 L700 34'

const FACTS = [
  { label: 'Assets', value: 50, sub: 'built in' },
  { label: 'Forecasts', value: 7, unit: 'd', sub: 'ahead' },
  { label: 'Ideas', value: 12, sub: 'to earn online' },
]

export function FormError({ message }) {
  return (
    <AnimatePresence mode="wait">
      {message && (
        <motion.div
          key={message} role="alert"
          initial={{ opacity: 0, x: 0 }} animate={{ opacity: 1, x: [0, -8, 8, -5, 5, 0] }} exit={{ opacity: 0 }}
          transition={{ duration: 0.4 }}
          className="mb-6 flex items-start gap-2.5 border border-bear/40 bg-bear/5 px-3 py-2.5 text-xs text-red-300"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <span>{message}</span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default function AuthLayout({ tag, title, subtitle, children }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-surface text-parchment">
      <div className="grain-overlay" />
      <div className="ambient pointer-events-none fixed inset-0 z-0" />

      <div className="relative z-10 grid grid-cols-1 lg:min-h-screen lg:grid-cols-[1.25fr_1fr]">
        <div className="relative order-2 flex min-w-0 flex-col overflow-hidden border-t border-surface-border/60 p-8 lg:order-1 lg:border-r lg:border-t-0 lg:p-12 xl:p-16">
          <svg viewBox="0 0 700 240" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-0 h-[26%] w-full opacity-40" aria-hidden="true">
            <defs>
              <linearGradient id="auth-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
              </linearGradient>
            </defs>
            <motion.path d={`${SKYLINE} L700 240 L0 240 Z`} fill="url(#auth-fill)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.4, delay: 1.1 }} />
            <motion.path
              d={SKYLINE} fill="none" stroke="#10b981" strokeWidth="1.5" vectorEffect="non-scaling-stroke"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 2.2, ease: 'easeInOut' }}
            />
          </svg>

          <div className="relative flex animate-fade-in items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center border border-ember-500/60"><div className="h-1.5 w-1.5 animate-pulse bg-ember-500" /></div>
            <div className="leading-none">
              <div className="eyebrow">Research Terminal</div>
              <div className="mt-1 font-display text-lg tracking-tight">Deep Stock <span className="italic text-ember-500">Insights</span></div>
            </div>
          </div>

          <Stagger gap={0.1} delay={0.1} className="relative flex max-w-2xl flex-1 flex-col py-10 lg:justify-center lg:py-20">
            <StaggerItem as="h2" className="font-display text-display-sm font-light tracking-tightest sm:text-display-md lg:text-display-lg">
              Forecasts,<br /><span className="italic text-ember-500">rigorously</span> composed.
            </StaggerItem>
            <StaggerItem as="p" className="mt-8 max-w-lg text-base leading-relaxed text-parchment-dim lg:text-lg">
              See how far markets could move, what is happening in the world, and which
              ways of earning online add up. One research desk for you and your AI agent.
            </StaggerItem>
            <StaggerItem className="mt-12 grid max-w-lg grid-cols-3 gap-6">
              {FACTS.map((fact) => (
                <div key={fact.label} className="border-l border-surface-border pl-4">
                  <div className="eyebrow">{fact.label}</div>
                  <div className="mt-1 font-display text-3xl"><AnimatedNumber value={fact.value} from={0} duration={1.4} format={(value) => `${Math.round(value)}${fact.unit ?? ''}`} /></div>
                  <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-parchment-faint">{fact.sub}</div>
                </div>
              ))}
            </StaggerItem>
          </Stagger>
          <div className="relative font-mono text-[10px] uppercase tracking-[0.22em] text-parchment-faint">A Birkbeck Research Project · Est. 2026</div>
        </div>

        <div className="order-1 flex min-h-screen min-w-0 items-center justify-center p-8 lg:order-2 lg:min-h-0 lg:p-12">
          <div className="w-full max-w-sm animate-rise">
            <div className="mb-10 flex items-center gap-3">
              <div className="h-px flex-1 bg-surface-border" /><span className="eyebrow">{tag}</span><div className="h-px flex-1 bg-surface-border" />
            </div>
            <h1 className="headline mb-2 text-4xl tracking-tight lg:text-5xl">{title}</h1>
            <p className="mb-10 text-sm text-parchment-muted">{subtitle}</p>
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
