import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { EASE, SPRING } from '../../lib/motion'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'

/** Keeps the keyboard inside `box` while open, closes on Escape, then returns focus. */
export function useDialogKeys(open, onClose, box) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (!open) return undefined
    const opener = document.activeElement
    const onKey = (event) => {
      if (event.key === 'Escape') { event.stopPropagation(); close.current(); return }
      if (event.key !== 'Tab' || !box.current) return
      const items = [...box.current.querySelectorAll(FOCUSABLE)]
      if (!items.length) return
      const [first, last] = [items[0], items[items.length - 1]]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
      else if (!box.current.contains(document.activeElement)) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [open, box])
}

export default function Modal({ open, onClose, title, description, children, width = 'max-w-lg' }) {
  const box = useRef(null)
  const id = useId()
  useDialogKeys(open, onClose, box)
  useEffect(() => { if (open) box.current?.querySelector('[data-autofocus]')?.focus() }, [open])

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE }}
          onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
        >
          <motion.div
            ref={box}
            role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}
            className={`my-auto w-full ${width} rounded-2xl border border-surface-border bg-surface-card p-6 shadow-2xl`}
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: SPRING }}
            exit={{ opacity: 0, y: 12, scale: 0.98, transition: { duration: 0.15 } }}
          >
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <h2 id={`${id}-title`} className="font-display text-2xl font-semibold text-parchment">{title}</h2>
                {description && <p className="mt-1 text-sm text-parchment-muted">{description}</p>}
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="icon-btn"><X className="h-4 w-4" /></button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
