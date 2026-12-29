import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import Sidebar from './Sidebar'
import Navbar from './Navbar'
import CommandPalette from './CommandPalette'
import PageErrorBoundary from './PageErrorBoundary'
import { PageSkeleton } from '../ui/Skeleton'
import { EASE } from '../../lib/motion'
import { tintFor } from '../../lib/siteMap'

export default function AppShell() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const { pathname } = useLocation()
  const main = useRef(null)

  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => { if (main.current) main.current.scrollTop = 0 }, [pathname])
  const closeSearch = useCallback(() => setSearchOpen(false), [])

  return (
    <div className="tinted relative flex h-screen overflow-hidden bg-surface" style={{ '--tint': tintFor(pathname) }}>
      <a href="#main" className="sr-only z-[99] bg-ember-500 px-4 py-2 text-sm font-semibold text-surface focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      <div className="grain-overlay" />
      <div className="ambient pointer-events-none fixed inset-0 z-0" />

      <div className="relative z-10 flex h-full w-full">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Navbar onMenuToggle={() => setSidebarOpen(true)} onSearch={() => setSearchOpen(true)} />
          <main id="main" ref={main} tabIndex={-1} className="flex-1 overflow-y-auto px-4 py-6 focus-visible:outline-none sm:px-8 lg:px-10 lg:py-8">
            <PageErrorBoundary key={pathname}>
              <Suspense fallback={<PageSkeleton />}>
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: EASE }}
                >
                  <Outlet />
                </motion.div>
              </Suspense>
            </PageErrorBoundary>
          </main>
        </div>
      </div>
      <CommandPalette open={searchOpen} onClose={closeSearch} />
    </div>
  )
}
