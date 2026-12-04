import { serve } from '@hono/node-server';

import { createRenderApp } from './render-app';
import { remotionRenderer } from './remotion-renderer';

const port = Number(process.env['PORT'] ?? '8790');
const renderer = remotionRenderer({ browserExecutable: process.env['REMOTION_BROWSER'] });
const { app } = createRenderApp({
  secret: process.env['STUDIO_RENDER_SECRET'],
  renderer,
  stills: renderer,
  postStills: renderer,
});
serve({ fetch: app.fetch, port }, ({ port: listening }) => {
  process.stdout.write(`studio-render listens on ${String(listening)}\n`);
});
