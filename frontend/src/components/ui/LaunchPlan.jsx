import { useState } from 'react'
import Meter from '../motion/Meter'

const storageKey = (guide) => `launch-plan:${guide}`

function readTicks(guide) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(guide)))
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

/** A step-by-step plan. Ticks are saved in this browser by task wording, so editing one task never moves the others. */
export default function LaunchPlan({ guide, plan }) {
  const [done, setDone] = useState(() => readTicks(guide))
  const tasks = plan.flatMap((stage) => stage.tasks)
  const count = tasks.filter((task) => done.includes(task)).length

  const toggle = (task) => {
    const next = done.includes(task) ? done.filter((item) => item !== task) : [...done, task]
    setDone(next)
    try { localStorage.setItem(storageKey(guide), JSON.stringify(next)) } catch { /* private window: ticks last until the page closes */ }
  }

  return (
    <div className="space-y-6">
      <div className="max-w-md">
        <p className="mb-2 text-sm text-gray-300" aria-live="polite">{count} of {tasks.length} done. Your ticks are saved in this browser.</p>
        <Meter value={(count / tasks.length) * 100} className="h-1.5 bg-surface-hover" barClassName="bg-ember-500" />
      </div>
      <ol className="space-y-6">
        {plan.map((stage) => (
          <li key={stage.when} className="grid gap-x-6 gap-y-2 md:grid-cols-[9rem_1fr]">
            <p className="text-sm font-medium text-ember-400">{stage.when}</p>
            <div>
              <h3 className="font-semibold text-white">{stage.title}</h3>
              <ul className="mt-2 space-y-1">
                {stage.tasks.map((task) => (
                  <li key={task}>
                    <label className="-mx-2 flex cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-surface-hover/50">
                      <input type="checkbox" checked={done.includes(task)} onChange={() => toggle(task)} className="mt-0.5 h-4 w-4 shrink-0 accent-ember-500" />
                      <span className={`transition-colors ${done.includes(task) ? 'text-parchment-faint line-through' : 'text-gray-300'}`}>{task}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
