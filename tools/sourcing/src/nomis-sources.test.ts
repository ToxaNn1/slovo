import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadNomisOcr, type NomisOcrSource } from './nomis-sources';

const text = '1. У Бога все мога. Ном.\n';
const bytes = new TextEncoder().encode(text);
const source: NomisOcrSource = {
  url: 'https://archive.org/download/nomis1864/nomis1864_djvu.txt',
  sha256: createHash('sha256').update(bytes).digest('hex'),
};

function options(download: (url: string) => Promise<Uint8Array>) {
  return { cacheDir: mkdtempSync(join(tmpdir(), 'nomis-')), download, log: () => undefined };
}

describe('loadNomisOcr', () => {
  it('downloads the pinned OCR text once and reads it from the cache after', async () => {
    const urls: string[] = [];
    const run = options((url) => {
      urls.push(url);
      return Promise.resolve(bytes);
    });
    expect(await loadNomisOcr(run, source)).toBe(text);
    expect(await loadNomisOcr(run, source)).toBe(text);
    expect(urls).toEqual([source.url]);
  });

  it('refuses a file whose SHA-256 is not the pinned one', async () => {
    const run = options(() => Promise.resolve(new TextEncoder().encode('другий текст')));
    await expect(loadNomisOcr(run, source)).rejects.toThrow(/not the pinned/u);
  });
});
