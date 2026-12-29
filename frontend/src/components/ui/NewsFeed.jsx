import { useState, useLayoutEffect } from 'react'
import { showLatest } from '../../lib/showLatest'
import { finnhubApi } from '../../services/api'
import { Newspaper, ExternalLink, Clock } from 'lucide-react'
import { Stagger, StaggerItem } from '../motion/Reveal'
import SegmentedControl from './SegmentedControl'
import { Skeleton } from './Skeleton'

function NewsItem({ article }) {
  const date = article.datetime
    ? new Date(article.datetime * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <a
      href={article.url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex gap-3 px-4 py-3 border-b border-surface-border/50 hover:bg-surface-hover/60 transition-colors group"
    >
      {article.image && (
        <img
          src={article.image}
          alt=""
          className="w-16 h-16 object-cover flex-shrink-0 bg-surface-hover transition-transform duration-500 group-hover:scale-105"
          onError={e => { e.target.style.display = 'none' }}
        />
      )}
      <div className="flex-1 min-w-0">
        <p className="text-sm text-white font-medium leading-snug line-clamp-2 group-hover:text-accent-blue transition-colors">
          {article.headline}
        </p>
        <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-500">
          {article.source && <span>{article.source}</span>}
          {date && (
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {date}
            </span>
          )}
        </div>
        {article.summary && (
          <p className="text-xs text-gray-400 mt-1 line-clamp-2">{article.summary}</p>
        )}
      </div>
      <ExternalLink className="w-4 h-4 text-gray-600 flex-shrink-0 mt-1 group-hover:text-accent-blue transition-colors" />
    </a>
  )
}

const CATEGORIES = [
  { value: 'general', label: 'General' },
  { value: 'crypto', label: 'Crypto' },
  { value: 'forex', label: 'Forex' },
  { value: 'merger', label: 'M&A' },
]

export default function NewsFeed({ category = 'general', maxItems = 8 }) {
  const [news, setNews] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeCategory, setActiveCategory] = useState(category)

  useLayoutEffect(() => {
    let current = true
    setLoading(true)
    setError('')
    showLatest(
      finnhubApi.marketNews(activeCategory),
      r => {
        if (!current) return
        setNews(Array.isArray(r.data) ? r.data.slice(0, maxItems) : [])
        setLoading(false)
      },
      e => {
        if (!current) return
        const detail = e.response?.data?.detail ?? ''
        if (e.response?.status === 503 || detail.includes('not configured')) {
          setError('News feed requires a Finnhub API key. Add FINNHUB_API_KEY to your .env file.')
        } else {
          setError('Failed to load news')
        }
      },
    ).finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [activeCategory, maxItems])

  return (
    <div className="card p-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-surface-border">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <Newspaper className="w-4 h-4 text-accent-blue" />
          Headlines by topic
        </h2>
        <SegmentedControl size="sm" label="News category" options={CATEGORIES} value={activeCategory} onChange={setActiveCategory} />
      </div>

      {loading && (
        <div className="space-y-4 p-4" role="status" aria-label="Loading news">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex gap-3">
              <Skeleton className="h-16 w-16 flex-shrink-0" />
              <div className="flex-1 space-y-2 py-1"><Skeleton className="h-3 w-4/5" /><Skeleton className="h-3 w-1/3" /></div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="px-4 py-8 text-center">
          <Newspaper className="w-8 h-8 text-gray-600 mx-auto mb-2" />
          <p className="text-xs text-gray-500">{error}</p>
        </div>
      )}

      {!loading && !error && news.length === 0 && (
        <div className="px-4 py-8 text-center text-xs text-gray-500">
          No news articles available for this category.
        </div>
      )}

      {!loading && !error && news.length > 0 && (
        <Stagger key={activeCategory}>
          {news.map((article, i) => (
            <StaggerItem key={article.id ?? i}><NewsItem article={article} /></StaggerItem>
          ))}
        </Stagger>
      )}
    </div>
  )
}
