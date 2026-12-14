import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { GRAC_LINES, fetchGrac, gracUrl, parseGrac } from './grac';
import { PoliteClient, POLITE_INTERVAL_MS, type FetchResponse } from './polite-client';

const fixturesDir = fileURLToPath(new URL('../fixtures/grac/', import.meta.url));
const fixture = (name: string) => readFileSync(join(fixturesDir, name), 'utf8');

/** A client over a fake network and clock, and what it was asked when. */
function client(answer: (url: string) => FetchResponse, cacheDir = tmpCache()) {
  let now = 0;
  const asked: { url: string; at: number }[] = [];
  const make = () =>
    new PoliteClient(
      (url) => {
        asked.push({ url, at: now });
        return Promise.resolve(answer(url));
      },
      {
        now: () => now,
        sleep: (ms) => {
          now += ms;
          return Promise.resolve();
        },
      },
      cacheDir,
      POLITE_INTERVAL_MS,
    );
  return { make, asked };
}

function tmpCache() {
  return mkdtempSync(join(tmpdir(), 'slovo-grac-'));
}

describe('gracUrl', () => {
  it('asks the concordance of grac19a for the Lemma, as JSON, a few lines with eight words of context', () => {
    const url = new URL(gracUrl('дзвонар'));
    expect(url.origin + url.pathname).toBe(
      'https://sketch.uacorpus.org/bonito/run.cgi/concordance',
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      corpname: 'grac19a',
      q: 'q[lemma="дзвонар"]',
      pagesize: String(GRAC_LINES),
      format: 'json',
      kwicleftctx: '-8',
      kwicrightctx: '8',
    });
  });
});

describe('parseGrac', () => {
  it('reads the hit count, the hits per million and each line with the Lemma marked', () => {
    expect(parseGrac(fixture('dzvonar.json'))).toEqual({
      hits: 1061,
      perMillion: 0.52,
      lines: [
        'уранці старий [дзвонар] вийшов на дзвіницю й ударив у великий дзвін',
        'усе село знало, що [дзвонаря] кличуть на весілля раніше за музик',
        '[Дзвонарі] з сусідніх парафій зійшлися на свято',
      ],
    });
  });

  it('reads a Lemma the corpus does not have as no hits', () => {
    expect(parseGrac(fixture('no-hits.json'))).toEqual({ hits: 0, perMillion: 0, lines: [] });
  });

  it('refuses an answer that is not a concordance', () => {
    expect(parseGrac('<html>Bot check</html>')).toBeUndefined();
    expect(parseGrac('{"error": "corpus not found"}')).toBeUndefined();
  });
});

describe('fetchGrac', () => {
  it('asks once per Lemma, at least the polite interval apart, and answers a later ask from the cache', async () => {
    const { make, asked } = client((url) => ({
      status: 200,
      body: fixture(url.includes('%D0%B4%D0%B7') ? 'dzvonar.json' : 'no-hits.json'),
    }));
    const one = make();
    expect((await fetchGrac(one, 'дзвонар'))?.hits).toBe(1061);
    expect((await fetchGrac(one, 'жжхфф'))?.hits).toBe(0);
    expect((await fetchGrac(make(), 'дзвонар'))?.hits).toBe(1061);
    expect(asked).toHaveLength(2);
    const [first, second] = asked;
    expect((second?.at ?? 0) - (first?.at ?? 0)).toBeGreaterThanOrEqual(2000);
  });

  it('gives no usage when the corpus cannot be reached, so the draft goes on without it', async () => {
    const { make } = client(() => ({ status: 503, body: 'Busy' }));
    expect(await fetchGrac(make(), 'дзвонар')).toBeUndefined();
  });
});
