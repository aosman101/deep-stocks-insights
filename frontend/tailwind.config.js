import palette from 'tailwindcss/colors'

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // First light: midnight blue surfaces, with one glow that runs blue, lilac, rose, apricot.
        // Green and red are kept for rising and falling prices only.
        surface: {
          DEFAULT: '#0b0f1e',   // page
          card:    '#141a2e',   // raised panel
          hover:   '#1f2742',   // hover / elevated
          deep:    '#080b17',   // deepest well
          border:  '#26304f',   // hairline
          ring:    '#3b4873',   // stronger edge
        },
        parchment: {
          DEFAULT: '#e8ebf7',   // primary text
          dim:     '#cdd3ea',
          muted:   '#a0a9c8',
          faint:   '#8b95b8',   // faint, still readable on cards
        },
        gray: {
          50: '#f5f6fc', 100: '#e8ebf7', 200: '#dbe0f1', 300: '#cdd3ea', 400: '#a0a9c8',
          500: '#8f99bb', 600: '#8b95b8', 700: '#3b4873', 800: '#1f2742', 900: '#141a2e', 950: '#0b0f1e',
        },
        green:  palette.emerald,
        yellow: palette.amber,
        // The brand blue. Older class names (ember, accent-blue) point at it too.
        ember: {
          50: '#eef4ff', 100: '#dce8ff', 200: '#bfd5ff', 300: '#a3c2ff', 400: '#8ab2ff',
          500: '#6ea0ff', 600: '#4d82ec', 700: '#3866c4', 800: '#294c94', 900: '#1d3667',
        },
        accent: { blue: '#6ea0ff', cyan: '#67d3e8', green: '#34d399', red: '#f87171', amber: '#f9c27a', purple: '#b597f2' },
        dawn: { blue: '#6ea0ff', lilac: '#b597f2', rose: '#f29fb0', apricot: '#f9c27a' },
        gold: '#f9c27a',
        bull: '#34d399',
        bear: '#f87171',
      },
      fontFamily: {
        display: ['"Instrument Sans Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['"Instrument Sans Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        // Tabular monospace for price data
        mono: ['"JetBrains Mono Variable"', '"Fira Code"', 'ui-monospace', 'monospace'],
      },
      letterSpacing: {
        tightest: '-0.03em',
        headline: '-0.022em',
      },
      boxShadow: {
        'inset-border': 'inset 0 0 0 1px rgba(255, 255, 255, 0.04)',
        'ember-glow':   '0 0 40px -8px rgba(110, 160, 255, 0.45)',
        'card':         'inset 0 1px 0 0 rgba(255,255,255,0.03), 0 8px 28px -14px rgba(0,0,0,0.75)',
        'card-hover':   'inset 0 1px 0 0 rgba(255,255,255,0.05), 0 20px 50px -18px rgba(110,160,255,0.32)',
      },
      backgroundImage: {
        'grain':        "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.1' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.04 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        'ember-radial': 'radial-gradient(ellipse 80% 50% at 20% 0%, rgba(110,160,255,0.10), transparent 60%), radial-gradient(ellipse 60% 50% at 80% 100%, rgba(110,160,255,0.07), transparent 60%)',
      },
      animation: {
        'pulse-slow':  'pulse 3s cubic-bezier(0.4,0,0.6,1) infinite',
        'fade-in':     'fadeIn 0.6s cubic-bezier(0.22, 1, 0.36, 1) both',
        'rise':        'rise 0.7s cubic-bezier(0.22, 1, 0.36, 1) both',
        'rise-slow':   'rise 1s cubic-bezier(0.22, 1, 0.36, 1) both',
        'marquee':     'marquee 60s linear infinite',
        'marquee-rev': 'marquee-rev 80s linear infinite',
        'shimmer':     'shimmer 2.2s ease-in-out infinite',
        'blink':       'blink 1.2s steps(2, start) infinite',
        'ticker-up':   'ticker-up 0.5s cubic-bezier(0.22, 1, 0.36, 1)',
        'slide-up':    'rise 0.35s cubic-bezier(0.22, 1, 0.36, 1) both',
        'flash':       'flash 1.1s ease-out both',
        'glow-pulse':  'glow-pulse 3.5s ease-in-out infinite',
      },
      keyframes: {
        fadeIn:  { from: { opacity: 0 }, to: { opacity: 1 } },
        rise: {
          from: { opacity: 0, transform: 'translateY(18px)' },
          to:   { opacity: 1, transform: 'translateY(0)' },
        },
        marquee: {
          from: { transform: 'translateX(0)' },
          to:   { transform: 'translateX(-50%)' },
        },
        'marquee-rev': {
          from: { transform: 'translateX(-50%)' },
          to:   { transform: 'translateX(0)' },
        },
        shimmer: {
          '0%, 100%': { opacity: 0.5 },
          '50%':      { opacity: 1 },
        },
        flash: {
          '0%':   { opacity: 0 },
          '12%':  { opacity: 1 },
          '100%': { opacity: 0 },
        },
        blink: {
          '50%': { opacity: 0 },
        },
        'ticker-up': {
          from: { transform: 'translateY(8px)', opacity: 0 },
          to:   { transform: 'translateY(0)', opacity: 1 },
        },
        'glow-pulse': {
          '0%, 100%': { opacity: 0.35 },
          '50%':      { opacity: 0.7 },
        },
      },
    },
  },
  plugins: [],
}
