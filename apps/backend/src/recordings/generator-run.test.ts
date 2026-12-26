import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { engineGenerator, scriptGenerator, type RecordingGenerator } from './generator';

// Answers by the --out-dir protocol, as recordings/generate.py does, and
// prints its arguments first.
const ANSWER = `
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
console.log('model ' + arg('--model'));
console.log('requests ' + arg('--requests'));
const requests = JSON.parse(readFileSync(arg('--requests'), 'utf8'));
const out = arg('--out-dir');
mkdirSync(out, { recursive: true });
const results = requests.slice(0, typeof MADE === 'number' ? MADE : requests.length).map((request) => {
  writeFileSync(out + '/' + request.id + '.mp3', request.text);
  return { id: request.id, ok: true, durationMs: 500 };
});
writeFileSync(out + '/results.json', JSON.stringify(results));
`;

const dir = mkdtempSync(join(tmpdir(), 'generator-run-'));
function script(name: string, source: string): string {
  const path = join(dir, name);
  writeFileSync(path, source);
  return path;
}

const requests = [
  { voice: 'oksana', text: 'обру́ч' },
  { voice: 'oksana', text: 'за́плава' },
];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('a run of the script generator', () => {
  it('passes the model and the requests, logs each line, and leaves no work folder', async () => {
    const lines: string[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const generator = scriptGenerator({
      command: [process.execPath, script('answer.cjs', ANSWER)],
      modelDir: '/models/oksana',
      log: (line) => lines.push(line),
    });

    const batch = await generator.record(requests);

    expect(batch.outcomes.map((outcome) => outcome.ok)).toEqual([true, true]);
    expect(lines).toContain('model /models/oksana');
    const requestsLine = lines.find((line) => line.startsWith('requests '));
    expect(requestsLine).toMatch(/requests\.json$/);
    expect(existsSync(dirname(requestsLine?.slice('requests '.length) ?? '/'))).toBe(false);
    expect(error).not.toHaveBeenCalled();
  });

  it('logs the lines under its name by default', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const generator = scriptGenerator({
      command: [process.execPath, script('answer.cjs', ANSWER)],
      modelDir: '/models/oksana',
    });

    await generator.record(requests);

    expect(log).toHaveBeenCalledWith('recordings: model /models/oksana');
  });

  it('gives the script the home, the temporary folder and the language it runs on', async () => {
    vi.stubEnv('HOME', '/home/reader');
    vi.stubEnv('TMPDIR', dir);
    vi.stubEnv('LANG', 'uk_UA.UTF-8');
    vi.stubEnv('LC_ALL', 'uk_UA.UTF-8');
    const lines: string[] = [];
    const generator = scriptGenerator({
      command: [
        process.execPath,
        script(
          'environment.cjs',
          `const { HOME, TMPDIR, LANG, LC_ALL } = process.env;
console.log('env ' + [HOME, TMPDIR, LANG, LC_ALL].join(','));
${ANSWER}`,
        ),
      ],
      modelDir: dir,
      log: (line) => lines.push(line),
    });

    await generator.record(requests);

    expect(lines).toContain(`env /home/reader,${dir},uk_UA.UTF-8,uk_UA.UTF-8`);
  });

  it('gives the script no input to wait for', async () => {
    const generator = scriptGenerator({
      command: [
        process.execPath,
        script(
          'stdin.cjs',
          `process.stdin.resume();
process.stdin.on('end', () => {
${ANSWER}
});`,
        ),
      ],
      modelDir: dir,
      timeoutMs: 3000,
    });

    await expect(generator.record(requests)).resolves.toMatchObject({ timedOut: false });
  });

  it('fails the batch of a script that exits with an error and lists nothing', async () => {
    const generator = scriptGenerator({
      command: [process.execPath, script('fail.cjs', 'process.exit(3);')],
      modelDir: dir,
    });

    await expect(generator.record(requests)).rejects.toThrow('the script exited with 3');
  });

  it('fails the batch of a script a signal killed, naming the signal', async () => {
    const generator = scriptGenerator({
      command: [process.execPath, script('killed.cjs', "process.kill(process.pid, 'SIGTERM');")],
      modelDir: dir,
    });

    await expect(generator.record(requests)).rejects.toThrow('the script exited with SIGTERM');
  });

  it('fails the batch of a program that cannot start', async () => {
    const generator = scriptGenerator({ command: [join(dir, 'no-such-python')], modelDir: dir });

    await expect(generator.record(requests)).rejects.toThrow(/ENOENT/);
  });

  it('keeps what a script that then failed listed, and says where it stopped', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const generator = scriptGenerator({
      command: [
        process.execPath,
        script('partly.cjs', `const MADE = 1;\n${ANSWER}\nprocess.exit(2);`),
      ],
      modelDir: dir,
    });

    const batch = await generator.record(requests);

    expect(batch).toEqual({
      outcomes: [
        { ok: true, bytes: new Uint8Array(Buffer.from('обру́ч')), durationMs: 500 },
        { ok: false },
      ],
      timedOut: false,
    });
    expect(error).toHaveBeenCalledWith(
      'recordings: the generator stopped after 1 of 2 requests: the script exited with 2',
    );
  });

  it('stops at its time limit a script that ended while its child still holds the output', async () => {
    const generator = scriptGenerator({
      command: [
        process.execPath,
        script(
          'gone.cjs',
          "require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8_000)'], { stdio: 'inherit' }).unref();",
        ),
      ],
      modelDir: dir,
      timeoutMs: 300,
    });
    const started = performance.now();

    await expect(generator.record(requests)).rejects.toThrow('timed out after 300 ms');
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});

describe('the engine generator', () => {
  it('names the voices of an engine that failed', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken: RecordingGenerator = { record: () => Promise.reject(new Error('no model')) };
    const generator = engineGenerator([{ voices: ['oksana', 'taras'], generator: broken }]);

    await expect(generator.record(requests)).resolves.toEqual({
      outcomes: [{ ok: false }, { ok: false }],
      timedOut: false,
    });
    expect(error).toHaveBeenCalledWith('recordings: the engine of oksana, taras failed: no model');
  });

  it('fails a request its engine gave no outcome for', async () => {
    const short: RecordingGenerator = {
      record: () =>
        Promise.resolve({
          outcomes: [{ ok: true, bytes: new Uint8Array([1]), durationMs: 1 }],
          timedOut: false,
        }),
    };

    await expect(
      engineGenerator([{ voices: ['oksana'], generator: short }]).record(requests),
    ).resolves.toEqual({
      outcomes: [{ ok: true, bytes: new Uint8Array([1]), durationMs: 1 }, { ok: false }],
      timedOut: false,
    });
  });
});
