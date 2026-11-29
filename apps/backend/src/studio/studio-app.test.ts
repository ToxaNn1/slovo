import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { testApp } from '../test-support';
import { studio } from './auth/studio-test-support';

/** A built apps/studio of the test's own: an index page and one asset. */
function studioDist(): string {
  const dist = mkdtempSync(join(tmpdir(), 'slovo-studio-dist-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Студія Рупора</title>');
  writeFileSync(join(dist, 'assets', 'main.js'), 'console.log("studio");');
  return dist;
}

const STUDIO_HOST = 'studio.slovoapp.org';
const onStudio = (backend: ReturnType<typeof testApp>, path: string) =>
  backend.send(new Request(new URL(path, `https://${STUDIO_HOST}`)));

describe('the studio on its own host', () => {
  it('answers the shell at / and on every route, never indexed', async () => {
    const backend = testApp({ studio: { dist: studioDist() } });
    for (const path of ['/', '/history', '/generations/abc']) {
      const response = await onStudio(backend, path);
      expect(response.status, path).toBe(200);
      expect(await response.text(), path).toContain('<title>Студія Рупора</title>');
      expect(response.headers.get('x-robots-tag'), path).toBe('noindex, nofollow');
      expect(response.headers.get('cache-control'), path).toBe('no-cache');
    }
  });

  it('serves its built assets', async () => {
    const backend = testApp({ studio: { dist: studioDist() } });
    const response = await onStudio(backend, '/assets/main.js');
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('studio');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  it('tells every crawler to keep out', async () => {
    const backend = testApp({ studio: { dist: studioDist() } });
    const response = await onStudio(backend, '/robots.txt');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('User-agent: *\nDisallow: /\n');
  });

  it('answers an unknown studio API path as JSON, not the shell, and not the backend API', async () => {
    const { backend, call, device } = studio(testApp({ studio: { dist: studioDist() } }));
    const api = await call('/api/nothing', { cookie: await device() });
    expect(api.status).toBe(404);
    expect(await api.json()).toEqual({ code: 'NOT_FOUND' });
    expect(api.headers.get('cache-control')).toBe('no-store');
    const v1 = await onStudio(backend, '/v1/editions');
    expect(await v1.text()).toContain('<title>Студія Рупора</title>');
  });

  it('leaves the backend host as it was', async () => {
    const backend = testApp({ studio: { dist: studioDist() } });
    const response = await backend.request('/robots.txt');
    expect(response.status).toBe(404);
    expect(response.headers.get('x-robots-tag')).toBeNull();
  });

  it('is not there while its variables are unset', async () => {
    const backend = testApp();
    const response = await onStudio(backend, '/');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ code: 'NOT_FOUND' });
  });
});
