import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['caps-logo.png'],
      manifest: {
        name: 'C.A.P.S. — Continuous Anomaly Protection System',
        short_name: 'C.A.P.S.',
        description: 'Autonomous public safety monitoring platform',
        start_url: '/',
        display: 'standalone',
        background_color: '#0f172a',
        theme_color: '#1D9E75',
        icons: [
          { src: '/caps-logo-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/caps-logo-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/caps-logo-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      devOptions: { enabled: false }
    })
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:8000', changeOrigin: true },
      '/ws': { target: 'ws://localhost:8000', ws: true },
      '/video': { target: 'http://localhost:8000', changeOrigin: true },
      '/clips': { target: 'http://localhost:8000', changeOrigin: true },
      '/static': { target: 'http://localhost:8000', changeOrigin: true }
    }
  }
})
