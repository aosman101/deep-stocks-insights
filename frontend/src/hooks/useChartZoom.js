import { useEffect, useMemo, useState } from 'react'
import { clampWindow, MIN_POINTS } from '../lib/chart'

/** The part of `data` on screen. Resets when `resetKey` changes, such as a new asset or period. */
export function useChartZoom(data, resetKey) {
  const [range, setRange] = useState(null)
  useEffect(() => setRange(null), [resetKey])

  const length = data.length
  const [start, end] = range ? clampWindow(range[0], range[1], length) : [0, Math.max(length - 1, 0)]
  const visible = useMemo(() => data.slice(start, end + 1), [data, start, end])
  const width = end - start + 1

  const show = (from, to) => {
    const next = clampWindow(from, to, length)
    setRange(next[0] === 0 && next[1] === length - 1 ? null : next)
  }
  const scale = (factor) => {
    const middle = (start + end) / 2
    show(middle - (width * factor) / 2, middle + (width * factor) / 2)
  }
  const move = (share) => {
    const step = Math.max(Math.round(width * Math.abs(share)), 1) * Math.sign(share)
    const from = Math.min(Math.max(start + step, 0), length - width)
    show(from, from + width - 1)
  }

  return {
    visible,
    zoomed: range !== null,
    canZoomIn: width > MIN_POINTS,
    atStart: start === 0,
    atEnd: end >= length - 1,
    select: (from, to) => show(start + from, start + to),   // positions inside what is on screen
    zoomIn: () => scale(0.6),
    zoomOut: () => scale(1.7),
    back: () => move(-0.5),
    forward: () => move(0.5),
    reset: () => setRange(null),
  }
}
