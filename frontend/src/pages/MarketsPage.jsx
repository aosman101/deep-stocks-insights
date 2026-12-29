/** One asset, three views of it: where it could go, where it has been, and how good the models are. */
import { Suspense, lazy, useEffect } from 'react'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import PriceFlash from '../components/motion/PriceFlash'
import AssetSelector from '../components/ui/AssetSelector'
import PageHeader from '../components/ui/PageHeader'
import SegmentedControl from '../components/ui/SegmentedControl'
import { SkeletonChart } from '../components/ui/Skeleton'
import { useParam } from '../hooks/useParam'
import { useQuotes } from '../hooks/useQuotes'
import { formatChartPrice } from '../lib/chart'
import { DEFAULT_PREDICT_ASSET } from '../lib/predictConfig'

export const VIEWS = [
  { value: 'forecast', label: 'Forecast' },
  { value: 'chart', label: 'Chart' },
  { value: 'record', label: 'Track record' },
]
const load = {
  forecast: () => import('../components/markets/ForecastPanel'),
  chart: () => import('../components/markets/ChartPanel'),
  record: () => import('../components/markets/TrackRecordPanel'),
}
const PANELS = Object.fromEntries(Object.entries(load).map(([view, get]) => [view, lazy(get)]))

let lastAsset = DEFAULT_PREDICT_ASSET   // so the menu link reopens the asset you were looking at

export default function MarketsPage() {
  const [chosen, setAsset] = useParam('asset', lastAsset)
  const [view, setView] = useParam('view', 'forecast', VIEWS.map((item) => item.value))
  const asset = chosen.toUpperCase()
  const quote = useQuotes([asset]).quotes[asset]
  const change = quote?.change_24h_pct
  const Panel = PANELS[view]

  useEffect(() => { lastAsset = asset }, [asset])
  useEffect(() => {   // fetch the other tabs' code once this one is up, so switching is instant
    const timer = setTimeout(() => Object.values(load).forEach((get) => get().catch(() => {})), 1500)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Markets"
        description="Choose an asset once, then see its likely range, its price history and how well the models have done."
      >
        <AssetSelector value={asset} onChange={setAsset} />
      </PageHeader>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div key={asset} className="flex animate-rise flex-wrap items-baseline gap-x-5 gap-y-1">
          <h2 className="headline text-5xl leading-none">{asset}</h2>
          <PriceFlash value={quote?.price} className="font-mono text-2xl text-parchment">
            <AnimatedNumber value={quote?.price} format={(value) => `$${formatChartPrice(value)}`} />
          </PriceFlash>
          {change != null && (
            <p className={`font-mono text-sm ${change >= 0 ? 'text-bull' : 'text-bear'}`}>
              {change >= 0 ? '▲ +' : '▼ '}{change.toFixed(2)}% today
            </p>
          )}
        </div>
        <SegmentedControl label="View" size="lg" options={VIEWS} value={view} onChange={setView} />
      </div>

      <Suspense fallback={<div className="card"><SkeletonChart height={320} /></div>}>
        <Panel asset={asset} quote={quote} />
      </Suspense>
    </div>
  )
}
