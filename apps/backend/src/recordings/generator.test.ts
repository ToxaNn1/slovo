import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { engineGenerator, scriptGenerator, type RecordingGenerator } from './generator';

// Stands in for recordings/generate.py: answers by the --out-dir protocol,
// failing every request whose text is «зламане».
const STUB = `
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const requests = JSON.parse(readFileSync(arg('--requests'), 'utf8'));
const out = arg('--out-dir');
mkdirSync(out, { recursive: true });
const results = requests.map((request) => {
  if (request.text === 'зламане') return { id: request.id, ok: false };
  writeFileSync(out + '/' + request.id + '.mp3', request.voice + ':' + request.text);
  return { id: request.id, ok: true, durationMs: 700 };
});
writeFileSync(out + '/results.json', JSON.stringify(results));
`;

describe('the script generator', () => {
  const dir = mkdtempSync(join(tmpdir(), 'generator-'));
  const stub = join(dir, 'stub.cjs');
  writeFileSync(stub, STUB);

  it('answers each request with its Recording, or with a failure, in request order', async () => {
    const generator = scriptGenerator({ command: [process.execPath, stub], modelDir: dir });
    const outcomes = await generator.record([
      { voice: 'oksana', text: 'обру́ч' },
      { voice: 'taras', text: 'зламане' },
    ]);
    expect(outcomes).toEqual({
      outcomes: [
        { ok: true, bytes: new Uint8Array(Buffer.from('oksana:обру́ч')), durationMs: 700 },
        { ok: false },
      ],
      timedOut: false,
    });
  });

  it('runs the script on two threads for torch and its maths libraries', async () => {
    const threads = join(dir, 'threads.cjs');
    writeFileSync(
      threads,
      `const { OMP_NUM_THREADS, MKL_NUM_THREADS, OPENBLAS_NUM_THREADS } = process.env;
console.log('threads ' + [OMP_NUM_THREADS, MKL_NUM_THREADS, OPENBLAS_NUM_THREADS].join(','));
${STUB}`,
    );
    const lines: string[] = [];
    const generator = scriptGenerator({
      command: [process.execPath, threads],
      modelDir: dir,
      log: (line) => lines.push(line),
    });
    await generator.record([{ voice: 'oksana', text: 'обру́ч' }]);
    expect(lines).toContain('threads 2,2,2');
  });

  it("gives the script none of the server's secrets, only what it runs on", async () => {
    const environment = join(dir, 'environment.cjs');
    writeFileSync(
      environment,
      `console.log('env ' + Object.keys(process.env).sort().join(','));
${STUB}`,
    );
    const lines: string[] = [];
    vi.stubEnv('DATABASE_URL', 'postgres://secret');
    try {
      const generator = scriptGenerator({
        command: [process.execPath, environment],
        modelDir: dir,
        log: (line) => lines.push(line),
      });
      await generator.record([{ voice: 'oksana', text: 'обру́ч' }]);
    } finally {
      vi.unstubAllEnvs();
    }
    const names =
      lines
        .find((line) => line.startsWith('env '))
        ?.slice(4)
        .split(',') ?? [];
    expect(names).toContain('PATH');
    expect(names).not.toContain('DATABASE_URL');
    expect(
      names.filter(
        (name) =>
          !['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL'].includes(name) &&
          // macOS adds its own text encoding to every process it starts.
          name !== '__CF_USER_TEXT_ENCODING',
      ),
    ).toEqual(['MKL_NUM_THREADS', 'OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS']);
  });

  it('stops a hung script at its time limit and fails the batch', async () => {
    const hung = join(dir, 'hung.cjs');
    writeFileSync(hung, 'setTimeout(() => {}, 60_000);');
    const generator = scriptGenerator({
      command: [process.execPath, hung],
      modelDir: dir,
      timeoutMs: 200,
    });
    const started = Date.now();
    await expect(generator.record([{ voice: 'oksana', text: 'обру́ч' }])).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it('stops at its time limit a script whose child process still holds its output', async () => {
    const holding = join(dir, 'holding.cjs');
    writeFileSync(
      holding,
      "require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8_000)'], { stdio: 'inherit' });" +
        'setTimeout(() => {}, 60_000);',
    );
    const generator = scriptGenerator({
      command: [process.execPath, holding],
      modelDir: dir,
      timeoutMs: 300,
    });
    const started = Date.now();
    await expect(generator.record([{ voice: 'oksana', text: 'обру́ч' }])).rejects.toThrow(
      /timed out/,
    );
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('keeps the Recordings a script made before its time limit stopped it', async () => {
    // Makes the first request's Recording, lists it, then hangs on the second.
    const slow = join(dir, 'slow.cjs');
    writeFileSync(
      slow,
      `const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const [first] = JSON.parse(readFileSync(arg('--requests'), 'utf8'));
const out = arg('--out-dir');
mkdirSync(out, { recursive: true });
writeFileSync(out + '/' + first.id + '.mp3', first.voice + ':' + first.text);
writeFileSync(out + '/results.json', JSON.stringify([{ id: first.id, ok: true, durationMs: 700 }]));
console.log('1/2 oksana 1.4 s');
console.error('RTF = 0.31');
setTimeout(() => {}, 60_000);`,
    );
    const lines: string[] = [];
    const generator = scriptGenerator({
      command: [process.execPath, slow],
      modelDir: dir,
      timeoutMs: 1_000,
      log: (line) => lines.push(line),
    });
    const outcomes = await generator.record([
      { voice: 'oksana', text: 'обру́ч' },
      { voice: 'taras', text: 'за́плава' },
    ]);
    expect(outcomes).toEqual({
      outcomes: [
        { ok: true, bytes: new Uint8Array(Buffer.from('oksana:обру́ч')), durationMs: 700 },
        { ok: false },
      ],
      timedOut: true,
    });
    // The seconds per request the script printed reach the log, though the run was killed.
    expect(lines).toEqual(expect.arrayContaining(['1/2 oksana 1.4 s', 'RTF = 0.31']));
  });

  it('records nothing for no requests, without running the script', async () => {
    const generator = scriptGenerator({ command: ['/nonexistent'], modelDir: dir });
    expect(await generator.record([])).toEqual({ outcomes: [], timedOut: false });
  });
});

describe('the engine generator', () => {
  // Reads its voices' requests as «<name>:<voice>:<text>» and keeps what it was asked.
  const engine = (name: string, asked: string[][], timedOut = false): RecordingGenerator => ({
    record: (requests) => {
      asked.push(requests.map(({ voice, text }) => `${voice}:${text}`));
      return Promise.resolve({
        outcomes: requests.map(({ voice, text }) => ({
          ok: true,
          bytes: new Uint8Array(Buffer.from(`${name}:${voice}:${text}`)),
          durationMs: 700,
        })),
        timedOut,
      });
    },
  });
  const read = (bytes: Uint8Array) => Buffer.from(bytes).toString();

  it('sends each request to the engine of its Narrator Voice and answers in request order', async () => {
    const old: string[][] = [];
    const holos: string[][] = [];
    const generator = engineGenerator([
      { voices: ['oksana', 'taras'], generator: engine('old', old) },
      { voices: ['solomiia'], generator: engine('holos', holos) },
    ]);
    const { outcomes, timedOut } = await generator.record([
      { voice: 'solomiia', text: 'обру́ч' },
      { voice: 'taras', text: 'обру́ч' },
      { voice: 'solomiia', text: 'за́плава' },
    ]);
    expect(old).toEqual([['taras:обру́ч']]);
    expect(holos).toEqual([['solomiia:обру́ч', 'solomiia:за́плава']]);
    expect(outcomes.map((outcome) => (outcome.ok ? read(outcome.bytes) : 'failed'))).toEqual([
      'holos:solomiia:обру́ч',
      'old:taras:обру́ч',
      'holos:solomiia:за́плава',
    ]);
    expect(timedOut).toBe(false);
  });

  it('fails a request whose Narrator Voice no engine reads and leaves an engine with no request alone', async () => {
    const old: string[][] = [];
    const generator = engineGenerator([{ voices: ['oksana'], generator: engine('old', old) }]);
    const { outcomes } = await generator.record([{ voice: 'solomiia', text: 'обру́ч' }]);
    expect(outcomes).toEqual([{ ok: false }]);
    expect(old).toEqual([]);
  });

  it('keeps the Recordings of one engine when the other fails, and says when either hit its time limit', async () => {
    const holos: string[][] = [];
    const broken: RecordingGenerator = {
      record: () => Promise.reject(new Error('no model')),
    };
    const generator = engineGenerator([
      { voices: ['oksana'], generator: broken },
      { voices: ['solomiia'], generator: engine('holos', holos, true) },
    ]);
    const { outcomes, timedOut } = await generator.record([
      { voice: 'oksana', text: 'обру́ч' },
      { voice: 'solomiia', text: 'обру́ч' },
    ]);
    expect(outcomes.map((outcome) => outcome.ok)).toEqual([false, true]);
    expect(timedOut).toBe(true);
  });
});
