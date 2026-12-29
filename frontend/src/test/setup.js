import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// Browser features that the test browser (jsdom) does not have.
window.matchMedia ??= (query) => ({
  matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
})
class Observer { observe() {} unobserve() {} disconnect() {} }
window.ResizeObserver ??= Observer
window.IntersectionObserver ??= Observer
window.scrollTo = () => {}

// Newer Node versions put an empty localStorage in front of jsdom's own.
if (!window.localStorage) {
  const saved = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => { saved.set(key, String(value)) },
    removeItem: (key) => { saved.delete(key) },
    clear: () => saved.clear(),
  })
}
