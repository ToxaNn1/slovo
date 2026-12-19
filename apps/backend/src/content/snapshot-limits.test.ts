import { ukrainianFolder, ukrainianSnapshot } from '@slovo/language-pack/test-support';
import { describe, expect, it } from 'vitest';

import { newIp, testApp } from '../test-support';

const SNAPSHOT = '/v1/editions/uk/content/snapshot';

describe('the content snapshot', () => {
  it('has every reader revalidate it', async () => {
    const backend = testApp();
    await backend.importSnapshot('uk', ukrainianFolder.dir, ukrainianSnapshot());

    const response = await backend.request(SNAPSHOT);

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-cache');
  });

  it('takes 60 reads an hour from one IP address, then answers 429 with Retry-After', async () => {
    const backend = testApp();
    const ip = newIp();
    for (let read = 0; read < 60; read += 1) {
      const response = await backend.request(SNAPSHOT, undefined, ip);
      expect(response.status).not.toBe(429);
    }

    const over = await backend.request(SNAPSHOT, undefined, ip);
    expect(over.status).toBe(429);
    expect(Number(over.headers.get('retry-after'))).toBeGreaterThan(0);

    // Another address has its own limit.
    expect((await backend.request(SNAPSHOT, undefined, newIp())).status).not.toBe(429);
  });

  it('counts a 304 as a read, and has the reader revalidate it', async () => {
    const backend = testApp();
    await backend.importSnapshot('uk', ukrainianFolder.dir, ukrainianSnapshot());
    const ip = newIp();
    const first = await backend.request(SNAPSHOT, undefined, ip);
    const etag = first.headers.get('etag') ?? '';
    const revalidate = { headers: { 'if-none-match': etag } };

    const unchanged = await backend.request(SNAPSHOT, revalidate, ip);
    expect(unchanged.status).toBe(304);
    expect(unchanged.headers.get('cache-control')).toBe('no-cache');
    for (let read = 2; read < 60; read += 1) {
      expect((await backend.request(SNAPSHOT, revalidate, ip)).status).toBe(304);
    }

    expect((await backend.request(SNAPSHOT, revalidate, ip)).status).toBe(429);
  });
});
