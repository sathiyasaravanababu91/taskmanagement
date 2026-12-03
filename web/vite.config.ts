import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The dev server proxies /api to the YARP gateway, so the browser only ever
// talks to one origin and no CORS preflight is needed in development.
const gatewayUrl = process.env.VITE_GATEWAY_URL ?? 'http://127.0.0.1:7080'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Bound explicitly to IPv4: Vite would otherwise listen on [::1] only, which
    // tooling that resolves "localhost" to 127.0.0.1 cannot reach.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: gatewayUrl,
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
    proxy: {
      '/api': {
        target: gatewayUrl,
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: true,
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      reporter: ['text', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx'],
    },
  },
})
