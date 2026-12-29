import axios from 'axios'

const DEFAULT_TIMEOUT = 15_000
const LONG_TIMEOUT = 60_000
const TRAINING_TIMEOUT = 120_000

const api = axios.create({ baseURL: '/', timeout: DEFAULT_TIMEOUT })

// Auto-logout on 401 — but skip the login endpoint itself so the form can
// display "Invalid username or password" instead of silently reloading the page.
api.interceptors.response.use(
  r => r,
  err => {
    const isLoginCall = err.config?.url?.includes('/api/auth/login')
    if (err.response?.status === 401 && !isLoginCall) {
      localStorage.removeItem('dsi_token')
      delete api.defaults.headers.common['Authorization']
      if (window.location.pathname !== '/login') {
        window.location.href = '/login'
      }
    }
    return Promise.reject(err)
  }
)

// ── Response cache ──
// Answers under 30 seconds old are reused as they are. Older ones are fetched again, but the
// request carries the saved answer as `.last`, so a page can show it meanwhile (showLatest).
const _cache = new Map()
const FRESH_MS = 30_000
const KEEP_MS = 30 * 60_000
const MAX_SAVED = 80

export function cachedGet(url, config) {
  const key = url + (config?.params ? JSON.stringify(config.params) : '')
  let entry = _cache.get(key)
  if (!entry) {
    entry = {}
    _cache.set(key, entry)
    if (_cache.size > MAX_SAVED) _cache.delete(_cache.keys().next().value)
  }

  const age = entry.saved ? Date.now() - entry.saved.receivedAt : Infinity
  if (!entry.pending && age >= FRESH_MS) {
    entry.pending = api.get(url, config).then(res => {
      res.receivedAt = Date.now()
      entry.saved = res
      return res
    }).finally(() => { entry.pending = null })
  }
  const request = entry.pending ?? Promise.resolve(entry.saved)
  request.last = age < KEEP_MS ? entry.saved : undefined
  return request
}

/** Later visits must not see an answer that has just been replaced. */
function freshGet(url, config) {
  const entry = {}
  _cache.set(url, entry)
  return api.get(url, config).then(res => {
    res.receivedAt = Date.now()
    entry.saved = res
    return res
  })
}

export default api

// ── Market ──────────────────────────────────────────────────
export const marketApi = {
  getLiveQuote:   (asset)           => cachedGet(`/api/market/quote/${asset}`),
  getQuotes:      (assets = [])     => cachedGet('/api/market/quotes', {
    params: assets.length ? { assets: assets.join(',') } : undefined,
  }),
  getHistorical:  (asset, p, i)     => cachedGet(`/api/market/history/${asset}`, { params: { period: p, interval: i } }),
  getIndicators:  (asset, p)        => cachedGet(`/api/market/indicators/${asset}`, { params: { period: p } }),
  getRiskLevels:  (asset, sig)      => cachedGet(`/api/market/risk/${asset}`, { params: { signal: sig } }),
  getPositionSize:(params)          => cachedGet('/api/market/position-size', { params }),
}

// ── Predictions ──────────────────────────────────────────────
export const predictionsApi = {
  predict:        (asset, h)        => api.get(`/api/predictions/${asset}`, { params: { horizon: h }, timeout: LONG_TIMEOUT }),
  getMultiHorizon:(asset)           => cachedGet(`/api/predictions/${asset}/multi`, { timeout: LONG_TIMEOUT }),
  getWorkspace:   (asset, force)    => {
    const url = `/api/predictions/${asset}/workspace`
    if (!force) return cachedGet(url, { timeout: LONG_TIMEOUT })
    return freshGet(url, { params: { force_refresh: true }, timeout: LONG_TIMEOUT })
  },
  getHistory:     (asset, limit)    => cachedGet(`/api/predictions/${asset}/history`, { params: { limit } }),
  getPerformance: (asset)           => cachedGet(`/api/predictions/performance/${asset}`),
}

// ── Analytics ────────────────────────────────────────────────
export const analyticsApi = {
  getEstimate:    (asset)           => cachedGet(`/api/analytics/${asset}`),
  getMonteCarlo:  (asset, n, d)     => cachedGet(`/api/analytics/${asset}/mc`, { params: { n_simulations: n, horizon_days: d }, timeout: LONG_TIMEOUT }),
  getComparison:  (asset)           => cachedGet(`/api/analytics/${asset}/compare`),
  backtest:       (asset, p)        => cachedGet(`/api/analytics/${asset}/backtest`, { params: { period: p }, timeout: LONG_TIMEOUT }),
  getAccuracy:    (asset, p)        => cachedGet(`/api/analytics/${asset}/accuracy`, { params: { period: p }, timeout: LONG_TIMEOUT }),
}

// ── Expected moves, online income, geopolitics ───────────────
export const volatilityApi = {
  getForecast:    (asset)           => cachedGet(`/api/volatility/${asset}`, { timeout: LONG_TIMEOUT }),
  rank:           (assets)          => cachedGet('/api/volatility', { params: { assets: assets.join(',') }, timeout: LONG_TIMEOUT }),
}

export const directionApi = {
  get:            (asset)           => cachedGet(`/api/direction/${asset}`, { timeout: LONG_TIMEOUT }),
  getChecks:      ()                => cachedGet('/api/direction/checks'),
  runChecks:      ()                => api.post('/api/direction/checks/run'),
}

export const businessApi = {
  getGuides:      ()                => cachedGet('/api/business/guides'),
  calculate:      (kind, values)    => api.get(`/api/business/calculate/${kind}`, { params: values }),
}

export const geopoliticsApi = {
  getOverview:    (topic)           => cachedGet('/api/geopolitics', { params: { topic }, timeout: LONG_TIMEOUT }),
}

// ── Macro ─────────────────────────────────────────────────────
export const macroApi = {
  getSummary:     ()                => cachedGet('/api/macro/snapshot'),
  getFearGreed:   (limit)           => cachedGet('/api/macro/fear-greed', { params: { limit } }),
  getSeries:      ()                => cachedGet('/api/macro/series'),
  getHistory:     (name, limit)     => cachedGet(`/api/macro/history/${name}`, { params: { limit } }),
}

// ── Scanner / LightGBM ────────────────────────────────────────
export const scannerApi = {
  run:            (assetType, topN) => cachedGet('/api/scanner/run', { params: { asset_type: assetType, top_n: topN }, timeout: LONG_TIMEOUT }),
  runCrypto:      ()                => cachedGet('/api/scanner/crypto'),
  runStocks:      ()                => cachedGet('/api/scanner/stocks'),
  predict:        (symbol)          => cachedGet(`/api/scanner/predict/${symbol}`, { timeout: LONG_TIMEOUT }),
  trainSymbol:    (symbol)          => api.post(`/api/scanner/train/${symbol}`, null, { timeout: TRAINING_TIMEOUT }),
  trainAll:       (assetType)       => api.post('/api/scanner/train-all', null, { params: { asset_type: assetType }, timeout: TRAINING_TIMEOUT }),
  getAssets:      ()                => cachedGet('/api/scanner/assets'),
  getCryptoAssets:()                => cachedGet('/api/scanner/assets/crypto'),
  getStockAssets: ()                => cachedGet('/api/scanner/assets/stocks'),
}

// ── Profile ──────────────────────────────────────────────────
export const profileApi = {
  getMe:          ()               => api.get('/api/auth/me'),
  updateProfile:  (data)           => api.patch('/api/auth/me', data),
  changePassword: (data)           => api.post('/api/auth/me/password', data),
}

// ── Finnhub News ─────────────────────────────────────────────
export const finnhubApi = {
  marketNews:     (cat)            => cachedGet('/api/finnhub/news', { params: { category: cat ?? 'general' } }),
  companyNews:    (symbol, days)   => cachedGet(`/api/finnhub/news/${symbol}`, { params: { days } }),
  sentiment:      (symbol)         => cachedGet(`/api/finnhub/sentiment/${symbol}`),
  profile:        (symbol)         => cachedGet(`/api/finnhub/profile/${symbol}`),
}

// ── Agent ────────────────────────────────────────────────────
export const agentApi = {
  createSession:  (data)           => api.post('/api/agent/sessions', data),
  getSessions:    ()               => api.get('/api/agent/sessions'),
  getSession:     (id)             => api.get(`/api/agent/sessions/${id}`),
  updateSession:  (id, data)       => api.patch(`/api/agent/sessions/${id}`, data),
  deleteSession:  (id)             => api.delete(`/api/agent/sessions/${id}`),
  runCycle:       (id)             => api.post(`/api/agent/sessions/${id}/run`, null, { timeout: LONG_TIMEOUT }),
  getTrades:      (id, status)     => api.get(`/api/agent/sessions/${id}/trades`, { params: { status } }),
  closeTrade:     (sid, tid, data) => api.post(`/api/agent/sessions/${sid}/trades/${tid}/close`, data),
  getStats:       (id)             => api.get(`/api/agent/sessions/${id}/stats`),
  getEquity:      (id)             => api.get(`/api/agent/sessions/${id}/equity`),
  getDecisions:   (id, limit = 75) => api.get(`/api/agent/sessions/${id}/decisions`, { params: { limit } }),
}

// ── Admin ────────────────────────────────────────────────────
export const adminApi = {
  getUsers:       (skip, limit)     => api.get('/api/admin/users', { params: { skip, limit } }),
  createUser:     (data)            => api.post('/api/admin/users', data),
  updateUser:     (id, data)        => api.patch(`/api/admin/users/${id}`, data),
  deleteUser:     (id)              => api.delete(`/api/admin/users/${id}`),
  trainModel:     (asset, data)     => api.post(`/api/admin/train/${asset}`, data, { timeout: TRAINING_TIMEOUT }),
  getModelStatus: ()                => api.get('/api/admin/model-status'),
  getSystemStats: ()                => api.get('/api/admin/system-stats'),
}
