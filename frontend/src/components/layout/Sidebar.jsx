import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { AnimatePresence, motion } from 'motion/react'
import { LogOut, User, X } from 'lucide-react'
import { ADMIN_ITEM, NAV_ITEMS } from '../../lib/siteMap'
import { SPRING } from '../../lib/motion'
import { preload } from '../../lib/pages'
import Logo from '../ui/Logo'

function NavItem({ to, label, icon: Icon, tint, onClick }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      onClick={onClick}
      onPointerEnter={() => preload(to)}
      onFocus={() => preload(to)}
      className={({ isActive }) =>
        `group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-200 ${
          isActive ? 'text-parchment' : 'text-parchment-dim hover:text-parchment'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive
            ? <motion.span layoutId="nav-active" transition={SPRING} className="absolute inset-0 rounded-lg" style={{ background: `color-mix(in srgb, ${tint} 16%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${tint} 35%, transparent)` }} />
            : <span className="absolute inset-0 rounded-lg bg-surface-hover/70 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />}
          <Icon className="relative h-4 w-4 flex-shrink-0 transition-transform duration-200 group-hover:scale-110" style={{ color: tint }} />
          <span className="relative flex-1 font-medium transition-transform duration-200 group-hover:translate-x-0.5">{label}</span>
        </>
      )}
    </NavLink>
  )
}

export default function Sidebar({ open, onClose }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const handleNav = () => {
    if (onClose) onClose()
  }

  return (
    <>
      {/* Mobile backdrop */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden"
            onClick={onClose}
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside className={`
        fixed inset-y-0 left-0 z-50 w-60 bg-surface-card/85 backdrop-blur-md
        border-r border-surface-border flex flex-col
        transform transition-[transform,visibility] duration-300 ease-out
        lg:relative lg:translate-x-0 lg:z-auto
        ${open ? 'visible translate-x-0' : 'invisible -translate-x-full lg:visible'}
      `}>
        {/* Masthead */}
        <div className="relative px-5 pt-6 pb-5 border-b border-surface-border">
          <button
            onClick={onClose}
            aria-label="Close menu"
            className="absolute right-3 top-3 lg:hidden p-1 text-parchment-muted hover:text-parchment"
          >
            <X className="w-4 h-4" />
          </button>

          <Logo />
        </div>

        {/* Nav */}
        <nav aria-label="Main" className="flex-1 px-3 py-5 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => <NavItem key={item.to} {...item} onClick={handleNav} />)}

          {user?.role === 'admin' && (
            <>
              <div className="eyebrow px-3 pb-3 pt-6">Administration</div>
              <NavItem {...ADMIN_ITEM} onClick={handleNav} />
            </>
          )}
        </nav>

        {/* User block */}
        <div className="border-t border-surface-border p-4 space-y-3">
          <NavLink
            to="/profile"
            onClick={handleNav}
            className="flex items-center gap-3 group"
          >
            <div className="relative flex h-9 w-9 items-center justify-center rounded-full border border-surface-ring bg-surface-deep">
              <User className="w-4 h-4 text-parchment-dim group-hover:text-ember-500 transition-colors" />
              <div className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-bull ring-2 ring-surface-card" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-medium text-parchment truncate group-hover:text-ember-500 transition-colors">
                {user?.username}
              </div>
              {user?.role === 'admin' && (
                <div className="text-xs text-ember-500 mt-0.5">
                  Administrator
                </div>
              )}
            </div>
          </NavLink>

          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-surface-border text-xs text-parchment-muted hover:text-bear hover:border-bear/50 hover:bg-bear/5 transition-all"
          >
            <LogOut className="w-3 h-3" />
            Sign out
          </button>
        </div>
      </aside>
    </>
  )
}
