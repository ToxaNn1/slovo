import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { EditionConfigSchema, type EditionConfig } from '@slovo/contracts';
import { ContentSnapshotSchema, type ContentSnapshot } from '@slovo/contracts/api';
import { describe, expect, it, onTestFinished } from 'vitest';

import {
  downloadStarterMedia,
  fetchMedia,
  starterMediaFiles,
  starterWordIds,
  starterMediaOf,
  STARTER_WORDS,
  type StarterMediaList,
} from './starter-media';
import { fixtureDir, fixtureFile } from './test-support';

const config: EditionConfig = EditionConfigSchema.parse(
  JSON.parse(readFileSync(join(fixtureDir('valid'), 'edition.json'), 'utf8')),
);

const hash = (n: number) => n.toString(16).padStart(64, '0');

/** The snapshot fixture grown to 320 Words, every one recorded in both voices and illustrated. */
function snapshotOf320(): ContentSnapshot {
  const base = ContentSnapshotSchema.parse(
    JSON.parse(readFileSync(fixtureFile('snapshot.json'), 'utf8')),
  );
  const [first] = base.words;
  if (first === undefined) throw new Error('The snapshot fixture has no Word');
  const grown = Array.from({ length: 317 }, (_, i) => ({
    ...first,
    id: `w_st${String(i + 1).padStart(4, '0')}`,
    retired: i === 0,
  }));
  // The fixture retires the sample Word; here it is live, as an Edition keeps it.
  const words = [...base.words.map((word) => ({ ...word, retired: false })), ...grown].sort(
    (a, b) => a.id.localeCompare(b.id),
  );
  return {
    ...base,
    words,
    recordings: words.flatMap((word, i) =>
      ['anna', 'boris'].map((voice) => ({
        wordId: word.id,
        narratorVoice: voice,
        recordingKind: 'plain' as const,
        hash: hash(i),
        size: 1000 + i,
        durationMs: 900,
        retired: false,
      })),
    ),
    illustrations: words.map((word, i) => ({
      wordId: word.id,
      hash: hash(i),
      size: 2000 + i,
      retired: false,
    })),
    needsNewRecording: ['w_st0002'],
  };
}

describe('The Starter Media list', () => {
  const snapshot = snapshotOf320();
  const list = starterMediaOf(config, snapshot);
  const live = snapshot.words.filter((word) => !word.retired).map((word) => word.id);

  it('holds the first 300 live Words of the default Mix, in id order, and the sample Word', () => {
    expect(STARTER_WORDS).toBe(300);
    expect(list.wordIds).toEqual(live.slice(0, 300));
    expect(list.wordIds).not.toContain('w_st0001');
    expect(list.sampleWordId).toBe('w_fx0001');
    expect(list.voice).toBe('anna');
  });

  it("bundles the default voice's Recordings of those Words and the sample Word in every voice", () => {
    const recorded = list.files.filter((file) => file.kind === 'recording');
    const byVoice = (voice: string) =>
      recorded.filter((file) => file.voice === voice).map((file) => file.wordId);
    // The Word whose text changed since its Recordings waits for a new one.
    expect(byVoice('anna')).toEqual(list.wordIds.filter((id) => id !== 'w_st0002'));
    expect(byVoice('boris')).toEqual(['w_fx0001']);
    const sample = recorded.find((file) => file.voice === 'boris');
    expect(sample?.path).toMatch(/^recordings\/boris\/plain\/w_fx0001\.[0-9a-f]{64}\.mp3$/);
    expect(sample?.url).toBe(`https://media.slovo.test/${sample?.path ?? ''}`);
  });

  it('bundles the Illustrations of those Words with their sizes', () => {
    const pictures = list.files.filter((file) => file.kind === 'illustration');
    expect(pictures.map((file) => file.wordId)).toEqual(list.wordIds);
    expect(pictures[0]?.path).toMatch(/^illustrations\/w_fx0001\.[0-9a-f]{64}\.png$/);
    expect(pictures[0]?.size).toBeGreaterThan(2000 - 1);
  });

  it('takes only the Words of the Categories the default Mix lists', () => {
    const [first] = snapshot.words;
    const listed: EditionConfig = {
      ...config,
      userSettingDefaults: {
        ...config.userSettingDefaults,
        mix: { ...config.userSettingDefaults.mix, categories: ['elsewhere'] },
      },
    };
    const words = snapshot.words.map((word) =>
      word.id === first?.id ? word : { ...word, categoryId: 'elsewhere' },
    );
    const chosen = starterMediaOf(listed, { ...snapshot, words });
    expect(chosen.wordIds).not.toContain(first?.id);
    expect(chosen.wordIds).toHaveLength(300);
  });

  it('bundles the sample Word in every voice and its Illustration when the Mix leaves it out', () => {
    const listed: EditionConfig = {
      ...config,
      userSettingDefaults: {
        ...config.userSettingDefaults,
        mix: { ...config.userSettingDefaults.mix, categories: ['elsewhere'] },
      },
    };
    const words = snapshot.words.map((word) =>
      word.id === 'w_fx0001' ? word : { ...word, categoryId: 'elsewhere' },
    );
    const chosen = starterMediaOf(listed, { ...snapshot, words });
    const sample = chosen.files.filter((file) => file.wordId === 'w_fx0001');
    expect(chosen.wordIds).not.toContain('w_fx0001');
    expect(
      sample.map((file) => (file.kind === 'recording' ? `recording ${file.voice}` : file.kind)),
    ).toEqual(['recording anna', 'recording boris', 'illustration']);
  });

  it('joins every file to the Media Store base with one slash, however many the base ends with', () => {
    const slashed = starterMediaOf(config, {
      ...snapshot,
      mediaBase: 'https://media.slovo.test//',
    });
    for (const file of slashed.files) {
      expect(file.url).toBe(`https://media.slovo.test/${file.path}`);
    }
    expect(slashed.files.some((file) => file.kind === 'illustration')).toBe(true);
  });
});

describe('The Starter Media folder', () => {
  const list: StarterMediaList = {
    voice: 'anna',
    wordIds: ['w1'],
    sampleWordId: 'w1',
    files: [
      {
        kind: 'recording',
        wordId: 'w1',
        voice: 'anna',
        path: 'recordings/anna/plain/w1.a.mp3',
        url: 'https://m/r1',
        size: 3,
      },
      {
        kind: 'recording',
        wordId: 'w1',
        voice: 'boris',
        path: 'recordings/boris/plain/w1.b.mp3',
        url: 'https://m/r2',
        size: 3,
      },
      {
        kind: 'illustration',
        wordId: 'w1',
        path: 'illustrations/w1.c.png',
        url: 'https://m/i1',
        size: 4,
      },
    ],
  };

  it('holds no files before the build downloads them', () => {
    const dir = mkdtempSync(join(tmpdir(), 'starter-'));
    expect(starterMediaFiles(dir)).toEqual({});
  });

  it('gives Metro every file downloaded, by Media Store path', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'starter-'));
    const asked: string[] = [];
    const download = (url: string) => {
      asked.push(url);
      return Promise.resolve(new Uint8Array(url === 'https://m/i1' ? 4 : 3));
    };
    await downloadStarterMedia(list, dir, download);
    expect(starterMediaFiles(dir)).toEqual({
      'recordings/anna/plain/w1.a.mp3': join(dir, 'recordings/anna/plain/w1.a.mp3'),
      'recordings/boris/plain/w1.b.mp3': join(dir, 'recordings/boris/plain/w1.b.mp3'),
      'illustrations/w1.c.png': join(dir, 'illustrations/w1.c.png'),
    });
    // A second build downloads nothing it has.
    await downloadStarterMedia(list, dir, download);
    expect(asked).toHaveLength(3);
  });

  it('makes the folder when the Media Store holds no Starter Media yet', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'starter-')), 'starter-media');
    await downloadStarterMedia({ ...list, files: [] }, dir, () =>
      Promise.resolve(new Uint8Array()),
    );
    expect(starterMediaFiles(dir)).toEqual({});
    expect(existsSync(join(dir, 'list.json'))).toBe(true);
  });

  it('writes no list when a download ends short, so Metro bundles none of it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'starter-'));
    await expect(
      downloadStarterMedia(list, dir, () => Promise.resolve(new Uint8Array(1))),
    ).rejects.toThrow('ended at 1 of 3 bytes');
    expect(existsSync(join(dir, 'list.json'))).toBe(false);
    expect(starterMediaFiles(dir)).toEqual({});
  });

  it('gives Metro the Starter Words once the build listed them, none before', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'starter-'));
    expect(starterWordIds(dir)).toEqual([]);
    await downloadStarterMedia({ ...list, wordIds: ['w1', 'w2'], files: [] }, dir, () =>
      Promise.resolve(new Uint8Array()),
    );
    expect(starterWordIds(dir)).toEqual(['w1', 'w2']);
  });
});

describe('a Media Store download', () => {
  it('gives up on a server that never answers, instead of hanging the build', async () => {
    // A server that takes the request and never answers it.
    const server = createServer(() => undefined);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => {
      server.closeAllConnections();
      server.close();
    });
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;

    const download = fetchMedia({ timeoutMs: 50, attempts: 1 })(
      `http://127.0.0.1:${String(port)}/a.mp3`,
    );

    await expect(download).rejects.toThrow();
  });
});

describe('a Media Store download that the server turns away for a while', () => {
  const url = 'https://media.example/a.mp3';
  const bytes = new Uint8Array([1, 2, 3]);

  /** A server that gives the answers in turn, then the file; a thrown Error is a network failure. */
  function serverAnswering(
    ...answers: (number | Error | { status: number; retryAfter: string })[]
  ) {
    const calls: string[] = [];
    const fake = (input: string): Promise<Response> => {
      calls.push(input);
      const answer = answers.shift();
      if (answer === undefined) return Promise.resolve(new Response(bytes, { status: 200 }));
      if (answer instanceof Error) return Promise.reject(answer);
      if (typeof answer === 'number')
        return Promise.resolve(new Response(null, { status: answer }));
      return Promise.resolve(
        new Response(null, {
          status: answer.status,
          headers: { 'retry-after': answer.retryAfter },
        }),
      );
    };
    return { fetch: fake, calls };
  }

  /** A clock that moves only when the download sleeps. */
  function clock() {
    let time = Date.UTC(2026, 11, 21, 10, 0, 0);
    const waits: number[] = [];
    return {
      waits,
      now: () => time,
      sleep: (ms: number) => {
        waits.push(ms);
        time += ms;
        return Promise.resolve();
      },
    };
  }

  it('waits as long as a 429 asks in seconds, then downloads the file', async () => {
    const server = serverAnswering({ status: 429, retryAfter: '3' });
    const time = clock();

    const got = await fetchMedia({ fetch: server.fetch, sleep: time.sleep, now: time.now })(url);

    expect(got).toEqual(bytes);
    expect(server.calls).toEqual([url, url]);
    expect(time.waits).toEqual([3000]);
  });

  it('waits until the date a 429 names', async () => {
    const time = clock();
    const at = new Date(time.now() + 5000).toUTCString();
    const server = serverAnswering({ status: 429, retryAfter: at });

    await fetchMedia({ fetch: server.fetch, sleep: time.sleep, now: time.now })(url);

    expect(time.waits).toEqual([5000]);
  });

  it('backs off longer each time the server fails or the network drops', async () => {
    const server = serverAnswering(503, new TypeError('fetch failed'), 500);
    const time = clock();

    const got = await fetchMedia({ fetch: server.fetch, sleep: time.sleep, now: time.now })(url);

    expect(got).toEqual(bytes);
    expect(server.calls).toHaveLength(4);
    expect(time.waits).toEqual([1000, 2000, 4000]);
  });

  it('does not ask again for a file the server does not have', async () => {
    const server = serverAnswering(404);
    const time = clock();

    await expect(
      fetchMedia({ fetch: server.fetch, sleep: time.sleep, now: time.now })(url),
    ).rejects.toThrow(`${url} answered 404`);
    expect(server.calls).toHaveLength(1);
    expect(time.waits).toEqual([]);
  });

  it('gives up after its attempts, naming the last answer', async () => {
    const server = serverAnswering(429, 429, 429);
    const time = clock();

    await expect(
      fetchMedia({ fetch: server.fetch, sleep: time.sleep, now: time.now, attempts: 3 })(url),
    ).rejects.toThrow(`${url} answered 429`);
    expect(server.calls).toHaveLength(3);
  });

  it('gives up rather than wait past its time budget', async () => {
    const server = serverAnswering({ status: 429, retryAfter: '600' });
    const time = clock();

    await expect(
      fetchMedia({ fetch: server.fetch, sleep: time.sleep, now: time.now, retryForMs: 60_000 })(
        url,
      ),
    ).rejects.toThrow(`${url} answered 429`);
    expect(time.waits).toEqual([]);
  });
});
