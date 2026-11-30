import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { expect, it } from 'vitest';

const run = promisify(execFile);
const APP = fileURLToPath(new URL('..', import.meta.url));

// The image starts the server with plain Node and tsx, not Vite: a font or a
// sound reached from the server's own imports stops it before it listens.
// Remotion's webpack bundles those assets; the Node process must never load them.
it('loads the renderer under plain Node, as the image starts it', async () => {
  const { stdout } = await run(
    process.execPath,
    [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      "await import('./src/remotion-renderer.ts'); process.stdout.write('loaded');",
    ],
    { cwd: APP },
  );
  expect(stdout).toBe('loaded');
}, 30_000);
