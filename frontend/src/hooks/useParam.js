import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

/** One setting kept in the page address, so it survives a refresh and can be shared as a link. */
export function useParam(name, fallback, allowed) {
  const [params, setParams] = useSearchParams()
  const found = params.get(name)
  const value = found != null && (!allowed || allowed.includes(found)) ? found : fallback
  const setValue = useCallback(
    (next) => setParams((old) => {
      const changed = new URLSearchParams(old)
      changed.set(name, next)
      return changed
    }, { replace: true }),
    [name, setParams],
  )
  return [value, setValue]
}
