import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  FREESTYLE_FRAME_CSP,
  FREESTYLE_FRAME_PATH,
  STUDIO_RENDER_SECRET_HEADER,
} from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { TEST_STUDIO_RENDER_SECRET, testApp } from '../test-support';
import { studio } from './auth/studio-test-support';

/** A built apps/studio of the test's own: an index page and one asset. */
function studioDist(): string {
  const dist = mkdtempSync(join(tmpdir(), 'slovo-studio-dist-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Студія Рупора</title>');
  writeFileSync(join(dist, 'assets', 'main.js'), 'console.log("studio");');
  writeFileSync(join(dist, 'freestyle-frame.html'), '<!doctype html><title>Кадр</title>');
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

  it('lets nothing frame the page', async () => {
    const backend = testApp({ studio: { dist: studioDist() } });
    const response = await onStudio(backend, '/');
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(response.headers.get('x-frame-options')).toBe('DENY');
  });

  it("serves the free-style Player's frame under its own policy: no network, framed by the studio alone", async () => {
    const backend = testApp({ studio: { dist: studioDist() } });
    const response = await onStudio(backend, FREESTYLE_FRAME_PATH);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<title>Кадр</title>');
    expect(response.headers.get('content-security-policy')).toBe(FREESTYLE_FRAME_CSP);
    expect(response.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  it('lets the opaque-origin frame load the built scripts and fonts', async () => {
    const backend = testApp({ studio: { dist: studioDist() } });
    const response = await onStudio(backend, '/assets/main.js');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    const page = await onStudio(backend, '/');
    expect(page.headers.get('access-control-allow-origin')).toBeNull();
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

describe("the studio's API behind its door", () => {
  it('serves the library, the Generations and the Renders to a signed-in device only', async () => {
    const s = studio();
    const cookie = await s.device();
    const unknown = '00000000-0000-4000-8000-000000000000';
    const answers: [string, number][] = [
      ['/api/words?q=сло', 200],
      ['/api/history', 200],
      ['/api/music', 200],
      ['/api/spend', 200],
      [`/api/renders/${unknown}`, 404],
    ];
    for (const [path, status] of answers) {
      expect((await s.call(path)).status, path).toBe(401);
      expect((await s.call(path, { cookie })).status, path).toBe(status);
    }
  });

  it("takes studio-render's report with the shared secret, without a session", async () => {
    const s = studio();
    const report = (secret?: string) =>
      s.backend.send(
        new Request(`https://${STUDIO_HOST}/api/render-callback`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(secret === undefined ? {} : { [STUDIO_RENDER_SECRET_HEADER]: secret }),
          },
          body: JSON.stringify({
            renderId: '00000000-0000-4000-8000-000000000000',
            outcome: { status: 'progress', progress: 0.5 },
          }),
        }),
      );
    expect((await report(TEST_STUDIO_RENDER_SECRET)).status).toBe(204);
    expect((await report('a wrong secret of the same kind')).status).toBe(401);
    expect((await report()).status).toBe(401);
  });
});
