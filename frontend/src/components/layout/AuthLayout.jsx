/** The page behind signing in and creating an account: first light over the markets, with the form in a panel. */
import { AnimatePresence, motion } from 'motion/react'
import { AlertCircle } from 'lucide-react'
import DawnScene from './DawnScene'
import Logo from '../ui/Logo'
import { Stagger, StaggerItem } from '../motion/Reveal'

export function FormError({ message }) {
  return (
    <AnimatePresence mode="wait">
      {message && (
        <motion.div
          key={message} role="alert"
          initial={{ opacity: 0, x: 0 }} animate={{ opacity: 1, x: [0, -8, 8, -5, 5, 0] }} exit={{ opacity: 0 }}
          transition={{ duration: 0.4 }}
          className="mb-6 flex items-start gap-2.5 rounded-lg border border-bear/40 bg-bear/10 px-3.5 py-3 text-sm text-red-300"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <span>{message}</span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-surface text-parchment">
      <div className="fixed inset-0"><DawnScene /></div>

      <div className="relative z-10 mx-auto flex min-h-screen max-w-7xl flex-col px-5 py-6 sm:px-10 lg:py-10">
        <Logo className="animate-fade-in" />
        <div className="grid flex-1 grid-cols-1 items-center gap-12 py-8 lg:grid-cols-[1fr_26rem] lg:gap-20">
          <Stagger gap={0.1} delay={0.15} className="hidden max-w-xl self-start pt-[9vh] lg:block">
            <StaggerItem as="p" className="font-display text-5xl font-semibold leading-[1.08] tracking-tightest [text-wrap:balance] xl:text-6xl">
              Know the range before you make the move.
            </StaggerItem>
            <StaggerItem as="p" className="mt-6 max-w-md text-lg leading-relaxed text-parchment-dim">
              Likely price ranges, world news and realistic ways to earn online, together in one place.
            </StaggerItem>
          </Stagger>

          <main className="mx-auto w-full max-w-md animate-rise overflow-hidden rounded-2xl border border-surface-ring/70 bg-surface/90 shadow-2xl shadow-black/40 backdrop-blur-xl">
            <div className="dawn-line" />
            <div className="p-7 sm:p-9">
              <h1 className="headline text-3xl leading-tight tracking-headline">{title}</h1>
              <p className="mb-8 mt-2 text-[15px] text-parchment-muted">{subtitle}</p>
              {children}
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
