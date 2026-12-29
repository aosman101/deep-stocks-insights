import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToMarkets } from '../App'
import EconomyCard from '../components/ui/EconomyCard'
import LaunchPlan from '../components/ui/LaunchPlan'
import TopStories from '../components/ui/TopStories'
import { NAV_ITEMS } from '../lib/siteMap'
import { PAGES } from '../lib/pages'
import { showLatest } from '../lib/showLatest'
import { timeAgo } from '../lib/world'
import api, { cachedGet } from '../services/api'

beforeEach(() => localStorage.clear())
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('cachedGet and showLatest', () => {
  it('shares one request, reuses fresh answers, then shows the saved one while updating', async () => {
    vi.useFakeTimers()
    let n = 0
    const get = vi.spyOn(api, 'get').mockImplementation(() => Promise.resolve({ data: ++n }))
    const seen = []
    const show = () => showLatest(cachedGet('/t/one'), (res) => seen.push(res.data))
    await Promise.all([show(), show()])
    await show()
    expect(get).toHaveBeenCalledTimes(1)
    expect(seen).toEqual([1, 1, 1])
    vi.advanceTimersByTime(31_000)
    const update = show()
    expect(seen.at(-1)).toBe(1)     // straight away
    await update
    expect(seen.at(-1)).toBe(2)
  })
  it('keeps the saved answer when an update fails, and reports a first failure', async () => {
    vi.useFakeTimers()
    const get = vi.spyOn(api, 'get').mockResolvedValueOnce({ data: 'saved' })
    await cachedGet('/t/two')
    vi.advanceTimersByTime(31_000)
    get.mockRejectedValue(new Error('offline'))
    const apply = vi.fn(); const fail = vi.fn()
    await showLatest(cachedGet('/t/two'), apply, fail)
    expect(apply).toHaveBeenCalledTimes(1)
    expect(fail).not.toHaveBeenCalled()
    await showLatest(cachedGet('/t/three'), apply, fail)
    expect(fail).toHaveBeenCalledTimes(1)
  })
  it('forgets answers after half an hour', async () => {
    vi.useFakeTimers()
    vi.spyOn(api, 'get').mockResolvedValue({ data: 1 })
    await cachedGet('/t/four')
    vi.advanceTimersByTime(31 * 60_000)
    expect(cachedGet('/t/four').last).toBeUndefined()
  })
})

describe('menu and old links', () => {
  it('has seven pages, each of which can be loaded early', () => {
    expect(NAV_ITEMS).toHaveLength(7)
    NAV_ITEMS.forEach((item) => expect(PAGES[item.to]).toBeTypeOf('function'))
  })
  it('opens the matching tab and keeps the old settings', () => {
    const Where = () => { const { pathname, search } = useLocation(); return <p>{pathname + search}</p> }
    render(
      <MemoryRouter initialEntries={['/graph-analysis?asset=TSLA&period=5y']}>
        <Routes><Route path="/graph-analysis" element={<ToMarkets view="chart" />} /><Route path="*" element={<Where />} /></Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('/markets?asset=TSLA&period=5y&view=chart')).toBeInTheDocument()
  })
})

describe('LaunchPlan', () => {
  const plan = [{ when: 'Week 1', title: 'Start', tasks: ['Pick a product', 'Check the costs'] }]
  it('remembers ticks for each guide', async () => {
    const { unmount } = render(<LaunchPlan guide="shop" plan={plan} />)
    await userEvent.click(screen.getByLabelText('Pick a product'))
    expect(screen.getByText(/1 of 2 done/)).toBeInTheDocument()
    unmount()
    const again = render(<LaunchPlan guide="shop" plan={plan} />)
    expect(screen.getByLabelText('Pick a product')).toBeChecked()
    again.unmount()
    render(<LaunchPlan guide="youtube" plan={plan} />)
    expect(screen.getByLabelText('Pick a product')).not.toBeChecked()
  })
  it('survives damaged saved ticks', () => {
    localStorage.setItem('launch-plan:shop', '{oops')
    render(<LaunchPlan guide="shop" plan={plan} />)
    expect(screen.getByText(/0 of 2 done/)).toBeInTheDocument()
  })
})

describe('TopStories', () => {
  const story = {
    place: 'Iran and the Gulf', title: 'Oil jumps', url: 'https://example.com/a', source: 'BBC News', topic: 'Energy',
    published_at: new Date().toISOString(), why: 'Can move oil and fuel prices.', markets_to_watch: ['OIL'], reports: 2,
    sources: ['BBC News'], more: [{ title: 'Tanker hit', url: 'https://example.com/b', source: 'BBC News', published_at: new Date().toISOString() }],
  }
  it('links each story to its markets and opens the other reports', async () => {
    render(<MemoryRouter><TopStories stories={[story]} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Crude oil' })).toHaveAttribute('href', '/markets?asset=OIL')
    await userEvent.click(screen.getByRole('button', { name: /2 reports/ }))
    expect(screen.getByRole('link', { name: 'Tanker hit' })).toBeInTheDocument()
  })
  it('says so on a quiet day', () => {
    render(<TopStories stories={[]} />)
    expect(screen.getByText(/No major market-related stories/)).toBeInTheDocument()
  })
  it('words the age of a story', () => {
    const now = Date.now()
    expect(timeAgo(now - 60_000, now)).toBe('just now')
    expect(timeAgo(now - 3 * 3_600_000, now)).toBe('3 hours ago')
    expect(timeAgo(now - 25 * 3_600_000, now)).toBe('1 day ago')
  })
})

describe('EconomyCard', () => {
  it('marks sample figures and explains the one chosen', async () => {
    render(<EconomyCard macro={{ vix: { value: 14.2 }, live_series: [] }} loading={false} />)
    expect(screen.getByText(/Sample figures/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Volatility/ }))
    expect(screen.getByText(/nervous market/)).toBeInTheDocument()
  })
})
