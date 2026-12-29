import { useLayoutEffect, useState } from 'react'
import { showLatest } from '../lib/showLatest'
import { marketApi } from '../services/api'

const REFRESH_MS = 60_000

/** Live quotes for some assets, refreshed every minute while the tab is on screen. */
export function useQuotes(assets) {
  const [state, setState] = useState({ quotes: {}, loading: true, updatedAt: null })
  const key = assets.join(',')

  useLayoutEffect(() => {   // before the page is drawn, so saved prices show without a flicker
    let active = true
    const refresh = () => {
      if (document.hidden) return   // no requests from tabs nobody is looking at
      showLatest(
        marketApi.getQuotes(key.split(',')),
        (res) => {
          if (!active) return
          const fresh = Object.fromEntries((res.data ?? []).map((quote) => [quote.asset, quote]))
          setState((old) => ({
            quotes: { ...old.quotes, ...fresh },
            loading: false,
            updatedAt: res.data?.length ? new Date(res.receivedAt ?? Date.now()) : old.updatedAt,
          }))
        },
        () => { if (active) setState((old) => ({ ...old, loading: false })) },
      )
    }
    refresh()
    const timer = setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [key])

  return state
}
