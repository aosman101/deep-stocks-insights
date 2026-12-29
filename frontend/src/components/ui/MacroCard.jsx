import { followPointer } from '../../lib/spotlight'
import AnimatedNumber from '../motion/AnimatedNumber'

const SERIES_META = {
  fed_rate:     { label: 'Fed Rate',     unit: '%', desc: 'Federal Funds Rate', about: 'What banks pay to borrow overnight. Higher rates usually weigh on shares and crypto.' },
  cpi_yoy:      { label: 'CPI (YoY)',    unit: '%', desc: 'Consumer Price Index', about: 'How much prices rose in a year. High inflation makes rate cuts less likely.' },
  treasury_10y: { label: '10Y Treasury', unit: '%', desc: '10-Year Yield', about: 'What the US pays to borrow for ten years. Rising yields can pressure growth shares.' },
  dxy:          { label: 'DXY',          unit: '',  desc: 'US Dollar Index', about: 'The dollar against other currencies. A strong dollar often weighs on gold and crypto.' },
  gdp_growth:   { label: 'GDP Growth',   unit: '%', desc: 'Quarterly GDP Growth', about: 'How fast the US economy is growing.' },
  unemployment: { label: 'Unemployment', unit: '%', desc: 'Unemployment Rate', about: 'The share of people looking for work. A quick rise can signal a slowdown.' },
  vix:          { label: 'VIX',          unit: '',  desc: 'Volatility Index', about: 'How much movement traders expect in US shares. Above 30 is usually a nervous market.' },
}

/** One economic figure. Pointing at it, or focusing it, explains what it means. */
export default function MacroCard({ seriesId, value }) {
  const meta = SERIES_META[seriesId] ?? { label: seriesId, unit: '', desc: '', about: '' }
  return (
    <div tabIndex={0} onPointerMove={followPointer} className="card-hover spotlight group h-full min-h-[9rem] overflow-hidden">
      <p className="eyebrow">{meta.label}</p>
      <p className="truncate text-[11px] text-parchment-muted">{meta.desc}</p>
      <p className="mt-3 font-display font-semibold text-3xl leading-none text-parchment tabular-nums transition-transform duration-300 group-hover:-translate-y-0.5">
        <AnimatedNumber value={value} from={0} format={(number) => `${number.toFixed(2)}${meta.unit}`} />
      </p>
      <p
        className="!absolute inset-x-0 bottom-0 translate-y-full border-t border-ember-500/40 bg-surface-card px-4 py-3 text-[11px] leading-snug text-parchment-dim transition-transform duration-300 ease-out group-hover:translate-y-0 group-focus-visible:translate-y-0"
      >
        {meta.about}
      </p>
    </div>
  )
}
