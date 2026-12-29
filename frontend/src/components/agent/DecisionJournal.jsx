/** The agent's decisions as a timeline. Opening one shows its reasoning in full. */
import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, ClipboardList, ShieldAlert } from 'lucide-react'
import Expandable from '../motion/Expandable'
import SegmentedControl from '../ui/SegmentedControl'
import { formatConfidence, formatDate, formatMultiplier } from '../../lib/agentFormat'
import { SPRING } from '../../lib/motion'

const FILTERS = [{ value: 'all', label: 'All' }, { value: 'open', label: 'Opened' }, { value: 'hold', label: 'Held' }, { value: 'skip', label: 'Skipped' }]
const ACTIONS = {
  open: { dot: 'bg-green-400', pill: 'border-green-400/20 bg-green-400/10 text-green-400' },
  hold: { dot: 'bg-yellow-400', pill: 'border-yellow-400/20 bg-yellow-400/10 text-yellow-400' },
  skip: { dot: 'bg-parchment-faint', pill: 'border-surface-ring bg-surface-hover text-parchment-dim' },
}
const FIRST_SHOWN = 12

function Decision({ decision, open, onToggle }) {
  const action = ACTIONS[decision.action] ?? ACTIONS.skip
  const flags = Array.isArray(decision.risk_flags) ? decision.risk_flags : []
  const text = decision.reflection || decision.rationale || 'No rationale recorded.'
  const outcome = decision.outcome_return
  const facts = [
    ['Rating', decision.rating || 'Hold'],
    ['Market', decision.market_regime || 'not classified'],
    ['Signal', decision.signal || 'HOLD'],
    ['Confidence', formatConfidence(decision.adjusted_confidence ?? decision.signal_strength)],
    ['Memory', formatMultiplier(decision.memory_multiplier)],
    ['Status', decision.status],
  ]
  return (
    <motion.li
      layout="position" transition={SPRING}
      initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }}
      className="relative border-l border-surface-border pb-3 pl-6 last:border-transparent"
    >
      <span className={`absolute -left-[5px] top-4 h-[9px] w-[9px] rounded-full ring-4 ring-surface-card ${action.dot}`} aria-hidden="true" />
      <button type="button" aria-expanded={open} onClick={onToggle} className="panel-hover w-full px-4 py-3 text-left">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-mono text-sm font-semibold text-parchment">{decision.asset}</span>
          <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold capitalize ${action.pill}`}>{decision.action}</span>
          {outcome != null && (
            <span className={`font-mono text-xs ${outcome >= 0 ? 'text-bull' : 'text-bear'}`}>
              {outcome >= 0 ? '▲ +' : '▼ '}{(outcome * 100).toFixed(1)}%
            </span>
          )}
          <span className="ml-auto text-xs text-parchment-muted">{formatDate(decision.created_at)}</span>
          <ChevronDown className={`h-4 w-4 text-parchment-muted transition-transform duration-300 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </span>
        {!open && <span className="mt-1.5 line-clamp-1 block text-sm text-parchment-muted">{text}</span>}
      </button>
      <Expandable open={open}>
        <div className="mt-1.5 space-y-3 rounded-lg border border-surface-border bg-surface-deep/30 px-4 py-3">
          <p className="max-w-3xl text-sm leading-relaxed text-parchment-dim">{text}</p>
          <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-parchment-muted">{label}</dt>
                <dd className="mt-0.5 font-medium text-parchment">{value}</dd>
              </div>
            ))}
          </dl>
          {flags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {flags.map((flag) => (
                <span key={flag} className="inline-flex items-center gap-1 rounded-md border border-yellow-400/20 bg-yellow-400/10 px-2 py-0.5 text-xs text-yellow-300">
                  <ShieldAlert className="h-3 w-3" />{flag.replace(/_/g, ' ')}
                </span>
              ))}
            </div>
          )}
        </div>
      </Expandable>
    </motion.li>
  )
}

export default function DecisionJournal({ decisions }) {
  const [filter, setFilter] = useState('all')
  const [openId, setOpenId] = useState(null)
  const [all, setAll] = useState(false)

  if (!decisions.length) {
    return (
      <div className="flex min-h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-surface-border text-center">
        <ClipboardList className="mb-3 h-9 w-9 text-parchment-faint" />
        <p className="text-sm text-parchment-muted">Run a cycle to record the first agent decision.</p>
      </div>
    )
  }

  const matching = decisions.filter((decision) => filter === 'all' || decision.action === filter)
  const shown = all ? matching : matching.slice(0, FIRST_SHOWN)
  return (
    <div className="space-y-5">
      <SegmentedControl size="sm" label="Show decisions" options={FILTERS} value={filter} onChange={setFilter} />
      {shown.length === 0 && <p className="py-6 text-center text-sm text-parchment-muted">None of the recent decisions match.</p>}
      <ol className="ml-1.5">
        <AnimatePresence initial={false} mode="popLayout">
          {shown.map((decision) => (
            <Decision
              key={decision.id} decision={decision} open={openId === decision.id}
              onToggle={() => setOpenId(openId === decision.id ? null : decision.id)}
            />
          ))}
        </AnimatePresence>
      </ol>
      {matching.length > FIRST_SHOWN && (
        <button type="button" className="btn-ghost" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${matching.length}`}
        </button>
      )}
    </div>
  )
}
