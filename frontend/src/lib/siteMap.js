import {
  BookOpen, Bot, Briefcase, GitCompare, Globe, Home, LineChart, ShieldCheck, Sparkles, TrendingUp, User,
} from 'lucide-react'

/** Every page, used by the sidebar and by the quick search. */
export const NAV_ITEMS = [
  { to: '/',               label: 'Home',                icon: Home,       hint: 'Prices, sentiment and news' },
  { to: '/predict',        label: 'Predict',             icon: TrendingUp, hint: 'How far a price could move, risk planner' },
  { to: '/graph-analysis', label: 'Graph Analysis',      icon: LineChart,  hint: 'Charts, indicators, correlations' },
  { to: '/comparison',     label: 'Comparison',          icon: GitCompare, hint: 'Model scores and direction tests' },
  { to: '/ai-insights',    label: 'AI Insights',         icon: Sparkles,   hint: 'Scanner, heatmap, ranked assets' },
  { to: '/agent',          label: 'Agent Desk',          icon: Bot,        hint: 'Paper trading sessions' },
  { to: '/world',          label: 'World & Geopolitics', icon: Globe,      hint: 'World tension and headlines' },
  { to: '/income',         label: 'Online Income',       icon: Briefcase,  hint: 'Shopify, dropshipping, YouTube, calculators' },
  { to: '/learn',          label: 'Learn & Markets',     icon: BookOpen,   hint: 'Indicators explained, quiz' },
]

export const ADMIN_ITEM = { to: '/admin', label: 'Admin', icon: ShieldCheck, hint: 'Users, training and health' }
export const PROFILE_ITEM = { to: '/profile', label: 'Profile', icon: User, hint: 'Your details and password' }
