import { useId, useState } from 'react'
import { motion } from 'motion/react'
import { Check, Eye, EyeOff } from 'lucide-react'
import { SPRING } from '../../lib/motion'
import { passwordStrength } from '../../lib/password'

const TONES = ['bg-bear', 'bg-bear', 'bg-gold', 'bg-ember-500', 'bg-ember-400']

/** A password box with a show button. `strength` adds a guide; `matches` compares it with another box. */
export default function PasswordField({ label, value, onChange, name, autoComplete, placeholder, strength = false, matches, ...rest }) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye
  const guide = strength && value ? passwordStrength(value) : null
  const compared = matches !== undefined && value.length > 0
  return (
    <div>
      <label htmlFor={id} className="eyebrow mb-2 block">{label}</label>
      <div className="relative">
        <input
          id={id} name={name} type={visible ? 'text' : 'password'} value={value} onChange={onChange}
          autoComplete={autoComplete} placeholder={placeholder} className="input pr-11"
          aria-describedby={guide || compared ? `${id}-note` : undefined} {...rest}
        />
        <button
          type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 px-3 text-parchment-muted transition-colors hover:text-parchment"
        >
          <Icon className="h-4 w-4" />
        </button>
      </div>
      {guide && (
        <div className="mt-2">
          <div className="flex gap-1" aria-hidden="true">
            {[1, 2, 3, 4].map((step) => (
              <span key={step} className="h-1 flex-1 overflow-hidden bg-surface-hover">
                <motion.span
                  className={`block h-full origin-left ${TONES[guide.score]}`} initial={false}
                  animate={{ scaleX: guide.score >= step ? 1 : 0 }} transition={SPRING}
                />
              </span>
            ))}
          </div>
          <p id={`${id}-note`} className="mt-1.5 text-xs text-parchment-muted">{guide.label}. {guide.tip}.</p>
        </div>
      )}
      {compared && (
        <p id={`${id}-note`} className={`mt-1.5 flex items-center gap-1.5 text-xs ${matches === value ? 'text-bull' : 'text-parchment-muted'}`}>
          {matches === value ? <><Check className="h-3 w-3" /> Passwords match</> : 'Passwords do not match yet'}
        </p>
      )}
    </div>
  )
}
