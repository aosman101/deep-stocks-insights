import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { agentApi, marketApi } from '../services/api'
import { useToast } from '../context/ToastContext'
import {
  BarChart3,
  Bot,
  Brain,
  ChevronRight,
  DollarSign,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import DecisionJournal from '../components/agent/DecisionJournal'
import EquityCurve from '../components/agent/EquityCurve'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import Modal from '../components/ui/Modal'
import PageHeader from '../components/ui/PageHeader'
import SegmentedControl from '../components/ui/SegmentedControl'
import SliderField from '../components/ui/SliderField'
import { PageSkeleton } from '../components/ui/Skeleton'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import { Reveal, Stagger, StaggerItem } from '../components/motion/Reveal'
import { formatDate, formatMoney, formatPercent } from '../lib/agentFormat'
import { SPRING } from '../lib/motion'

const DEFAULT_FORM = {
  name: '',
  assets: 'BTC,GOLD',
  initial_capital: 10000,
  risk_pct: 2,   // sent to the server as a fraction
  max_open_trades: 5,
  notes: '',
}

const STATUS_STYLES = {
  running: 'bg-green-400/10 text-green-400 border border-green-400/20',
  paused: 'bg-yellow-400/10 text-yellow-400 border border-yellow-400/20',
  stopped: 'bg-red-400/10 text-red-400 border border-red-400/20',
}

function normalizeAssets(rawAssets) {
  return rawAssets
    .split(',')
    .map(asset => asset.trim().toUpperCase())
    .filter(Boolean)
    .join(',')
}

function SessionStatusPill({ status }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${STATUS_STYLES[status] ?? STATUS_STYLES.paused}`}>
      {status === 'running' && (
        <span className="relative mr-1.5 flex h-1.5 w-1.5" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-green-400" />
        </span>
      )}
      {status}
    </span>
  )
}

function TradeStatusPill({ status }) {
  const className = status === 'open'
    ? 'border border-ember-400/20 bg-ember-400/10 text-ember-400'
    : 'border border-surface-ring bg-surface-hover text-parchment-dim'

  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${className}`}>
      {status}
    </span>
  )
}

function MetricCard({ label, value, format, subtext, icon: Icon, tone = 'text-parchment' }) {
  return (
    <StaggerItem className="panel-hover p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-gray-500">{label}</span>
        {Icon ? <Icon className={`h-4 w-4 ${tone}`} /> : null}
      </div>
      <div className={`font-display text-3xl font-light ${tone}`}><AnimatedNumber value={value} from={0} format={format} /></div>
      <div className="mt-1 text-xs text-gray-500">{subtext}</div>
    </StaggerItem>
  )
}

function EmptyState({ title, body, actionLabel, onAction }) {
  return (
    <div className="card flex min-h-[280px] flex-col items-center justify-center text-center">
      <Bot className="float mb-4 h-12 w-12 text-ember-500" strokeWidth={1.2} />
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <p className="mt-2 max-w-md text-sm text-gray-400">{body}</p>
      {actionLabel ? (
        <button onClick={onAction} className="btn-primary mt-6">
          <Plus className="h-4 w-4" />
          {actionLabel}
        </button>
      ) : null}
    </div>
  )
}

function CreateSessionModal({ open, onClose, onCreate }) {
  const [form, setForm] = useState(DEFAULT_FORM)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) {
      setForm(DEFAULT_FORM)
      setSubmitting(false)
    }
  }, [open])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSubmitting(true)

    const { risk_pct: riskPct, ...rest } = form
    const created = await onCreate({
      ...rest,
      assets: normalizeAssets(form.assets),
      initial_capital: Number(form.initial_capital),
      risk_per_trade: Number(riskPct) / 100,
      max_open_trades: Number(form.max_open_trades),
    })

    setSubmitting(false)
    if (created) onClose()
  }

  return (
    <Modal
      open={open} onClose={onClose} title="Create Agent Session"
      description="Set up a paper-trading session with a fixed risk budget. No real money is used."
    >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label" htmlFor="session-name">Session Name</label>
            <input
              id="session-name"
              data-autofocus
              className="input mt-1"
              value={form.name}
              onChange={(event) => setForm(current => ({ ...current, name: event.target.value }))}
              placeholder="Macro swing basket"
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="session-assets">Assets</label>
            <input
              id="session-assets"
              className="input mt-1"
              value={form.assets}
              onChange={(event) => setForm(current => ({ ...current, assets: event.target.value }))}
              placeholder="BTC,GOLD,TSLA"
              required
            />
            <p className="mt-1 text-xs text-gray-500">Comma-separated symbols, for example `BTC,GOLD,TSLA`.</p>
          </div>

          <SliderField
            label="Starting paper money" prefix="$" min={100} max={100000} step={100} value={form.initial_capital}
            onChange={(value) => setForm(current => ({ ...current, initial_capital: value }))}
          />
          <SliderField
            label="Risk per trade, as a share of the money" suffix="%" min={0.5} max={10} step={0.1} inputMax={10} value={form.risk_pct}
            onChange={(value) => setForm(current => ({ ...current, risk_pct: value }))}
          />
          <SliderField
            label="Most trades open at once" min={1} max={20} step={1} inputMax={20} value={form.max_open_trades}
            onChange={(value) => setForm(current => ({ ...current, max_open_trades: value }))}
          />

          <div>
            <label className="label" htmlFor="session-notes">Notes</label>
            <textarea
              id="session-notes"
              rows={3}
              className="input mt-1 resize-none"
              value={form.notes}
              onChange={(event) => setForm(current => ({ ...current, notes: event.target.value }))}
              placeholder="Optional context for this strategy."
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-ghost">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Create Session
            </button>
          </div>
        </form>
    </Modal>
  )
}

function TradesTable({ trades, closingTradeId, onCloseTrade }) {
  if (!trades.length) {
    return <p className="py-10 text-center text-sm text-gray-500">No trades match this filter yet.</p>
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[880px] text-sm">
        <thead>
          <tr className="border-b border-surface-border text-left text-xs uppercase tracking-wider text-gray-500">
            <th className="px-2 py-3">Asset</th>
            <th className="px-2 py-3">Side</th>
            <th className="px-2 py-3 text-right">Entry</th>
            <th className="px-2 py-3 text-right">Exit</th>
            <th className="px-2 py-3 text-right">Quantity</th>
            <th className="px-2 py-3 text-right">P&L</th>
            <th className="px-2 py-3">Opened</th>
            <th className="px-2 py-3">Status</th>
            <th className="px-2 py-3">Action</th>
          </tr>
        </thead>
        <tbody>
          {trades.map((trade) => {
            const pnlClass =
              trade.pnl > 0 ? 'text-green-400' :
              trade.pnl < 0 ? 'text-red-400' :
              'text-gray-400'

            return (
              <tr key={trade.id} className="animate-fade-in border-b border-surface-border/60 text-gray-300 transition-colors hover:bg-surface-hover/50">
                <td className="px-2 py-3 font-medium text-white">{trade.asset}</td>
                <td className="px-2 py-3">
                  <span className={trade.side === 'buy' ? 'text-green-400' : 'text-red-400'}>
                    {trade.side.toUpperCase()}
                  </span>
                </td>
                <td className="px-2 py-3 text-right">{formatMoney(trade.entry_price)}</td>
                <td className="px-2 py-3 text-right">{trade.exit_price ? formatMoney(trade.exit_price) : '—'}</td>
                <td className="px-2 py-3 text-right">{trade.quantity?.toFixed(4) ?? '—'}</td>
                <td className={`px-2 py-3 text-right font-medium ${pnlClass}`}>
                  {trade.pnl == null ? '—' : formatMoney(trade.pnl)}
                </td>
                <td className="px-2 py-3 text-xs text-gray-500">{formatDate(trade.opened_at)}</td>
                <td className="px-2 py-3">
                  <TradeStatusPill status={trade.status} />
                </td>
                <td className="px-2 py-3">
                  {trade.status === 'open' ? (
                    <button
                      onClick={() => onCloseTrade(trade)}
                      disabled={closingTradeId === trade.id}
                      className="btn-ghost px-3 py-1.5 text-xs"
                    >
                      {closingTradeId === trade.id ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3.5 w-3.5" />}
                      Close
                    </button>
                  ) : (
                    <span className="text-xs text-gray-500">{trade.exit_reason || 'Closed'}</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function SessionDetail({ sessionId, onBack, onSessionsChanged }) {
  const [session, setSession] = useState(null)
  const [stats, setStats] = useState(null)
  const [trades, setTrades] = useState([])
  const [equity, setEquity] = useState([])
  const [decisions, setDecisions] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [tradeFilter, setTradeFilter] = useState('all')
  const [runningCycle, setRunningCycle] = useState(false)
  const [actionName, setActionName] = useState('')
  const [closingTradeId, setClosingTradeId] = useState(null)
  const [confirming, setConfirming] = useState(null)
  const addToast = useToast()

  const loadSession = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    else setRefreshing(true)

    try {
      const tradeStatus = tradeFilter === 'all' ? undefined : tradeFilter
      const [sessionResponse, statsResponse, tradesResponse, equityResponse, decisionsResponse] = await Promise.all([
        agentApi.getSession(sessionId),
        agentApi.getStats(sessionId),
        agentApi.getTrades(sessionId, tradeStatus),
        agentApi.getEquity(sessionId),
        agentApi.getDecisions(sessionId, 75),
      ])

      setSession(sessionResponse.data)
      setStats(statsResponse.data)
      setTrades(tradesResponse.data ?? [])
      setEquity(
        (equityResponse.data ?? []).map((point) => ({
          ...point,
          timestampLabel: formatDate(point.timestamp),
        }))
      )
      setDecisions(decisionsResponse.data ?? [])
    } catch (error) {
      addToast(error.response?.data?.detail || 'Failed to load agent session', 'error')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [addToast, sessionId, tradeFilter])

  // Only the first load replaces the page with a placeholder; changing the trade filter does not.
  const loadedId = useRef(null)
  useEffect(() => {
    loadSession(loadedId.current !== sessionId)
    loadedId.current = sessionId
  }, [loadSession, sessionId])

  const syncParentSessions = async () => {
    if (onSessionsChanged) await onSessionsChanged()
  }

  const handleStatusChange = async (nextStatus) => {
    if (!session) return
    setActionName(nextStatus)
    try {
      await agentApi.updateSession(session.id, { status: nextStatus })
      await Promise.all([loadSession(), syncParentSessions()])
      addToast(`Session ${nextStatus}`, 'success')
    } catch (error) {
      addToast(error.response?.data?.detail || 'Failed to update session', 'error')
    } finally {
      setActionName('')
    }
  }

  const handleRunCycle = async () => {
    if (!session) return
    setRunningCycle(true)
    try {
      const response = await agentApi.runCycle(session.id)
      const result = response.data ?? {}
      addToast(
        `Cycle complete: ${result.opened?.length || 0} opened, ${result.closed?.length || 0} closed`,
        'success'
      )
      await Promise.all([loadSession(), syncParentSessions()])
    } catch (error) {
      addToast(error.response?.data?.detail || 'Cycle failed', 'error')
    } finally {
      setRunningCycle(false)
    }
  }

  const askToDelete = () => setConfirming({
    title: `Delete “${session.name}”?`,
    body: 'This removes the paper-trading session and its open positions. It cannot be undone.',
    action: 'Delete session',
    onConfirm: handleDeleteSession,
  })

  const handleDeleteSession = async () => {
    if (!session) return
    setActionName('delete')
    try {
      await agentApi.deleteSession(session.id)
      addToast('Session deleted', 'success')
      await syncParentSessions()
      onBack()
    } catch (error) {
      addToast(error.response?.data?.detail || 'Failed to delete session', 'error')
    } finally {
      setActionName('')
    }
  }

  const handleCloseTrade = async (trade) => {
    if (!session) return
    setClosingTradeId(trade.id)
    try {
      const quoteResponse = await marketApi.getLiveQuote(trade.asset)
      await agentApi.closeTrade(session.id, trade.id, {
        exit_price: quoteResponse.data?.price,
      })
      addToast(`Closed ${trade.asset} at market`, 'success')
      await Promise.all([loadSession(), syncParentSessions()])
    } catch (error) {
      addToast(error.response?.data?.detail || 'Failed to close trade', 'error')
    } finally {
      setClosingTradeId(null)
    }
  }

  if (loading) {
    return (
      <PageSkeleton />
    )
  }

  if (!session) {
    return (
      <EmptyState
        title="Session unavailable"
        body="This session could not be loaded. It may have been deleted or the backend rejected the request."
        actionLabel="Back to sessions"
        onAction={onBack}
      />
    )
  }

  const sessionTone = stats?.total_pnl >= 0 ? 'text-green-400' : 'text-red-400'

  return (
    <div className="space-y-6">
      <div className="card overflow-hidden p-0">
        <div className="border-b border-surface-border px-5 py-5">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <button onClick={onBack} className="mb-4 block text-sm text-parchment-muted transition-colors hover:text-ember-400">
                ← Back to sessions
              </button>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="headline text-4xl leading-none">{session.name}</h1>
                <SessionStatusPill status={session.status} />
              </div>
              <p className="mt-2 max-w-2xl text-sm text-gray-400">
                Monitoring {session.assets} with {formatPercent(session.risk_per_trade * 100, 1)} risk per trade and up to {session.max_open_trades} concurrent positions.
              </p>
              {session.notes ? <p className="mt-3 text-sm text-gray-500">{session.notes}</p> : null}
            </div>

            <div className="flex flex-wrap gap-2 lg:justify-end">
              <button onClick={() => loadSession()} disabled={refreshing} className="btn-ghost">
                {refreshing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Refresh
              </button>
              {session.status === 'running' ? (
                <button onClick={() => handleStatusChange('paused')} disabled={actionName === 'paused'} className="btn-ghost">
                  {actionName === 'paused' ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Pause className="h-4 w-4" />}
                  Pause
                </button>
              ) : (
                <button onClick={() => handleStatusChange('running')} disabled={actionName === 'running'} className="btn-primary">
                  {actionName === 'running' ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  {session.status === 'stopped' ? 'Restart' : 'Resume'}
                </button>
              )}
              {session.status !== 'stopped' ? (
                <button onClick={() => handleStatusChange('stopped')} disabled={actionName === 'stopped'} className="btn-ghost">
                  {actionName === 'stopped' ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}
                  Stop
                </button>
              ) : null}
              <button onClick={askToDelete} disabled={actionName === 'delete'} className="btn-danger">
                {actionName === 'delete' ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                Delete
              </button>
            </div>
          </div>
        </div>

        <div className="grid gap-4 px-5 py-5 lg:grid-cols-[1.7fr,1fr]">
          <Stagger className="grid gap-4 sm:grid-cols-2">
            <MetricCard
              label="Current Capital"
              value={stats?.current_capital} format={formatMoney}
              subtext={`Started with ${formatMoney(session.initial_capital)}`}
              icon={DollarSign}
            />
            <MetricCard
              label="Total P&L"
              value={stats?.total_pnl} format={formatMoney}
              subtext={`${stats?.total_trades ?? 0} closed trades recorded`}
              icon={stats?.total_pnl >= 0 ? TrendingUp : TrendingDown}
              tone={sessionTone}
            />
            <MetricCard
              label="Win Rate"
              value={stats?.win_rate} format={(value) => formatPercent(value)}
              subtext={`${stats?.winners ?? 0} winners / ${stats?.losers ?? 0} losers`}
              icon={BarChart3}
            />
            <MetricCard
              label="Open Trades"
              value={stats?.open_trades}
              subtext={`Max open limit: ${session.max_open_trades}`}
              icon={Bot}
            />
          </Stagger>

          <div className="relative overflow-hidden border border-surface-border bg-surface-deep/40 px-4 py-4">
            {runningCycle && <span className="scan-line" aria-hidden="true" />}
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500">Cycle Controls</p>
                <h2 className="mt-1 text-lg font-semibold text-white">Run Agent</h2>
              </div>
              <Bot className="h-5 w-5 text-accent-blue" />
            </div>
            <p className="text-sm text-gray-400">
              Manual runs trigger one decision cycle across all configured assets using the latest prediction and market data.
            </p>
            <button
              onClick={handleRunCycle}
              disabled={runningCycle || session.status !== 'running'}
              className="btn-primary mt-4 w-full"
            >
              {runningCycle ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {runningCycle ? 'Reading the markets…' : session.status === 'running' ? 'Run Cycle Now' : 'Resume Session to Run'}
            </button>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-gray-500">
              <div className="rounded-xl bg-surface-hover px-3 py-2">
                <div className="uppercase tracking-wider">Created</div>
                <div className="mt-1 text-sm text-white">{formatDate(session.created_at)}</div>
              </div>
              <div className="rounded-xl bg-surface-hover px-3 py-2">
                <div className="uppercase tracking-wider">Return</div>
                <div className={`mt-1 text-sm ${stats?.return_pct >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                  {formatPercent(stats?.return_pct, 2)}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.6fr,1fr]">
        <div className="card">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white">Equity Curve</h2>
              <p className="text-sm text-gray-500">Portfolio snapshots captured after each cycle.</p>
            </div>
          </div>

          {equity.length > 1 ? (
            <EquityCurve points={equity} start={session.initial_capital} />
          ) : (
            <div className="flex h-[260px] items-center justify-center rounded-2xl border border-dashed border-surface-border text-sm text-gray-500">
              Run at least one cycle to start drawing the equity curve.
            </div>
          )}
        </div>

        <div className="card">
          <h2 className="text-lg font-semibold text-white">Session Configuration</h2>
          <div className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-surface-hover px-4 py-3">
              <span className="text-gray-500">Strategy</span>
              <span className="font-medium text-white">{session.strategy}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-surface-hover px-4 py-3">
              <span className="text-gray-500">Tracked Assets</span>
              <span className="font-medium text-white">{session.assets}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-surface-hover px-4 py-3">
              <span className="text-gray-500">Risk Per Trade</span>
              <span className="font-medium text-white">{formatPercent(session.risk_per_trade * 100, 1)}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-surface-hover px-4 py-3">
              <span className="text-gray-500">Max Open Trades</span>
              <span className="font-medium text-white">{session.max_open_trades}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-surface-hover px-4 py-3">
              <span className="text-gray-500">Stopped At</span>
              <span className="font-medium text-white">{formatDate(session.stopped_at)}</span>
            </div>
          </div>
        </div>
      </div>

      <Reveal className="card">
        <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Brain className="h-5 w-5 text-accent-blue" />
              <h2 className="text-lg font-semibold text-white">Decision Journal</h2>
            </div>
            <p className="mt-1 text-sm text-gray-500">Open, hold, and skip calls with memory adjustments and resolved outcomes.</p>
          </div>
          <div className="rounded-full border border-surface-border px-3 py-1 text-xs font-medium text-gray-400">
            {decisions.length} recent decisions
          </div>
        </div>
        <DecisionJournal decisions={decisions} />
      </Reveal>

      <div className="card">
        <div className="mb-4 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Trade History</h2>
            <p className="text-sm text-gray-500">Review open positions and closed outcomes for this agent.</p>
          </div>
          <SegmentedControl
            size="sm" label="Show trades" value={tradeFilter} onChange={setTradeFilter}
            options={[{ value: 'all', label: 'All' }, { value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }]}
          />
        </div>

        <TradesTable trades={trades} closingTradeId={closingTradeId} onCloseTrade={handleCloseTrade} />
      </div>
      <ConfirmDialog request={confirming} onClose={() => setConfirming(null)} />
    </div>
  )
}

function SessionCard({ session, onOpen, onDelete, onChangeStatus, actionId }) {
  const isRunning = session.status === 'running'

  return (
    <div className="card-hover p-0">
      <div className="flex flex-col gap-4 px-5 py-5 lg:flex-row lg:items-center">
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold text-white">{session.name}</h2>
            <SessionStatusPill status={session.status} />
          </div>
          <p className="mt-2 text-sm text-gray-400">
            {session.assets} · {formatPercent(session.risk_per_trade * 100, 1)} risk per trade · max {session.max_open_trades} open trades
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-surface-hover px-3 py-3">
              <div className="text-xs uppercase tracking-wider text-gray-500">Capital</div>
              <div className="mt-1 text-sm font-medium text-white">{formatMoney(session.current_capital)}</div>
            </div>
            <div className="rounded-xl bg-surface-hover px-3 py-3">
              <div className="text-xs uppercase tracking-wider text-gray-500">Created</div>
              <div className="mt-1 text-sm font-medium text-white">{formatDate(session.created_at)}</div>
            </div>
            <div className="rounded-xl bg-surface-hover px-3 py-3">
              <div className="text-xs uppercase tracking-wider text-gray-500">Strategy</div>
              <div className="mt-1 text-sm font-medium text-white">{session.strategy}</div>
            </div>
          </div>
          {session.notes ? <p className="mt-3 text-sm text-gray-500">{session.notes}</p> : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <button
            onClick={() => onChangeStatus(session, isRunning ? 'paused' : 'running')}
            disabled={actionId === `${session.id}:${isRunning ? 'paused' : 'running'}`}
            className={isRunning ? 'btn-ghost' : 'btn-primary'}
          >
            {actionId === `${session.id}:${isRunning ? 'paused' : 'running'}` ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : isRunning ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {isRunning ? 'Pause' : session.status === 'stopped' ? 'Restart' : 'Resume'}
          </button>

          {session.status !== 'stopped' ? (
            <button
              onClick={() => onChangeStatus(session, 'stopped')}
              disabled={actionId === `${session.id}:stopped`}
              className="btn-ghost"
            >
              {actionId === `${session.id}:stopped` ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}
              Stop
            </button>
          ) : null}

          <button
            onClick={() => onDelete(session)}
            disabled={actionId === `${session.id}:delete`}
            className="btn-danger"
          >
            {actionId === `${session.id}:delete` ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            Delete
          </button>

          <button onClick={() => onOpen(session.id)} className="btn-ghost">
            Open
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )
}

export default function AgentPage() {
  const [sessions, setSessions] = useState([])
  const [loading, setLoading] = useState(true)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [selectedSessionId, setSelectedSessionId] = useState(null)
  const [actionId, setActionId] = useState('')
  const [confirming, setConfirming] = useState(null)
  const addToast = useToast()

  const loadSessions = useCallback(async () => {
    try {
      const response = await agentApi.getSessions()
      setSessions(response.data ?? [])
    } catch (error) {
      addToast(error.response?.data?.detail || 'Failed to load agent sessions', 'error')
      setSessions([])
    } finally {
      setLoading(false)
    }
  }, [addToast])

  useEffect(() => {
    loadSessions()
  }, [loadSessions])

  const overview = useMemo(() => {
    const trackedAssets = new Set()
    let capital = 0

    sessions.forEach((session) => {
      capital += session.current_capital || 0
      session.assets.split(',').map(asset => asset.trim()).filter(Boolean).forEach(asset => trackedAssets.add(asset))
    })

    return {
      running: sessions.filter(session => session.status === 'running').length,
      paused: sessions.filter(session => session.status === 'paused').length,
      totalCapital: capital,
      trackedAssets: trackedAssets.size,
    }
  }, [sessions])

  const handleCreate = async (form) => {
    try {
      await agentApi.createSession(form)
      addToast('Session created', 'success')
      await loadSessions()
      return true
    } catch (error) {
      addToast(error.response?.data?.detail || 'Failed to create session', 'error')
      return false
    }
  }

  const handleChangeStatus = async (session, nextStatus) => {
    const nextActionId = `${session.id}:${nextStatus}`
    setActionId(nextActionId)

    try {
      await agentApi.updateSession(session.id, { status: nextStatus })
      addToast(`Session ${nextStatus}`, 'success')
      await loadSessions()
    } catch (error) {
      addToast(error.response?.data?.detail || 'Failed to update session', 'error')
    } finally {
      setActionId('')
    }
  }

  const askToDelete = (session) => setConfirming({
    title: `Delete “${session.name}”?`,
    body: 'This removes the session, its trades and its history. It cannot be undone.',
    action: 'Delete session',
    onConfirm: () => handleDelete(session),
  })

  const handleDelete = async (session) => {
    const nextActionId = `${session.id}:delete`
    setActionId(nextActionId)

    try {
      await agentApi.deleteSession(session.id)
      addToast('Session deleted', 'success')
      if (selectedSessionId === session.id) setSelectedSessionId(null)
      await loadSessions()
    } catch (error) {
      addToast(error.response?.data?.detail || 'Failed to delete session', 'error')
    } finally {
      setActionId('')
    }
  }

  if (loading) {
    return (
      <PageSkeleton />
    )
  }

  if (selectedSessionId) {
    return (
      <SessionDetail
        sessionId={selectedSessionId}
        onBack={() => setSelectedSessionId(null)}
        onSessionsChanged={loadSessions}
      />
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Agent desk" icon={Bot} title="One control room," accent="many agents"
        description="Create paper-trading sessions, run them by hand, and follow every decision they make. No real money is used."
      >
        <button type="button" onClick={loadSessions} className="btn-ghost"><RefreshCw className="h-4 w-4" /> Refresh</button>
        <button type="button" onClick={() => setShowCreateModal(true)} className="btn-primary"><Plus className="h-4 w-4" /> New Session</button>
      </PageHeader>

        <Stagger className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Running Sessions"
            value={overview.running}
            subtext={`${overview.paused} paused or stopped sessions`}
            icon={Bot}
          />
          <MetricCard
            label="Paper Capital"
            value={overview.totalCapital} format={formatMoney}
            subtext="Combined current capital across all sessions"
            icon={DollarSign}
          />
          <MetricCard
            label="Tracked Assets"
            value={overview.trackedAssets}
            subtext="Unique symbols covered by active configurations"
            icon={BarChart3}
          />
          <MetricCard
            label="Session Count"
            value={sessions.length}
            subtext="Create multiple strategies and compare them side by side"
            icon={TrendingUp}
          />
        </Stagger>

      {sessions.length === 0 ? (
        <EmptyState
          title="No agent sessions yet"
          body="Create a session, choose its assets and how much it may risk, then run a cycle to see what it decides and why."
          actionLabel="Create Session"
          onAction={() => setShowCreateModal(true)}
        />
      ) : (
        <div className="space-y-4">
          <AnimatePresence initial={false} mode="popLayout">
          {sessions.map((session) => (
            <motion.div
              key={session.id} layout transition={SPRING}
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -40, transition: { duration: 0.2 } }}
            >
            <SessionCard
              session={session}
              onOpen={setSelectedSessionId}
              onDelete={askToDelete}
              onChangeStatus={handleChangeStatus}
              actionId={actionId}
            />
            </motion.div>
          ))}
          </AnimatePresence>
        </div>
      )}

      <ConfirmDialog request={confirming} onClose={() => setConfirming(null)} />

      <CreateSessionModal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onCreate={handleCreate}
      />
    </div>
  )
}
