import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ExternalLink } from 'lucide-react'
import Expandable from '../motion/Expandable'
import { marketName, timeAgo } from '../../lib/world'

function Story({ story, rank }) {
  const [open, setOpen] = useState(false)
  const lead = rank === 1
  return (
    <li className="grid grid-cols-[2rem_1fr] gap-x-3 py-5 first:pt-1 last:pb-1 sm:grid-cols-[2.5rem_1fr]">
      <span className="font-mono text-lg leading-7 text-parchment-faint" aria-hidden="true">{rank}</span>
      <div className="min-w-0">
        <p className="text-xs text-parchment-muted">
          {[story.place, story.topic, timeAgo(story.published_at)].filter(Boolean).join(' · ')}
        </p>
        <a
          href={story.url} target="_blank" rel="noreferrer"
          className={`mt-1 block font-display font-semibold leading-snug text-white transition-colors hover:text-ember-300 ${lead ? 'text-2xl' : 'text-lg'}`}
        >
          {story.title} <ExternalLink className="inline h-3.5 w-3.5 text-parchment-faint" aria-hidden="true" />
        </a>
        <p className="mt-2 text-sm text-gray-300">{story.why}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-parchment-faint">Markets to watch</span>
          {story.markets_to_watch.map((symbol) => (
            <Link key={symbol} to={`/markets?asset=${symbol}`} className="rounded-full border border-surface-border px-2.5 py-1 text-parchment transition-colors hover:border-ember-500 hover:text-ember-300">
              {marketName(symbol)}
            </Link>
          ))}
        </div>
        {story.more.length > 0 ? (
          <>
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-3 inline-flex items-center gap-1.5 text-left text-xs text-parchment-muted transition-colors hover:text-parchment">
              {story.reports} reports from {story.sources.join(', ')}
              <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            <Expandable open={open}>
              <ul className="space-y-2 pt-3 text-sm">
                {story.more.map((item) => (
                  <li key={item.url}>
                    <a href={item.url} target="_blank" rel="noreferrer" className="text-gray-300 transition-colors hover:text-ember-300">{item.title}</a>
                    <span className="text-xs text-parchment-faint"> · {item.source}, {timeAgo(item.published_at)}</span>
                  </li>
                ))}
              </ul>
            </Expandable>
          </>
        ) : <p className="mt-3 text-xs text-parchment-faint">{story.source}</p>}
      </div>
    </li>
  )
}

/** The few world stories most likely to matter for markets, biggest first. */
export default function TopStories({ stories }) {
  if (!stories.length) {
    return <p className="text-sm text-gray-400">No major market-related stories in the last three days.</p>
  }
  return <ol className="divide-y divide-surface-border/60">{stories.map((story, i) => <Story key={story.url} story={story} rank={i + 1} />)}</ol>
}
