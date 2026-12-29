import { createContext, useContext, useState, useCallback, useMemo, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'
import { SPRING } from '../lib/motion'

const ToastContext = createContext(null)

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
}

const COLORS = {
  success: 'border-l-bull text-bull',
  error: 'border-l-bear text-bear',
  info: 'border-l-parchment-muted text-parchment-muted',
}

function Toast({ toast, onDismiss }) {
  const Icon = ICONS[toast.type] ?? Info
  return (
    <motion.div
      layout
      role={toast.type === 'error' ? 'alert' : 'status'}
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }}
      transition={SPRING}
      className={`relative flex items-start gap-3 overflow-hidden rounded-lg border border-l-2 border-surface-ring bg-surface-card px-4 py-3 shadow-2xl ${COLORS[toast.type] ?? COLORS.info}`}
    >
      <Icon className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
      <p className="flex-1 text-sm text-parchment">{toast.message}</p>
      <button type="button" aria-label="Dismiss" onClick={() => onDismiss(toast.id)} className="flex-shrink-0 text-parchment-muted transition-colors hover:text-parchment">
        <X className="h-4 w-4" />
      </button>
      {toast.duration > 0 && (
        <motion.span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-px origin-left bg-current opacity-60"
          initial={{ scaleX: 1 }} animate={{ scaleX: 0 }}
          transition={{ duration: toast.duration / 1000, ease: 'linear' }}
        />
      )}
    </motion.div>
  )
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const idRef = useRef(0)

  const dismiss = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  const addToast = useCallback((message, type = 'info', duration = 4000) => {
    const id = ++idRef.current
    setToasts(prev => [...prev, { id, message, type, duration }])
    if (duration > 0) {
      setTimeout(() => dismiss(id), duration)
    }
    return id
  }, [dismiss])

  // Call it as toast(message), or as toast.success, toast.error and toast.info.
  const api = useMemo(() => Object.assign((message, type, duration) => addToast(message, type, duration), {
    success: (message, duration) => addToast(message, 'success', duration),
    error: (message, duration) => addToast(message, 'error', duration ?? 6000),
    info: (message, duration) => addToast(message, 'info', duration),
  }), [addToast])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-6 z-[99] flex flex-col gap-2 sm:left-auto sm:right-6 sm:w-80 [&>*]:pointer-events-auto">
        <AnimatePresence>
          {toasts.map(t => <Toast key={t.id} toast={t} onDismiss={dismiss} />)}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
