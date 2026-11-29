import { serve } from '@hono/node-server';

import { createRenderApp } from './render-app';

const port = Number(process.env['PORT'] ?? '8790');
serve({ fetch: createRenderApp().fetch, port }, ({ port: listening }) => {
  process.stdout.write(`studio-render listens on ${String(listening)}\n`);
});
