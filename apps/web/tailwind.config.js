/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(var(--rgb-bg-canvas) / <alpha-value>)',
        surface: 'rgb(var(--rgb-bg-surface) / <alpha-value>)',
        muted: 'rgb(var(--rgb-bg-muted) / <alpha-value>)',
        ink: {
          primary: 'rgb(var(--rgb-ink-primary) / <alpha-value>)',
          secondary: 'rgb(var(--rgb-ink-secondary) / <alpha-value>)',
          muted: 'rgb(var(--rgb-ink-muted) / <alpha-value>)',
        },
        border: {
          subtle: 'rgb(var(--rgb-border-subtle) / <alpha-value>)',
          strong: 'rgb(var(--rgb-border-strong) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--rgb-accent) / <alpha-value>)',
          hover: 'rgb(var(--rgb-accent-hover) / <alpha-value>)',
          soft: 'rgb(var(--rgb-accent-soft) / <alpha-value>)',
        },
        brand: {
          blue: 'rgb(var(--rgb-brand-blue) / <alpha-value>)',
          cyan: 'rgb(var(--rgb-brand-cyan) / <alpha-value>)',
          sky: 'rgb(var(--rgb-brand-sky) / <alpha-value>)',
          purple: 'rgb(var(--rgb-brand-purple) / <alpha-value>)',
          orange: 'rgb(var(--rgb-brand-orange) / <alpha-value>)',
        },
        status: {
          synced: 'rgb(var(--rgb-status-synced) / <alpha-value>)',
          'synced-bg': 'rgb(var(--rgb-status-synced-bg) / <alpha-value>)',
          pending: 'rgb(var(--rgb-status-pending) / <alpha-value>)',
          'pending-bg': 'rgb(var(--rgb-status-pending-bg) / <alpha-value>)',
          syncing: 'rgb(var(--rgb-status-syncing) / <alpha-value>)',
          'syncing-bg': 'rgb(var(--rgb-status-syncing-bg) / <alpha-value>)',
          error: 'rgb(var(--rgb-status-error) / <alpha-value>)',
          'error-bg': 'rgb(var(--rgb-status-error-bg) / <alpha-value>)',
          offline: 'rgb(var(--rgb-status-offline) / <alpha-value>)',
          'offline-bg': 'rgb(var(--rgb-status-offline-bg) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['"Work Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Montserrat"', '"Work Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      backgroundImage: {
        'brand-bar': 'var(--gradient-brand-bar)',
        'brand-cta': 'var(--gradient-brand-cta)',
        'brand-accent': 'var(--gradient-brand-accent)',
        'hero-soft': 'var(--gradient-hero-soft)',
      },
      boxShadow: {
        float: 'var(--shadow-float)',
        sheet: 'var(--shadow-sheet)',
        panel: 'var(--shadow-panel)',
        'panel-lift': 'var(--shadow-panel-lift)',
      },
    },
  },
  // hover: solo en dispositivos con puntero real; en táctil se quedaba pegado tras tocar.
  future: { hoverOnlyWhenSupported: true },
  plugins: [],
};
