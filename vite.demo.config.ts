// Preview-only config: swaps Supabase for the in-memory demo backend. Not used for real builds.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: [
    { find: 'virtual:pwa-register', replacement: fileURLToPath(new URL('./src/demo/pwa-stub.ts', import.meta.url)) },{ find: /^(\.{1,2}\/)+(lib\/)?supabase$/, replacement: fileURLToPath(new URL('./src/demo/fake.ts', import.meta.url)) }] },
  define: { 'import.meta.env.VITE_VAPID_PUBLIC_KEY': '""' },
})
