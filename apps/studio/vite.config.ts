import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The studio lives on its own host (ADR 0219): the page at `/`, its API under `/api`.
const backend = process.env['SLOVO_STUDIO_API_URL'] ?? 'http://localhost:8787';
const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // changeOrigin: the live host routes by its own name (STUDIO_HOST).
  server: { proxy: { '/api': { target: backend, changeOrigin: true } } },
  build: {
    rolldownOptions: {
      // The free-style Player's sandboxed frame is a page of its own (#2256).
      input: { main: page('index.html'), frame: page('freestyle-frame.html') },
    },
  },
});
