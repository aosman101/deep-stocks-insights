/** Direction calls, shown only where the model beat plain guessing on unseen prices. */
import { CheckCircle2, EyeOff, HelpCircle, TrendingDown, TrendingUp } from 'lucide-react'

const STATUS = {
  passed: { icon: CheckCircle2, text: 'Passed its test', tone: 'text-emerald-300' },
  no_edge: { icon: EyeOff, text: 'No proven edge', tone: 'text-yellow-300' },
  not_enough_data: { icon: HelpCircle, text: 'Not enough history to test', tone: 'text-gray-300' },
  not_tested: { icon: HelpCircle, text: 'Not tested yet', tone: 'text-gray-300' },
  error: { icon: HelpCircle, text: 'Test could not run', tone: 'text-gray-300' },
}

export function CheckBadge({ check }) {
  const status = STATUS[check?.status] ?? STATUS.not_tested
  const Icon = status.icon
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${status.tone}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {status.text}
    </span>
  )
}

export function scoreLine(check) {
  if (check?.accuracy_pct == null) return check?.reason ?? ''
  return `Right ${check.accuracy_pct}% of ${check.tests} unseen tests; ${check.baseline} was right ${check.baseline_pct}%.`
}

function ModelCard({ title, horizon, check, children }) {
  return (
    <div className="space-y-2 rounded-xl bg-surface-hover px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-white">{title}</p>
          <p className="text-xs text-gray-400">Calls the {horizon}</p>
        </div>
        <CheckBadge check={check} />
      </div>
      {children}
      <p className="text-xs text-gray-400">{scoreLine(check)}</p>
      {check?.accuracy_pct != null && <p className="text-xs text-gray-400">{check.reason}</p>}
    </div>
  )
}

export default function DirectionChecks({ data, error }) {
  if (!data) {
    return <div className="card text-sm text-gray-400">{error || 'Checking the direction models…'}</div>
  }
  const { trend, next_day: nextDay } = data
  const TrendIcon = trend.direction === 'down' ? TrendingDown : TrendingUp
  const checkedAt = trend.check.checked_at ?? nextDay.check.checked_at

  return (
    <div className="card space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-white">Which way?</h2>
        <p className="mt-1 text-sm text-gray-400">
          Each model is tested weekly on prices it never saw. Its direction is shown only if it beat
          always guessing the more common direction, by more than luck would explain, and still does.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <ModelCard title={trend.label} horizon={trend.horizon} check={trend.check}>
          {trend.direction ? (
            <p className={`flex items-center gap-2 text-xl font-bold ${trend.direction === 'up' ? 'text-green-400' : 'text-red-400'}`}>
              <TrendIcon className="h-5 w-5" aria-hidden="true" />
              {trend.direction === 'up' ? 'Up-trend' : 'Down-trend'}
              <span className="text-sm font-normal text-gray-300">({trend.strength_label})</span>
            </p>
          ) : (
            <p className="text-sm text-gray-300">Direction hidden.</p>
          )}
        </ModelCard>
        <ModelCard title={nextDay.label} horizon={nextDay.horizon} check={nextDay.check}>
          <p className="text-sm text-gray-300">
            {nextDay.check.passed ? 'Its guess is shown below.' : 'Its guess is hidden below unless you choose to see it.'}
          </p>
        </ModelCard>
      </div>
      {checkedAt && <p className="text-xs text-gray-400">Last tested {new Date(checkedAt + 'Z').toLocaleString()}.</p>}
    </div>
  )
}
