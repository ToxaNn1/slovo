import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The studio lives on its own host (ADR 0219): the page at `/`, its API under `/api`.
const backend = process.env['SLOVO_STUDIO_API_URL'] ?? 'http://localhost:8787';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { '/api': backend } },
});
