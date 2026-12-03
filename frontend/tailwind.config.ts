import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './hooks/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Minimal professional palette built on Zinc + a single accent.
        // Theme colors are driven by CSS variables (see globals.css) so the
        // whole app switches between dark and light by toggling html.light.
        background: 'rgb(var(--c-background) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)',
        elevated: 'rgb(var(--c-elevated) / <alpha-value>)',
        'elevated-hover': 'rgb(var(--c-elevated-hover) / <alpha-value>)',
        border: 'rgb(var(--c-border) / <alpha-value>)',
        strong: 'rgb(var(--c-strong) / <alpha-value>)',
        foreground: 'rgb(var(--c-foreground) / <alpha-value>)',
        muted: 'rgb(var(--c-muted) / <alpha-value>)',
        subtle: 'rgb(var(--c-subtle) / <alpha-value>)',
        danger: 'rgb(var(--c-danger) / <alpha-value>)',
        success: 'rgb(var(--c-success) / <alpha-value>)',
        accent: {
          DEFAULT: 'rgb(var(--c-accent) / <alpha-value>)',
          hover: 'rgb(var(--c-accent-hover) / <alpha-value>)',
          muted: 'rgb(var(--c-accent-muted) / <alpha-value>)',
          foreground: 'rgb(var(--c-accent-foreground) / <alpha-value>)',
        },
        'role-company': {
          DEFAULT: 'rgb(var(--c-role-company) / <alpha-value>)',
          foreground: 'rgb(var(--c-role-company-foreground) / <alpha-value>)',
          border: 'rgb(var(--c-role-company-border) / <alpha-value>)',
        },
        'role-jobseeker': {
          DEFAULT: 'rgb(var(--c-role-jobseeker) / <alpha-value>)',
          foreground: 'rgb(var(--c-role-jobseeker-foreground) / <alpha-value>)',
          border: 'rgb(var(--c-role-jobseeker-border) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: [
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
      },
      borderRadius: {
        xl: '0.875rem',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'toast-in': {
          from: { opacity: '0', transform: 'translateY(12px) scale(0.97)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.15s ease-out',
        'toast-in': 'toast-in 0.2s cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};

export default config;
