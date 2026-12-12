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
        sans: ['"Public Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        float: 'var(--shadow-float)',
        sheet: 'var(--shadow-sheet)',
      },
    },
  },
  plugins: [],
};
