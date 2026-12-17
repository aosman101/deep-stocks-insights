/**
 * Stops and position sizes set from the expected move. Same sums as
 * GET /api/volatility/{asset}/plan, done here so typing gives instant answers.
 */
import { useEffect, useState } from 'react'
import { Shield } from 'lucide-react'
import { formatPrice } from './MoveForecast'

const HORIZONS = [['1d', 'Next day'], ['3d', '3 days'], ['7d', '7 days']]
const SIDES = [['long', 'Buying'], ['short', 'Selling short']]
const SAVED = 'dsi_risk_planner'

function loadSaved() {
  try {
    return { account: '10000', risk: '1', ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') }
  } catch {
    return { account: '10000', risk: '1' }
  }
}

function Choice({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-lg bg-surface-hover p-1">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          aria-pressed={value === key}
          className={`rounded-md px-3 py-1 text-xs ${value === key ? 'bg-accent-blue/20 text-white' : 'text-gray-400 hover:text-white'}`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

export default function RiskPlanner({ data }) {
  const [inputs, setInputs] = useState(loadSaved)
  const [horizon, setHorizon] = useState('1d')
  const [side, setSide] = useState('long')

  useEffect(() => {
    localStorage.setItem(SAVED, JSON.stringify({ account: inputs.account, risk: inputs.risk }))
  }, [inputs])

  const row = data.horizons.find((item) => item.horizon === horizon)
  const price = data.current_price
  const account = Number(inputs.account)
  const riskPct = Number(inputs.risk)
  const valid = account > 0 && riskPct > 0 && riskPct <= 100
  const riskAmount = valid ? (account * riskPct) / 100 : null

  const plans = row.stops.map((stop) => {
    const stopPrice = side === 'long' ? stop.long_stop : stop.short_stop
    const distance = Math.abs(price - stopPrice)
    const units = valid && distance > 0 ? riskAmount / distance : null
    const value = units != null ? units * price : null
    return { ...stop, stopPrice, units, value, share: value != null ? (value / account) * 100 : null }
  })

  return (
    <div className="card space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <Shield className="h-5 w-5 text-yellow-400" />
          Risk planner
        </h2>
        <p className="mt-1 text-sm text-gray-400">
          Where to put a stop-loss so normal movement is unlikely to hit it, and how large a position
          keeps the loss at that stop to the share of your account you choose. A wilder market gives a
          wider stop and a smaller position.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs text-gray-400">
          Account size ($)
          <input
            type="number" min="0" step="any" className="input w-36" value={inputs.account}
            onChange={(event) => setInputs((old) => ({ ...old, account: event.target.value }))}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-gray-400">
          Risk per trade (%)
          <input
            type="number" min="0" max="100" step="0.1" className="input w-28" value={inputs.risk}
            onChange={(event) => setInputs((old) => ({ ...old, risk: event.target.value }))}
          />
        </label>
        <Choice label="Holding for" options={HORIZONS} value={horizon} onChange={setHorizon} />
        <Choice label="Trade side" options={SIDES} value={side} onChange={setSide} />
      </div>

      {!valid && <p className="text-sm text-red-300">Enter an account size, and a risk between 0 and 100%.</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Stop-loss choices for {data.asset}</caption>
          <thead>
            <tr className="text-left text-xs text-gray-400">
              <th className="py-2 pr-3 font-normal">Stop</th>
              <th className="py-2 pr-3 font-normal">Stop price</th>
              <th className="py-2 pr-3 font-normal">Distance</th>
              <th className="py-2 pr-3 font-normal">Closes past it</th>
              <th className="py-2 pr-3 text-right font-normal">Units</th>
              <th className="py-2 text-right font-normal">Position</th>
            </tr>
          </thead>
          <tbody>
            {plans.map((plan) => (
              <tr key={plan.name} className="border-t border-surface-border">
                <td className="py-2 pr-3 text-white">{plan.label}</td>
                <td className="py-2 pr-3 font-mono text-gray-200">{formatPrice(plan.stopPrice, price)}</td>
                <td className="py-2 pr-3 font-mono text-gray-200">{plan.distance_pct.toFixed(1)}%</td>
                <td className="py-2 pr-3 text-gray-300">about {plan.close_beyond_pct}% of the time</td>
                <td className="py-2 pr-3 text-right font-mono text-gray-200">
                  {plan.units != null ? plan.units.toLocaleString('en-US', { maximumFractionDigits: plan.units < 10 ? 4 : 0 }) : '—'}
                </td>
                <td className="py-2 text-right">
                  <span className="font-mono text-gray-200">{plan.value != null ? formatPrice(plan.value, 100) : '—'}</span>
                  {plan.share != null && (
                    <span className={`block text-xs ${plan.share > 100 ? 'text-red-300' : 'text-gray-400'}`}>
                      {plan.share.toFixed(0)}% of account{plan.share > 100 ? ', needs borrowing' : ''}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-1 text-xs text-gray-400">
        {riskAmount != null && <p>Reaching any of these stops loses about {formatPrice(riskAmount, 100)}.</p>}
        <p>
          Stops are set from closing prices. Prices can pass them during the day or jump past them
          overnight, so a loss can be larger than planned. Educational estimate, not advice.
        </p>
      </div>
    </div>
  )
}
