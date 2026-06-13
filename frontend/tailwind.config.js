/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        caps: {
          emerald: '#1D9E75',
          'emerald-hover': '#17856A',
          dark: '#0f172a',
          slate: '#0a1628',
          card: '#0d1525',
          border: '#1e293b',
        }
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'monospace'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      animation: {
        'pulse-green': 'pulseGreen 2s ease-in-out infinite',
        'flash-red': 'flashRed 0.8s ease-in-out infinite',
        'glow-amber': 'glowAmber 1.5s ease-in-out infinite',
        'slide-in': 'slideIn 0.4s ease-out',
        'fade-in': 'fadeIn 0.3s ease-out',
        'bounce-in': 'bounceIn 0.5s ease-out',
      },
      keyframes: {
        pulseGreen: {
          '0%, 100%': { boxShadow: '0 0 8px rgba(29, 158, 117, 0.4)' },
          '50%': { boxShadow: '0 0 24px rgba(29, 158, 117, 0.8)' },
        },
        flashRed: {
          '0%, 100%': { opacity: '1', boxShadow: '0 0 8px rgba(239, 68, 68, 0.5)' },
          '50%': { opacity: '0.7', boxShadow: '0 0 30px rgba(239, 68, 68, 0.9)' },
        },
        glowAmber: {
          '0%, 100%': { boxShadow: '0 0 6px rgba(245, 158, 11, 0.3)' },
          '50%': { boxShadow: '0 0 18px rgba(245, 158, 11, 0.6)' },
        },
        slideIn: {
          '0%': { transform: 'translateY(-20px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        bounceIn: {
          '0%': { transform: 'scale(0.9)', opacity: '0' },
          '60%': { transform: 'scale(1.02)' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
      }
    },
  },
  plugins: [],
}
