import { ukrainianFolder, ukrainianSnapshot } from '@slovo/language-pack/test-support';
import { describe, expect, it } from 'vitest';

import { newIp, testApp } from '../test-support';

const SNAPSHOT = '/v1/editions/uk/content/snapshot';

describe('the content snapshot', () => {
  it('lets the CDN keep it for a minute, as a Patch', async () => {
    const backend = testApp();
    await backend.importSnapshot('uk', ukrainianFolder.dir, ukrainianSnapshot());

    const response = await backend.request(SNAPSHOT);

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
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
});
