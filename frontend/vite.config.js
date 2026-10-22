import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // Dev backend runs on 5001 (macOS AirPlay Receiver owns 5000). In dev,
      // DEV_ACCESS_JWT stands in for the token Cloudflare Access adds in production.
      '/api': {
        target: 'http://localhost:5001',
        headers: process.env.DEV_ACCESS_JWT ? { 'Cf-Access-Jwt-Assertion': process.env.DEV_ACCESS_JWT } : {},
      },
    }
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test-setup.js',
  },
})
