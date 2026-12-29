import {
  BookOpen, Bot, Briefcase, GitCompare, Globe, Home, LineChart, ShieldCheck, Sparkles, TrendingUp, User,
} from 'lucide-react'

/** Every page, used by the sidebar and by the quick search. `tint` is the page's place on the glow, from blue to apricot. */
export const NAV_ITEMS = [
  { to: '/',               label: 'Home',                icon: Home,       hint: 'Prices, sentiment and news', tint: '#6ea0ff' },
  { to: '/predict',        label: 'Predict',             icon: TrendingUp, hint: 'How far a price could move, risk planner', tint: '#7f9bff' },
  { to: '/graph-analysis', label: 'Charts',      icon: LineChart,  hint: 'Charts, indicators, correlations', tint: '#9698fd' },
  { to: '/comparison',     label: 'Model performance',          icon: GitCompare, hint: 'Model scores and direction tests', tint: '#ab97f6' },
  { to: '/ai-insights',    label: 'AI insights',         icon: Sparkles,   hint: 'Scanner, heatmap, ranked assets', tint: '#c598e6' },
  { to: '/agent',          label: 'Agent desk',          icon: Bot,        hint: 'Paper trading sessions', tint: '#dc9acd' },
  { to: '/world',          label: 'World news', icon: Globe,      hint: 'World tension and headlines', tint: '#eb9fb5' },
  { to: '/income',         label: 'Earn online',       icon: Briefcase,  hint: 'Shopify, dropshipping, YouTube, calculators', tint: '#f3ac98' },
  { to: '/learn',          label: 'Learn',     icon: BookOpen,   hint: 'Indicators explained, quiz', tint: '#f9c27a' },
]

export const ADMIN_ITEM = { to: '/admin', label: 'Admin', icon: ShieldCheck, hint: 'Users, training and health', tint: '#6ea0ff' }
export const PROFILE_ITEM = { to: '/profile', label: 'Profile', icon: User, hint: 'Your details and password', tint: '#6ea0ff' }

export const tintFor = (path) => [...NAV_ITEMS, ADMIN_ITEM, PROFILE_ITEM].find((item) => item.to === path)?.tint ?? NAV_ITEMS[0].tint
