import { Suspense, lazy } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import AppShell from './components/layout/AppShell'
import { MotionConfig } from 'motion/react'
import LoadingSpinner from './components/ui/LoadingSpinner'
import { PAGES } from './lib/pages'

const LoginPage = lazy(() => import('./pages/LoginPage'))
const RegisterPage = lazy(() => import('./pages/RegisterPage'))
const HomePage = lazy(PAGES['/'])
const MarketsPage = lazy(PAGES['/markets'])
const AIInsightsPage = lazy(PAGES['/ai-insights'])
const AgentPage = lazy(PAGES['/agent'])
const WorldPage = lazy(PAGES['/world'])
const OnlineIncomePage = lazy(PAGES['/income'])
const LearnPage = lazy(PAGES['/learn'])
const ProfilePage = lazy(PAGES['/profile'])
const AdminPage = lazy(PAGES['/admin'])

/** Old links and bookmarks open the matching Markets tab with their own settings kept. */
export function ToMarkets({ view, ...defaults }) {
  const { search } = useLocation()
  const params = new URLSearchParams({ ...defaults, ...Object.fromEntries(new URLSearchParams(search)), view })
  return <Navigate to={`/markets?${params}`} replace />
}

function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading } = useAuth()
  if (loading) return (
    <div className="min-h-screen bg-surface flex items-center justify-center">
      <LoadingSpinner size="lg" />
    </div>
  )
  if (!user) return <Navigate to="/login" replace />
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" replace />
  return children
}

export default function App() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
    <Suspense fallback={(
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    )}>
      <Routes>
      {/* Public routes */}
      <Route path="/login"    element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/register" element={user ? <Navigate to="/" replace /> : <RegisterPage />} />

      {/* Protected app shell */}
      <Route path="/" element={
        <ProtectedRoute>
          <AppShell />
        </ProtectedRoute>
      }>
        <Route index                   element={<HomePage />} />
        <Route path="markets"          element={<MarketsPage />} />
        <Route path="predict"          element={<ToMarkets view="forecast" />} />
        <Route path="crypto"           element={<ToMarkets view="forecast" asset="BTC" />} />
        <Route path="stocks"           element={<ToMarkets view="forecast" asset="TSLA" />} />
        <Route path="graph-analysis"   element={<ToMarkets view="chart" />} />
        <Route path="history"          element={<ToMarkets view="chart" period="25y" />} />
        <Route path="comparison"       element={<ToMarkets view="record" />} />
        <Route path="ai-insights"      element={<AIInsightsPage />} />
        <Route path="agent"            element={<AgentPage />} />
        <Route path="world"            element={<WorldPage />} />
        <Route path="income"           element={<OnlineIncomePage />} />
        <Route path="learn"             element={<LearnPage />} />
        <Route path="profile"          element={<ProfilePage />} />
        <Route path="admin"            element={
          <ProtectedRoute adminOnly>
            <AdminPage />
          </ProtectedRoute>
        } />
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
    </MotionConfig>
  )
}
