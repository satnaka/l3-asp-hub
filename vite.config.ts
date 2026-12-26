import {offlineSimulator} from './scripts/offline-build.mjs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  server: { proxy: { '/api': { target:'http://127.0.0.1:5194', changeOrigin:false, ws:true } } },
  plugins: [react(), tailwindcss(), offlineSimulator()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
})
