/**
 * Stops and position sizes set from the expected move. Same sums as
 * GET /api/volatility/{asset}/plan, done here so typing gives instant answers.
 */
import { useEffect, useState } from 'react'
import { Shield } from 'lucide-react'
import AnimatedNumber from '../motion/AnimatedNumber'
import Meter from '../motion/Meter'
import { Reveal } from '../motion/Reveal'
import SegmentedControl from '../ui/SegmentedControl'
import SliderField from '../ui/SliderField'
import { formatPrice } from './MoveForecast'

const HORIZONS = [{ value: '1d', label: 'Next day' }, { value: '3d', label: '3 days' }, { value: '7d', label: '7 days' }]
const SIDES = [{ value: 'long', label: 'Buying' }, { value: 'short', label: 'Selling short' }]
const formatUnits = (units) => units.toLocaleString('en-US', { maximumFractionDigits: units < 10 ? 4 : 0 })
const SAVED = 'dsi_risk_planner'

function loadSaved() {
  try {
    return { account: '10000', risk: '1', ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') }
  } catch {
    return { account: '10000', risk: '1' }
  }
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

  const widest = Math.max(...plans.map((plan) => plan.distance_pct))

  return (
    <Reveal className="card space-y-5">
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

      <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        <SliderField
          label="Account size" prefix="$" min={500} max={100000} step={500} value={inputs.account}
          onChange={(account) => setInputs((old) => ({ ...old, account }))}
        />
        <SliderField
          label="Risk per trade" suffix="%" min={0.1} max={5} step={0.1} inputMax={100} value={inputs.risk}
          onChange={(risk) => setInputs((old) => ({ ...old, risk }))}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-3">
          <SegmentedControl label="Holding for" options={HORIZONS} value={horizon} onChange={setHorizon} />
          <SegmentedControl label="Trade side" options={SIDES} value={side} onChange={setSide} />
        </div>
        {riskAmount != null && (
          <p className="text-sm text-parchment-muted">
            Most you would lose at a stop:{' '}
            <AnimatedNumber value={riskAmount} duration={0.35} format={(value) => formatPrice(value, 100)} className="font-mono text-lg text-parchment" />
          </p>
        )}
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
              <tr key={plan.name} className="border-t border-surface-border transition-colors hover:bg-surface-hover/50">
                <td className="py-2 pr-3 text-white">{plan.label}</td>
                <td className="py-2 pr-3 font-mono text-gray-200"><AnimatedNumber value={plan.stopPrice} duration={0.35} format={(value) => formatPrice(value, price)} /></td>
                <td className="py-2 pr-3 font-mono text-gray-200">
                  {plan.distance_pct.toFixed(1)}%
                  <Meter value={(plan.distance_pct / widest) * 100} className="mt-1 h-1 w-20 bg-surface-hover" barClassName="bg-yellow-500" />
                </td>
                <td className="py-2 pr-3 text-gray-300">about {plan.close_beyond_pct}% of the time</td>
                <td className="py-2 pr-3 text-right font-mono text-gray-200">
                  <AnimatedNumber value={plan.units} duration={0.35} format={formatUnits} />
                </td>
                <td className="py-2 text-right">
                  <span className="font-mono text-gray-200"><AnimatedNumber value={plan.value} duration={0.35} format={(value) => formatPrice(value, 100)} /></span>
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
        <p>
          Stops are set from closing prices. Prices can pass them during the day or jump past them
          overnight, so a loss can be larger than planned. Educational estimate, not advice.
        </p>
      </div>
    </Reveal>
  )
}
