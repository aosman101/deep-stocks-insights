/**
 * ComparisonPage — Model Benchmarking
 * Shows walk-forward benchmark scores for N-HiTS, LightGBM, and their
 * combined ensemble, plus a baseline technical-strategy backtest.
 */
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { analyticsApi } from '../services/api'
import { errorText } from '../lib/errorText'
import AssetSelector from '../components/ui/AssetSelector'
import PageHeader from '../components/ui/PageHeader'
import SegmentedControl from '../components/ui/SegmentedControl'
import { SkeletonCard, SkeletonChart } from '../components/ui/Skeleton'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import { Reveal, Stagger, StaggerItem } from '../components/motion/Reveal'
import { ChartLegend, crosshair, TooltipBox, TooltipRow } from '../components/charts/ChartParts'
import { useChartMotion } from '../hooks/useChartMotion'
import { axisProps, CHART, dayFormatter, formatAxisPrice, formatChartPrice } from '../lib/chart'
import DirectionCheckTable from '../components/predict/DirectionCheckTable'
import { useAuth } from '../context/AuthContext'
import {
  ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, ReferenceLine, Cell,
} from 'recharts'
import {
  ArrowDown,
  ArrowUp,
  GitCompare,
  CheckCircle2,
  XCircle,
  BarChart2,
  Cpu,
  Gauge,
  Layers3,
  Sparkles,
} from 'lucide-react'

const PERIOD_OPTIONS = [
  { value: '6mo', label: '6M' },
  { value: '1y', label: '1Y' },
  { value: '2y', label: '2Y' },
]

const METHOD_META = {
  nhits: {
    label: 'N-HiTS',
    icon: Cpu,
    accent: 'text-accent-blue',
    border: 'border-accent-blue/35',
    bg: 'bg-accent-blue/10',
  },
  lightgbm: {
    label: 'LightGBM',
    icon: BarChart2,
    accent: 'text-yellow-400',
    border: 'border-yellow-500/35',
    bg: 'bg-yellow-500/10',
  },
  ensemble: {
    label: 'Ensemble',
    icon: Layers3,
    accent: 'text-green-400',
    border: 'border-green-500/35',
    bg: 'bg-green-500/10',
  },
}

const METHOD_ALIASES = {
  lstm: 'nhits',
  nhits: 'nhits',
  xgboost: 'lightgbm',
  lightgbm: 'lightgbm',
  ensemble: 'ensemble',
}

function canonicalMethodKey(value) {
  if (!value) return 'ensemble'
  return METHOD_ALIASES[String(value).toLowerCase()] ?? 'ensemble'
}

const formatLogDay = dayFormatter(0, 0)   // the log covers a few weeks, so no year

function LogTooltip({ active, payload }) {
  const row = active && payload?.[0]?.payload
  if (!row) return null
  return (
    <TooltipBox title={row.date}>
      <TooltipRow label="Actual" color={CHART.ink} value={`$${formatChartPrice(row.actual_close)}`} />
      <TooltipRow label="Predicted" color={CHART.blue} value={`$${formatChartPrice(row.predicted_close)}`} />
      <TooltipRow label="Close before" color={CHART.quiet} value={`$${formatChartPrice(row.current_close)}`} />
      <TooltipRow label="Error" value={`$${formatChartPrice(row.error)}`} />
      <TooltipRow label="Direction" value={row.was_correct_direction ? '✓ right' : '✗ wrong'} />
    </TooltipBox>
  )
}

function EquityTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  return <TooltipBox title={payload[0].payload.date}><TooltipRow label="Value" value={Number(payload[0].value).toFixed(1)} /></TooltipBox>
}

const LOG_COLUMNS = [
  ['date', 'Date', 'text-left'], ['current_close', 'Prior Close', 'text-right'], ['predicted_close', 'Predicted', 'text-right'],
  ['actual_close', 'Actual', 'text-right'], ['error', 'Error', 'text-right'], ['was_correct_direction', 'Direction', 'text-center'],
]
const LOG_FILTERS = [{ value: 'all', label: 'All' }, { value: 'right', label: 'Right' }, { value: 'wrong', label: 'Wrong' }]

/** The last 20 forecasts. Click a heading to sort; click it again to turn the order round. */
function ForecastLog({ rows }) {
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState({ key: 'date', down: true })
  const shown = useMemo(() => {
    const recent = rows.slice(-20).map((row, order) => ({ ...row, order }))
      .filter((row) => filter === 'all' || row.was_correct_direction === (filter === 'right'))
    const pick = (row) => (sort.key === 'date' ? row.order : Number(row[sort.key]))
    return recent.sort((a, b) => (pick(a) - pick(b)) * (sort.down ? -1 : 1))
  }, [rows, filter, sort])

  return (
    <Reveal className="card overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-border px-4 py-3">
        <h2 className="text-sm font-semibold text-white">Recent Forecast Log</h2>
        <SegmentedControl size="sm" label="Show" options={LOG_FILTERS} value={filter} onChange={setFilter} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-surface-border text-gray-400">
              {LOG_COLUMNS.map(([key, label, align]) => {
                const on = sort.key === key
                const Arrow = sort.down ? ArrowDown : ArrowUp
                return (
                  <th key={key} aria-sort={on ? (sort.down ? 'descending' : 'ascending') : 'none'} className={`px-4 py-2 font-medium ${align}`}>
                    <button type="button" onClick={() => setSort({ key, down: on ? !sort.down : true })} className={`inline-flex items-center gap-1 transition-colors hover:text-parchment ${on ? 'text-ember-400' : ''}`}>
                      {label}<Arrow className={`h-3 w-3 ${on ? '' : 'opacity-0'}`} aria-hidden="true" />
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-parchment-muted">None in the last 20 forecasts.</td></tr>}
            {shown.map((row) => (
              <tr key={row.order} className="animate-fade-in border-b border-surface-border/40 transition-colors hover:bg-surface-hover">
                <td className="whitespace-nowrap px-4 py-2 text-gray-400">{row.date}</td>
                <td className="px-4 py-2 text-right font-mono text-gray-400">${formatChartPrice(row.current_close)}</td>
                <td className="px-4 py-2 text-right font-mono text-white">${formatChartPrice(row.predicted_close)}</td>
                <td className="px-4 py-2 text-right font-mono text-gray-300">${formatChartPrice(row.actual_close)}</td>
                <td className="px-4 py-2 text-right font-mono text-gray-400">${row.error?.toFixed(2)}</td>
                <td className="px-4 py-2 text-center">
                  {row.was_correct_direction
                    ? <CheckCircle2 className="mx-auto h-4 w-4 text-green-400" aria-label="Right" />
                    : <XCircle className="mx-auto h-4 w-4 text-red-400" aria-label="Wrong" />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Reveal>
  )
}

function MetricBox({ label, value, format, sub, tone = 'neutral' }) {
  const toneClass = tone === 'good'
    ? 'text-green-400'
    : tone === 'bad'
      ? 'text-red-400'
      : 'text-white'

  return (
    <StaggerItem className="panel-hover p-4 text-center">
      <p className="mb-1 text-xs uppercase tracking-wider text-gray-400">{label}</p>
      <p className={`text-2xl font-bold ${toneClass}`}><AnimatedNumber value={value} from={0} format={format} /></p>
      {sub ? <p className="mt-0.5 text-xs text-gray-500">{sub}</p> : null}
    </StaggerItem>
  )
}

function MethodCard({ methodKey, method, active, onSelect, highlight }) {
  const meta = METHOD_META[methodKey]
  const Icon = meta.icon
  const isReady = method?.status === 'ok'

  return (
    <button
      onClick={() => isReady && onSelect(methodKey)}
      type="button"
      aria-pressed={active}
      className={`text-left ${isReady ? 'card-hover' : 'card'} ${
        active ? meta.border : 'border-surface-border hover:border-surface-border/80'
      } ${!isReady ? 'opacity-80' : ''}`}
      disabled={!isReady}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-white">{meta.label}</p>
            {highlight ? (
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-white">
                Best now
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-gray-400">
            {isReady
              ? `${method.total_predictions} walk-forward predictions`
              : method?.reason ?? 'Unavailable'}
          </p>
        </div>
        <div className={`rounded-xl border border-white/10 px-3 py-3 ${meta.bg} ${meta.accent}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>

      {isReady ? (
        <div className="mt-4 grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-gray-500">Dir Acc</p>
            <p className="mt-1 text-sm font-bold text-white">{method.directional_accuracy}%</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-gray-500">MAE</p>
            <p className="mt-1 text-sm font-bold text-white">${method.mae?.toFixed(2)}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-gray-500">MAPE</p>
            <p className="mt-1 text-sm font-bold text-white">{method.mape?.toFixed(2)}%</p>
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-xl bg-surface-hover px-3 py-3 text-xs text-yellow-300">
          {method?.reason ?? 'This model is unavailable for the selected asset and period.'}
        </div>
      )}
    </button>
  )
}

export default function ComparisonPage() {
  const chartMotion = useChartMotion(800)
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialPeriod = PERIOD_OPTIONS.some(option => option.value === searchParams.get('period'))
    ? searchParams.get('period')
    : '1y'
  const [asset, setAsset] = useState(searchParams.get('asset')?.toUpperCase() ?? 'BTC')
  const [period, setPeriod] = useState(initialPeriod)
  const [selectedMethod, setSelectedMethod] = useState(canonicalMethodKey(searchParams.get('method')))
  const [accuracy, setAccuracy] = useState(null)
  const [backtest, setBacktest] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const fetchData = async (symbol = asset, nextPeriod = period) => {
    setLoading(true)
    setError('')
    setAccuracy(null)
    setBacktest(null)
    try {
      const [accRes, btRes] = await Promise.all([
        analyticsApi.getAccuracy(symbol, nextPeriod),
        analyticsApi.backtest(symbol, nextPeriod).catch(() => null),
      ])
      const accPayload = accRes.data
      setAccuracy(accPayload)
      setBacktest(btRes?.data)

      const preferredMethod = accPayload?.methods?.[selectedMethod]?.status === 'ok'
        ? selectedMethod
        : canonicalMethodKey(accPayload?.best_method ?? accPayload?.selected_method)
      setSelectedMethod(preferredMethod)
    } catch (e) {
      setError(errorText(e, 'Failed to load comparison data'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData(asset, period)
  }, [asset, period])

  useEffect(() => {
    setSearchParams({ asset, period, method: selectedMethod }, { replace: true })
  }, [asset, period, selectedMethod, setSearchParams])

  const methods = accuracy?.methods ?? {}
  const activeMethod = methods[selectedMethod] ?? null
  const comparisonRows = activeMethod?.comparison ?? accuracy?.comparison ?? []
  const activeMeta = METHOD_META[selectedMethod] ?? METHOD_META.ensemble
  const ActiveMethodIcon = activeMeta.icon
  // Guessing "up" every day is easy to beat in a falling market, so compare with the
  // better of always up and always down, as the weekly direction tests do.
  const upShare = accuracy?.baseline?.always_up_accuracy
  const bestGuess = upShare != null ? Math.max(upShare, 100 - upShare) : null
  const bestGuessName = upShare != null && upShare < 50 ? '“down”' : '“up”'
  const beatsGuessing = bestGuess != null && methods[accuracy.best_method]?.directional_accuracy > bestGuess

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        eyebrow="Model scores" icon={GitCompare} title="Put to" accent="the test"
        description="How well each model has guessed the direction, against using no model."
      >
          <AssetSelector value={asset} onChange={setAsset} />
          <SegmentedControl label="Period" options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />
      </PageHeader>

      {loading ? (
        <>
          <SkeletonCard lines={2} />
          <div className="card"><SkeletonChart height={260} /></div>
        </>
      ) : null}

      {error ? (
        <div className="card py-10 text-center text-sm text-red-400">{error}</div>
      ) : null}

      {!loading && accuracy ? (
        <>
          <div className="grid gap-4 lg:grid-cols-[1.3fr_0.7fr]">
            <div className="card corners">
              <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Leaderboard</p>
              <h2 className="mt-3 text-2xl font-bold text-white">
                {accuracy.best_method_label ? `${accuracy.best_method_label} on ${asset}: ${beatsGuessing ? 'better' : 'no better'} than always guessing ${bestGuessName}` : 'No model benchmark available'}
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-gray-400">
                {accuracy.best_method_label
                  ? `It was right on ${methods[accuracy.best_method]?.directional_accuracy}% of ${methods[accuracy.best_method]?.verified} sessions, too few to prove it can predict direction.`
                  : 'The selected asset or backend environment does not currently support this benchmark.'}
              </p>
              <p className="mt-4 text-xs text-gray-500">
                {accuracy.baseline ? (
                  <>
                    Without any model over the same {accuracy.baseline.total_predictions} sessions: always guessing “up” is
                    right {accuracy.baseline.always_up_accuracy}% of the time, “down”{' '}
                    {(100 - accuracy.baseline.always_up_accuracy).toFixed(2)}%, and assuming no change has a typical error
                    of ${accuracy.baseline.no_change_mae.toFixed(2)}. A model only adds value if it beats these.
                    <br />
                  </>
                ) : null}
                Period: {accuracy.period} · Generated: {new Date(accuracy.generated_at).toLocaleString()}
              </p>
            </div>

            <div className="card">
              <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Active View</p>
              <div className="mt-3 flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-white">{activeMethod?.label ?? 'Select a model'}</h2>
                  <p className="mt-1 text-sm text-gray-400">
                    {activeMethod?.status === 'ok'
                      ? activeMethod.method
                      : activeMethod?.reason ?? 'No model selected.'}
                  </p>
                </div>
                <div className={`rounded-xl border border-white/10 bg-surface px-3 py-3 ${activeMeta.accent}`}>
                  <ActiveMethodIcon className="h-5 w-5" />
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {Object.keys(METHOD_META).filter((key) => methods[key]).map((key) => (
              <MethodCard
                key={key}
                methodKey={key}
                method={methods[key]}
                active={selectedMethod === key}
                onSelect={setSelectedMethod}
                highlight={accuracy.best_method === key}
              />
            ))}
          </div>

          {activeMethod?.status === 'ok' ? (
            <>
              <Stagger key={selectedMethod} className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <MetricBox
                  label="Directional Accuracy"
                  value={activeMethod.directional_accuracy} format={(value) => `${value.toFixed(1)}%`}
                  sub={`${activeMethod.correct_directions}/${activeMethod.verified} correct`}
                  tone={activeMethod.directional_accuracy > (bestGuess ?? 50) ? 'good' : 'bad'}
                />
                <MetricBox
                  label="RMSE"
                  value={activeMethod.rmse} format={(value) => `$${value.toFixed(2)}`}
                  sub="Root Mean Squared Error"
                  tone="neutral"
                />
                <MetricBox
                  label="MAE"
                  value={activeMethod.mae} format={(value) => `$${value.toFixed(2)}`}
                  sub={accuracy.baseline ? `No-change guess: $${accuracy.baseline.no_change_mae.toFixed(2)}` : 'Mean Absolute Error'}
                  tone={accuracy.baseline && activeMethod.mae < accuracy.baseline.no_change_mae ? 'good' : 'neutral'}
                />
                <MetricBox
                  label="MAPE"
                  value={activeMethod.mape} format={(value) => `${value.toFixed(2)}%`}
                  sub={`${activeMethod.total_predictions} days tested`}
                  tone={activeMethod.mape < 5 ? 'good' : 'neutral'}
                />
              </Stagger>

              <div className="text-center text-xs text-gray-500">
                Method: {activeMethod.method}
              </div>

              {comparisonRows.length > 0 ? (
                <Reveal key={`${asset}-${selectedMethod}`} className="card">
                  <h2 className="text-sm font-semibold text-white">Predicted vs Actual (last {comparisonRows.length} sessions)</h2>
                  <ChartLegend
                    className="my-3"
                    items={[{ label: 'Actual', color: CHART.ink }, { label: 'Predicted', color: CHART.blue, dashed: true }, { label: 'Close before', color: CHART.quiet }]}
                  />
                  <ResponsiveContainer width="100%" height={280}>
                    <ComposedChart data={comparisonRows} syncId="forecasts" margin={{ top: 8, right: 28, bottom: 4, left: 0 }}>
                      <CartesianGrid stroke={CHART.grid} vertical={false} />
                      <XAxis dataKey="date" {...axisProps} minTickGap={40} tickFormatter={formatLogDay} />
                      <YAxis {...axisProps} tickFormatter={formatAxisPrice} width={60} domain={['auto', 'auto']} />
                      <Tooltip content={<LogTooltip />} cursor={crosshair} isAnimationActive={false} />
                      <Line type="monotone" dataKey="current_close" stroke={CHART.quiet} strokeWidth={1} dot={false} {...chartMotion} />
                      <Line type="monotone" dataKey="actual_close" stroke={CHART.ink} strokeWidth={2} dot={false} {...chartMotion} />
                      <Line type="monotone" dataKey="predicted_close" stroke={CHART.blue} strokeWidth={2} strokeDasharray="5 3" dot={false} {...chartMotion} />
                    </ComposedChart>
                  </ResponsiveContainer>

                  <h2 className="mt-6 text-sm font-semibold text-white">Size of each miss</h2>
                  <ChartLegend className="my-3" items={[{ label: 'Direction right', color: CHART.up, block: true }, { label: 'Direction wrong', color: CHART.down, block: true }]} />
                  <ResponsiveContainer width="100%" height={150}>
                    <ComposedChart data={comparisonRows} syncId="forecasts" margin={{ top: 4, right: 28, bottom: 4, left: 0 }}>
                      <CartesianGrid stroke={CHART.grid} vertical={false} />
                      <XAxis dataKey="date" {...axisProps} minTickGap={40} tickFormatter={formatLogDay} />
                      <YAxis {...axisProps} width={60} tickFormatter={formatAxisPrice} />
                      <Tooltip content={() => null} cursor={{ fill: CHART.ink, fillOpacity: 0.06 }} isAnimationActive={false} />
                      <Bar dataKey="error" maxBarSize={10} {...chartMotion}>
                        {comparisonRows.map((row, index) => <Cell key={index} fill={row.was_correct_direction ? CHART.up : CHART.down} fillOpacity={0.75} />)}
                      </Bar>
                    </ComposedChart>
                  </ResponsiveContainer>
                </Reveal>
              ) : null}

              {comparisonRows.length > 0 ? <ForecastLog rows={comparisonRows} /> : null}
            </>
          ) : (
            <div className="card py-12 text-center">
              <Gauge className="mx-auto mb-3 h-10 w-10 text-yellow-400" />
              <p className="text-sm text-white">The selected model does not have a benchmark result yet.</p>
              <p className="mt-1 text-xs text-gray-500">{activeMethod?.reason ?? 'Try another asset or period.'}</p>
            </div>
          )}

          {backtest ? (
            <Reveal className="card">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                <Sparkles className="h-4 w-4 text-accent-blue" />
                Baseline Technical Backtest
              </h2>
              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Total trades', val: backtest.total_trades ?? backtest.strategy_metrics?.total_trades },
                  { label: 'Win rate', val: backtest.win_rate != null ? `${(backtest.win_rate * 100).toFixed(1)}%` : '—' },
                  {
                    label: 'Total return',
                    val: backtest.total_return_pct != null
                      ? `${backtest.total_return_pct.toFixed(2)}%`
                      : backtest.strategy_metrics?.annualised_return_pct != null
                        ? `${backtest.strategy_metrics.annualised_return_pct.toFixed(2)}%`
                        : '—',
                  },
                  { label: 'Sharpe', val: backtest.sharpe_ratio?.toFixed(2) ?? backtest.strategy_metrics?.sharpe_ratio?.toFixed(2) ?? '—' },
                ].map((item) => (
                  <div key={item.label} className="panel-hover p-3 text-center">
                    <p className="text-xs text-gray-400">{item.label}</p>
                    <p className="mt-0.5 text-base font-bold text-white">{item.val ?? '—'}</p>
                  </div>
                ))}
              </div>
              {backtest.equity_curve?.length > 0 ? (
                <ResponsiveContainer width="100%" height={180}>
                  <ComposedChart data={backtest.equity_curve} margin={{ top: 4, right: 28, bottom: 4, left: 8 }}>
                    <CartesianGrid stroke={CHART.grid} vertical={false} />
                    <XAxis dataKey="date" {...axisProps} minTickGap={40} tickFormatter={dayFormatter(backtest.equity_curve[0]?.date, backtest.equity_curve.at(-1)?.date)} />
                    <YAxis {...axisProps} width={40} domain={['auto', 'auto']} />
                    <Tooltip content={<EquityTooltip />} cursor={crosshair} isAnimationActive={false} />
                    <ReferenceLine y={100} stroke={CHART.quiet} strokeDasharray="3 3" />
                    <Line type="monotone" dataKey="equity" name="Equity" stroke={CHART.up} strokeWidth={2} dot={false} {...chartMotion} />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : null}
            </Reveal>
          ) : null}
        </>
      ) : null}

      <DirectionCheckTable highlight={asset} isAdmin={user?.role === 'admin'} />
    </div>
  )
}
