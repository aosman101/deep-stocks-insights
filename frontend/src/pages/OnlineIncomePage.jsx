import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Briefcase, Calculator, ExternalLink } from 'lucide-react'
import { businessApi } from '../services/api'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import Meter from '../components/motion/Meter'
import { Reveal } from '../components/motion/Reveal'
import PageHeader from '../components/ui/PageHeader'
import SegmentedControl from '../components/ui/SegmentedControl'
import SliderField from '../components/ui/SliderField'
import { PageSkeleton } from '../components/ui/Skeleton'
import { followPointer } from '../lib/spotlight'
import { EASE, SPRING } from '../lib/motion'

// Fields: [name, label, starting value, end of the slider, slider step]
const CALCULATORS = {
  store: {
    title: 'Profit per order',
    intro: 'For Shopify, dropshipping, print on demand and reselling. Use one currency throughout.',
    fields: [
      ['price', 'Selling price', 40, 200, 1],
      ['product_cost', 'Product cost', 12, 100, 0.5],
      ['shipping_cost', 'Shipping cost', 4, 40, 0.5],
      ['ad_cost_per_order', 'Ads per order', 12, 60, 0.5],
      ['refund_rate_pct', 'Orders refunded (%)', 8, 40, 1],
      ['payment_pct', 'Card fee (%)', 2, 10, 0.1],
      ['payment_fixed', 'Card fee (fixed)', 0.25, 2, 0.05],
      ['monthly_costs', 'Monthly shop costs', 25, 500, 5],
      ['orders_per_month', 'Orders a month', 100, 1000, 10],
    ],
    results: (r) => [
      ['Profit per order', r.profit_per_order, r.profit_per_order < 0],
      ['Profit a month', r.monthly_profit, r.monthly_profit < 0],
      ['Most you can pay in ads per order', r.max_ad_cost_per_order],
      ['Orders to cover monthly costs', r.orders_to_break_even?.toLocaleString('en-GB') ?? 'Never, at a loss per order', r.orders_to_break_even == null],
    ],
  },
  youtube: {
    title: 'YouTube progress',
    intro: 'How long until ad revenue, using the rules in force when you would get there.',
    fields: [
      ['subscribers', 'Subscribers now', 0, 2000, 10],
      ['watch_hours', 'Watch hours, last 12 months', 0, 8000, 50],
      ['shorts_views', 'Shorts views, last 90 days', 0, 20000000, 100000],
      ['new_subscribers_per_month', 'New subscribers a month', 100, 1000, 10],
      ['new_watch_hours_per_month', 'New watch hours a month', 700, 3000, 50],
      ['views_per_month', 'Views a month', 20000, 500000, 5000],
      ['revenue_per_1000_views', 'Your revenue per 1,000 views', 2, 20, 0.5],
    ],
    results: (r) => [
      ['Time to qualify', r.qualifies_now ? 'You meet the numbers now' : r.months_to_qualify == null ? 'Not at this pace' : `${r.months_to_qualify} months`, r.months_to_qualify == null],
      ['Subscribers needed', `${r.rules.subscribers.toLocaleString('en-GB')} (${r.subscribers_pct}% there)`],
      ['Watch hours needed', `${r.rules.watch_hours.toLocaleString('en-GB')} (${r.watch_hours_pct}% there)`],
      ['Ad income a month, once accepted', r.monthly_ad_income],
    ],
    note: (r) => r.rules_from && 'This uses the higher limits that start on 1 February 2027.',
  },
  service: {
    title: 'Sales needed for an income',
    intro: 'For freelancing, services, digital products and affiliate commission. Before tax.',
    fields: [
      ['price', 'Price or commission per sale', 200, 2000, 10],
      ['platform_fee_pct', 'Platform fee (%)', 10, 40, 1],
      ['cost_per_sale', 'Other cost per sale', 0, 500, 5],
      ['hours_per_sale', 'Hours per sale', 5, 60, 0.5],
      ['monthly_costs', 'Monthly tool costs', 20, 500, 5],
      ['target_income', 'Income wanted a month', 1000, 10000, 100],
    ],
    results: (r) => [
      ['Sales needed a month', r.sales_needed?.toLocaleString('en-GB') ?? 'Not possible at a loss', r.sales_needed == null],
      ['Hours needed a month', r.hours_needed?.toLocaleString('en-GB') ?? '—'],
      ['You keep per sale', r.kept_per_sale, r.kept_per_sale < 0],
      ['Earned per hour', r.earned_per_hour ?? '—'],
    ],
  },
}

function money(value) {
  return Number(value).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** Where the selling price of one order goes. Uses the server's own sums. */
function OrderBreakdown({ values, result }) {
  const price = Number(values.price)
  const parts = [
    ['Product', Number(values.product_cost), '#3987e5'],
    ['Shipping', Number(values.shipping_cost), '#c98500'],
    ['Ads', Number(values.ad_cost_per_order), '#d55181'],
    ['Card fee', result.card_fee_per_order, '#a0a9c8'],
    ['Refunds', result.lost_to_refunds_per_order, '#f87171'],
    ['Profit', Math.max(result.profit_per_order, 0), '#34d399'],
  ].filter(([, amount]) => amount > 0)
  const total = parts.reduce((sum, [, amount]) => sum + amount, 0)
  if (!(price > 0) || !total) return null
  return (
    <div>
      <p className="mb-2 text-xs text-parchment-muted">
        {result.profit_per_order >= 0 ? `Where each ${money(price)} sale goes` : `Costs are ${money(-result.profit_per_order)} more than each ${money(price)} sale`}
      </p>
      <div className="flex h-7 gap-0.5" aria-hidden="true">
        {parts.map(([label, amount, color]) => (
          <motion.span key={label} title={`${label}: ${money(amount)}`} initial={false} animate={{ width: `${(amount / total) * 100}%` }} transition={SPRING} className="h-full" style={{ background: color }} />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-parchment-muted">
        {parts.map(([label, amount, color]) => (
          <li key={label} className="flex items-center gap-2"><span className="h-2.5 w-2.5" style={{ background: color }} />{label} <span className="font-mono text-parchment">{money(amount)}</span></li>
        ))}
      </ul>
    </div>
  )
}

function YoutubeProgress({ result }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {[['Subscribers', result.subscribers_pct], ['Watch hours', result.watch_hours_pct]].map(([label, share]) => (
        <div key={label}>
          <p className="mb-1.5 flex justify-between text-xs text-parchment-muted">{label}<span className="font-mono text-parchment"><AnimatedNumber value={share} duration={0.4} format={(value) => `${value.toFixed(0)}%`} /></span></p>
          <Meter value={share} className="h-2 bg-surface-hover" barClassName="bg-ember-500" />
        </div>
      ))}
    </div>
  )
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
    }, 200)
    return () => { current = false; clearTimeout(timer) }
  }, [kind, values])

  const note = result && config.note?.(result)
  return (
    <Reveal className="card space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <Calculator className="h-5 w-5 text-accent-blue" />
          {config.title}
        </h2>
        <p className="mt-1 text-sm text-gray-400">{config.intro}</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {config.fields.map(([key, label, , top, step]) => (
            <SliderField
              key={key} label={label} min={0} max={top} step={step} value={values[key]}
              onChange={(value) => setValues((old) => ({ ...old, [key]: value }))}
            />
          ))}
        </div>
        <div className="space-y-2" >
          {error && <p className="text-sm text-red-300">{error}</p>}
          {!error && result && config.results(result).map(([label, value, bad]) => (
            <div key={label} className="panel flex items-baseline justify-between gap-4 px-4 py-3">
              <span className="text-xs text-gray-400">{label}</span>
              <span className={`text-right font-mono font-semibold transition-colors ${bad ? 'text-red-300' : 'text-white'}`}>{typeof value === 'number' ? <AnimatedNumber value={value} duration={0.35} format={money} /> : value}</span>
            </div>
          ))}
          {!error && note && <p className="text-xs text-gray-400">{note}</p>}
        </div>
      </div>
      {!error && result && kind === 'store' && <OrderBreakdown values={values} result={result} />}
      {!error && result && kind === 'youtube' && <YoutubeProgress result={result} />}
    </Reveal>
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
  const [group, setGroup] = useState('all')

  useEffect(() => {
    businessApi.getGuides().then(
      (res) => setData(res.data),
      () => setError('The guides could not be loaded. Refresh the page to try again.'),
    )
  }, [])

  if (error) return <div className="card text-sm text-red-300">{error}</div>
  if (!data) return <PageSkeleton />

  const selected = data.guides.find((guide) => guide.key === params.get('idea')) ?? data.guides[0]
  const groups = [...new Set(data.guides.map((guide) => guide.group))]
  const guides = data.guides.filter((guide) => group === 'all' || guide.group === group)

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Earn online"
        description="Realistic ways to earn, what can go wrong, and calculators to check whether the numbers work."
      />

      <SegmentedControl
        label="Kind of work" value={group} onChange={setGroup}
        options={[{ value: 'all', label: 'All' }, ...groups.map((name) => ({ value: name, label: name }))]}
      />

      <motion.div layout className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <AnimatePresence initial={false} mode="popLayout">
          {guides.map((guide) => {
            const active = guide.key === selected.key
            return (
              <motion.button
                key={guide.key} layout transition={SPRING}
                initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.12 } }}
                type="button"
                aria-pressed={active}
                onPointerMove={followPointer}
                onClick={() => setParams({ idea: guide.key }, { replace: true })}
                className="spotlight relative flex flex-col items-start rounded-xl border border-surface-border bg-surface-card/80 p-5 text-left transition-colors hover:border-surface-ring"
              >
                {active && <motion.span layoutId="guide-active" transition={SPRING} className="pointer-events-none absolute -inset-px rounded-xl border border-ember-500 bg-ember-500/5" />}
                <span className="eyebrow block">{guide.group}</span>
                <span className="mt-2 block font-display font-semibold text-lg text-white">{guide.name}</span>
                <span className="mt-2 block text-xs text-gray-400">Start cost: {guide.start_cost} · First income: {guide.first_income}</span>
              </motion.button>
            )
          })}
        </AnimatePresence>
      </motion.div>

      <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={selected.key} className="card space-y-5"
        initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}
        transition={{ duration: 0.2, ease: EASE }}
      >
        <div>
          <h2 className="font-display text-3xl font-semibold text-white">{selected.name}</h2>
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
      </motion.div>
      </AnimatePresence>

      <CalculatorPanel key={selected.calculator ?? 'service'} kind={selected.calculator ?? 'service'} />

      <Reveal className="card space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <AlertTriangle className="h-5 w-5 text-yellow-400" />
          Signs of a scam
        </h2>
        <SourcedFacts items={data.warning_signs} />
      </Reveal>

      <p className="text-xs text-gray-400">{data.note} Facts checked on {data.checked_on}.</p>
    </div>
  )
}
