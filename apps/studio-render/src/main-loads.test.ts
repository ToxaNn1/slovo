import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

const APP = fileURLToPath(new URL('..', import.meta.url));
const DOCKERFILE = fileURLToPath(new URL('../../../studio-render.Dockerfile', import.meta.url));

/** The image's start command, read from the Dockerfile's exec-form CMD. */
function imageCommand(): string[] {
  const line = readFileSync(DOCKERFILE, 'utf8')
    .split('\n')
    .findLast((text) => text.startsWith('CMD '));
  if (line === undefined) throw new Error('studio-render.Dockerfile has no CMD');
  const command: unknown = JSON.parse(line.slice('CMD '.length));
  if (!Array.isArray(command) || !command.every((part) => typeof part === 'string')) {
    throw new Error('the CMD is not the exec form');
  }
  return command;
}

// The image starts the server with plain Node and tsx, not Vite: a font or a
// sound reached from the server's own imports stops it before it listens
// (ERR_UNKNOWN_FILE_EXTENSION on a .ttf). Remotion's webpack bundles those
// assets; the Node process must never load them. So the service is started
// here exactly as the image starts it, and must answer its health check.
it('starts with the image command and answers its health check', async () => {
  const [program, ...args] = imageCommand();
  expect(program).toBe('node');
  const port = String(20_000 + Math.floor(Math.random() * 20_000));
  const child = spawn(process.execPath, args, {
    cwd: APP,
    env: { ...process.env, NODE_ENV: 'production', PORT: port },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
  try {
    const listening = await new Promise<boolean>((resolve) => {
      child.stdout.on('data', () => {
        if (output.includes('listens on')) resolve(true);
      });
      child.on('exit', () => {
        resolve(false);
      });
    });
    expect(listening, output).toBe(true);
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    expect(health.status).toBe(200);
  } finally {
    child.kill();
  }
}, 30_000);
