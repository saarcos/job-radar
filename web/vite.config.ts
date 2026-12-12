import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // In development Vite serves the screen and FastAPI the data. Through this
    // proxy the browser sees a single origin, as in the Docker image, so the
    // API needs no CORS headers. 127.0.0.1 and not localhost, which Windows
    // resolves to ::1 first, where the API does not listen.
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
})
