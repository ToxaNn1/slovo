// @ts-check
import { fileURLToPath } from 'node:url';

import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import { REPO_DIR, openAppConfig } from '@slovo/language-pack/edition';

import { packWordPages } from './src/word-packs';

// The site is static, built to dist/ by Cloudflare Pages on every push to main
// and every night (.github/workflows/pages.yml), and served at the app's domain,
// the AppConfig's `domain` (ADR 0065).
const { domain } = openAppConfig(REPO_DIR).config;

export default defineConfig({
  // The address canonical links, og:image and the sitemap name.
  site: `https://${domain}`,
  // Cloudflare Pages serves uk/privacy.html at /uk/privacy, the address the app links (ADR 0049).
  build: { format: 'file' },
  // A link's page loads when the pointer rests on it or it takes focus, so the
  // next page opens at once; static pages only, no API call.
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  integrations: [
    react(),
    {
      name: 'word-packs',
      hooks: {
        'astro:build:done': ({ dir, logger }) => {
          logger.info(`${String(packWordPages(fileURLToPath(dir)))} Word pages packed.`);
        },
      },
    },
  ],
  vite: {
    plugins: [tailwindcss()],
    // The site's own scripts stay files in /_astro/, never inline in a page,
    // so the CSP in public/_headers allows them as 'self' with no hash to
    // keep. Other assets inline as Vite decides.
    build: { assetsInlineLimit: (file) => (file.endsWith('.js') ? false : undefined) },
  },
});
