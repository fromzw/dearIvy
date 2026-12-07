import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  // The account server (functions/api) runs beside Vite in development: `npm run dev:api`.
  server: { proxy: { '/api': 'http://127.0.0.1:8788' } },
})
