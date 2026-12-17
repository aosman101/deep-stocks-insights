import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, Briefcase, Calculator, ExternalLink } from 'lucide-react'
import { businessApi } from '../services/api'
import LoadingSpinner from '../components/ui/LoadingSpinner'

const CALCULATORS = {
  store: {
    title: 'Profit per order',
    intro: 'For Shopify, dropshipping, print on demand and reselling. Use one currency throughout.',
    fields: [
      ['price', 'Selling price', 40],
      ['product_cost', 'Product cost', 12],
      ['shipping_cost', 'Shipping cost', 4],
      ['ad_cost_per_order', 'Ads per order', 12],
      ['refund_rate_pct', 'Orders refunded (%)', 8],
      ['payment_pct', 'Card fee (%)', 2],
      ['payment_fixed', 'Card fee (fixed)', 0.25],
      ['monthly_costs', 'Monthly shop costs', 25],
      ['orders_per_month', 'Orders a month', 100],
    ],
    results: (r) => [
      ['Profit per order', money(r.profit_per_order), r.profit_per_order < 0],
      ['Profit a month', money(r.monthly_profit), r.monthly_profit < 0],
      ['Most you can pay in ads per order', money(r.max_ad_cost_per_order)],
      ['Orders to cover monthly costs', r.orders_to_break_even ?? 'Never, at a loss per order', r.orders_to_break_even == null],
    ],
  },
  youtube: {
    title: 'YouTube progress',
    intro: 'How long until ad revenue, using the rules in force when you would get there.',
    fields: [
      ['subscribers', 'Subscribers now', 0],
      ['watch_hours', 'Watch hours, last 12 months', 0],
      ['shorts_views', 'Shorts views, last 90 days', 0],
      ['new_subscribers_per_month', 'New subscribers a month', 100],
      ['new_watch_hours_per_month', 'New watch hours a month', 700],
      ['views_per_month', 'Views a month', 20000],
      ['revenue_per_1000_views', 'Your revenue per 1,000 views', 2],
    ],
    results: (r) => [
      ['Time to qualify', r.qualifies_now ? 'You meet the numbers now' : r.months_to_qualify == null ? 'Not at this pace' : `${r.months_to_qualify} months`, r.months_to_qualify == null],
      ['Subscribers needed', `${r.rules.subscribers.toLocaleString('en-GB')} (${r.subscribers_pct}% there)`],
      ['Watch hours needed', `${r.rules.watch_hours.toLocaleString('en-GB')} (${r.watch_hours_pct}% there)`],
      ['Ad income a month, once accepted', money(r.monthly_ad_income)],
    ],
    note: (r) => r.rules_from && 'This uses the higher limits that start on 1 February 2027.',
  },
  service: {
    title: 'Sales needed for an income',
    intro: 'For freelancing, services, digital products and affiliate commission. Before tax.',
    fields: [
      ['price', 'Price or commission per sale', 200],
      ['platform_fee_pct', 'Platform fee (%)', 10],
      ['cost_per_sale', 'Other cost per sale', 0],
      ['hours_per_sale', 'Hours per sale', 5],
      ['monthly_costs', 'Monthly tool costs', 20],
      ['target_income', 'Income wanted a month', 1000],
    ],
    results: (r) => [
      ['Sales needed a month', r.sales_needed ?? 'Not possible at a loss', r.sales_needed == null],
      ['Hours needed a month', r.hours_needed ?? '—'],
      ['You keep per sale', money(r.kept_per_sale), r.kept_per_sale < 0],
      ['Earned per hour', r.earned_per_hour != null ? money(r.earned_per_hour) : '—'],
    ],
  },
}

function money(value) {
  return Number(value).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function CalculatorPanel({ kind }) {
  const config = CALCULATORS[kind]
  const [values, setValues] = useState(() => Object.fromEntries(config.fields.map(([key, , start]) => [key, String(start)])))
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      businessApi.calculate(kind, values).then(
        (res) => { if (current) { setResult(res.data); setError('') } },
        () => { if (current) setError('Check the numbers: use zero or more, and at most 100 for percentages.') },
      )
    }, 300)
    return () => { current = false; clearTimeout(timer) }
  }, [kind, values])

  const note = result && config.note?.(result)
  return (
    <div className="card space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <Calculator className="h-5 w-5 text-accent-blue" />
          {config.title}
        </h2>
        <p className="mt-1 text-sm text-gray-400">{config.intro}</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {config.fields.map(([key, label]) => (
            <label key={key} className="flex flex-col justify-end gap-1 text-xs text-gray-400">
              {label}
              <input
                type="number"
                min="0"
                step="any"
                className="input"
                value={values[key]}
                onChange={(event) => setValues((old) => ({ ...old, [key]: event.target.value }))}
              />
            </label>
          ))}
        </div>
        <div className="space-y-2" aria-live="polite">
          {error && <p className="text-sm text-red-300">{error}</p>}
          {!error && result && config.results(result).map(([label, value, bad]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 rounded-xl bg-surface-hover px-4 py-3">
              <span className="text-xs text-gray-400">{label}</span>
              <span className={`text-right font-semibold ${bad ? 'text-red-300' : 'text-white'}`}>{value}</span>
            </div>
          ))}
          {!error && note && <p className="text-xs text-gray-400">{note}</p>}
        </div>
      </div>
    </div>
  )
}

function List({ title, items, ordered }) {
  const Tag = ordered ? 'ol' : 'ul'
  return (
    <div>
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <Tag className={`mt-2 space-y-1.5 pl-5 text-sm text-gray-300 ${ordered ? 'list-decimal' : 'list-disc'}`}>
        {items.map((item) => <li key={item}>{item}</li>)}
      </Tag>
    </div>
  )
}

function SourcedFacts({ items }) {
  return (
    <ul className="space-y-2 text-sm text-gray-300">
      {items.map((item) => (
        <li key={item.text}>
          {item.text}{' '}
          <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent-blue hover:underline">
            {item.source}<ExternalLink className="h-3 w-3" />
          </a>
        </li>
      ))}
    </ul>
  )
}

export default function OnlineIncomePage() {
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    businessApi.getGuides().then(
      (res) => setData(res.data),
      () => setError('The guides could not be loaded. Refresh the page to try again.'),
    )
  }, [])

  if (error) return <div className="card text-sm text-red-300">{error}</div>
  if (!data) return <div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>

  const selected = data.guides.find((guide) => guide.key === params.get('idea')) ?? data.guides[0]

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <Briefcase className="h-5 w-5 text-accent-blue" />
          Online Income
        </h1>
        <p className="mt-0.5 text-sm text-gray-400">
          Realistic ways to earn online, what can go wrong, and whether the numbers work.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {data.guides.map((guide) => {
          const active = guide.key === selected.key
          return (
            <button
              key={guide.key}
              type="button"
              aria-pressed={active}
              onClick={() => setParams({ idea: guide.key }, { replace: true })}
              className={`card text-left transition-colors ${active ? 'border-accent-blue/60' : 'hover:border-surface-ring'}`}
            >
              <p className="text-xs text-gray-400">{guide.group}</p>
              <p className="mt-1 font-semibold text-white">{guide.name}</p>
              <p className="mt-2 text-xs text-gray-400">Start cost: {guide.start_cost} · First income: {guide.first_income}</p>
            </button>
          )
        })}
      </div>

      <div className="card space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-white">{selected.name}</h2>
          <p className="mt-1 text-sm text-gray-300">{selected.summary}</p>
          <p className="mt-2 text-sm text-gray-400">Suits: {selected.good_for}</p>
          <p className="mt-1 text-sm text-gray-400">Effort: {selected.effort}</p>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <List title="First steps" items={selected.first_steps} ordered />
          <List title="What can go wrong" items={selected.risks} />
        </div>
        {selected.facts.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-semibold text-white">Current rules and figures</h3>
            <SourcedFacts items={selected.facts} />
          </div>
        )}
      </div>

      <CalculatorPanel key={selected.calculator} kind={selected.calculator ?? 'service'} />

      <div className="card space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <AlertTriangle className="h-5 w-5 text-yellow-400" />
          Signs of a scam
        </h2>
        <SourcedFacts items={data.warning_signs} />
      </div>

      <p className="text-xs text-gray-400">{data.note} Facts checked on {data.checked_on}.</p>
    </div>
  )
}
