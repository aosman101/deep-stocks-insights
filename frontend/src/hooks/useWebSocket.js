import { useEffect, useState } from 'react'

const MAX_RETRIES = 10
const BASE_DELAY_MS = 3000
const MAX_DELAY_MS = 60_000

/** Live price stream for one asset. Pass null to stay disconnected. */
export function useWebSocket(asset) {
  const [data, setData]           = useState(null)
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    setData(null)
    setConnected(false)
    if (!asset) return undefined

    let stopped = false
    let socket = null
    let timer = null
    let retries = 0

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
      socket = new WebSocket(`${proto}://${window.location.host}/ws/prices/${asset}`)

      socket.onopen = () => {
        if (stopped) { socket.close(); return }
        retries = 0
        setConnected(true)
      }
      socket.onclose = () => {
        if (stopped) return
        setConnected(false)
        if (retries >= MAX_RETRIES) return
        timer = setTimeout(connect, Math.min(BASE_DELAY_MS * 2 ** retries, MAX_DELAY_MS))
        retries += 1
      }
      socket.onerror = () => socket.close()
      socket.onmessage = (event) => {
        if (stopped) return
        try {
          const message = JSON.parse(event.data)
          if (message.type === 'price_update') setData(message)
        } catch {
          // Ignore a malformed message; the next one replaces it.
        }
      }
    }

    connect()
    return () => {
      stopped = true
      clearTimeout(timer)
      // Closing a socket that is still connecting logs an error; onopen closes it instead.
      if (socket.readyState === WebSocket.OPEN) socket.close()
    }
  }, [asset])

  return { data, connected }
}
