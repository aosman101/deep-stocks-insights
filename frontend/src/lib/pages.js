import { businessApi, geopoliticsApi, volatilityApi } from '../services/api'
import { WATCHED_MARKETS } from './world'

/** How to load each page. Used by the routes, and by the menu to start early. */
export const PAGES = {
  '/': () => import('../pages/HomePage'),
  '/markets': () => import('../pages/MarketsPage'),
  '/ai-insights': () => import('../pages/AIInsightsPage'),
  '/agent': () => import('../pages/AgentPage'),
  '/world': () => import('../pages/WorldPage'),
  '/income': () => import('../pages/OnlineIncomePage'),
  '/learn': () => import('../pages/LearnPage'),
  '/profile': () => import('../pages/ProfilePage'),
  '/admin': () => import('../pages/AdminPage'),
}

// Data worth asking for early: always the same request, and cheap for the server.
const DATA = {
  '/world': () => [geopoliticsApi.getOverview(), volatilityApi.rank(WATCHED_MARKETS)],
  '/income': () => [businessApi.getGuides()],
}

/** Start loading a page when somebody points at its link. Safe to call as often as you like. */
export function preload(path) {
  const requests = [PAGES[path]?.(), ...(DATA[path]?.() ?? [])]
  requests.forEach((request) => request?.catch(() => {}))   // the page itself reports real problems
}
