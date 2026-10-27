import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // MapLibre loads its web worker from a file next to its own module; pre-bundling moves the
  // module and breaks that path in the dev server.
  optimizeDeps: { exclude: ['maplibre-gl'] },
  test: {
    environment: 'jsdom',
    globals: true,
  },
})
