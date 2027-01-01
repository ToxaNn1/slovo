import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import worker from '../public/_worker.js';
import { packWordPages } from './word-packs';

let dist: string;

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'word-packs-'));
  mkdirSync(join(dist, 'slovo', 'litera'), { recursive: true });
  writeFileSync(join(dist, 'slovo', 'litera', 'a.html'), 'letter');
  for (const slug of ['akant', 'bairak', 'kniazhyi', 'krakeliur', 'yaskir'])
    writeFileSync(join(dist, 'slovo', `${slug}.html`), `<h1>${slug}</h1>`);
});

afterEach(() => {
  rmSync(dist, { recursive: true });
});

/** The site's own file server: a page at its address without «.html», else the 404 page. */
const assets = {
  fetch: (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    const file = join(dist, pathname.endsWith('.json') ? pathname : `${pathname}.html`);
    return Promise.resolve(
      existsSync(file)
        ? new Response(readFileSync(file), { headers: { 'X-Frame-Options': 'DENY', ETag: '"x"' } })
        : new Response('not found', { status: 404 }),
    );
  },
};

const get = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(`https://slovo.test${path}`, init), { ASSETS: assets });

describe('packWordPages', () => {
  it('moves only the Word pages past the limit out of the folder', () => {
    expect(packWordPages(dist, 2)).toBe(3);
    expect(readdirSync(join(dist, 'slovo')).sort()).toEqual([
      'akant.html',
      'bairak.html',
      'litera',
    ]);
  });

  it('leaves a site under the limit as it is', () => {
    expect(packWordPages(dist, 5)).toBe(0);
    expect(existsSync(join(dist, 'slovo-packs'))).toBe(false);
  });
});

describe('the Word pages worker', () => {
  beforeEach(() => {
    packWordPages(dist, 2);
  });

  it.each(['akant', 'bairak', 'kniazhyi', 'krakeliur', 'yaskir'])(
    'answers /slovo/%s with its page, packed or not',
    async (slug) => {
      const answer = await get(`/slovo/${slug}`);
      expect(answer.status).toBe(200);
      expect(await answer.text()).toBe(`<h1>${slug}</h1>`);
    },
  );

  it("gives a packed page the site's headers, as HTML", async () => {
    const { headers } = await get('/slovo/yaskir');
    expect(headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(headers.get('X-Frame-Options')).toBe('DENY');
    expect(headers.get('ETag')).toBeNull();
  });

  it.each(['/slovo/yaskir.html?from=tt', '/slovo/yaskir/?from=tt'])(
    'sends %s to the one address of the page',
    async (path) => {
      const answer = await get(path);
      expect(answer.status).toBe(308);
      expect(answer.headers.get('Location')).toBe('/slovo/yaskir?from=tt');
    },
  );

  it.each(['/slovo/nemaie', '/slovo/constructor', '/slovo/yaskir/x'])(
    'keeps the 404 page for %s',
    async (path) => {
      expect((await get(path)).status).toBe(404);
    },
  );

  it('answers HEAD without the page', async () => {
    const answer = await get('/slovo/yaskir', { method: 'HEAD' });
    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe('');
  });
});
