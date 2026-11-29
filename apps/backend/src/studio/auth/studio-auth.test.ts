import { STUDIO_SESSION_DAYS } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { newIp, passTime, TEST_STUDIO_PASSWORD } from '../../test-support';
import { cookieOf, studio } from './studio-test-support';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

describe('studio sign-in with the one shared password', () => {
  it('signs a device in for 90 days with an httpOnly, secure cookie', async () => {
    const { signIn, call } = studio();
    const response = await signIn(TEST_STUDIO_PASSWORD);
    expect(response.status).toBe(200);
    const { expiresAt } = (await response.json()) as { expiresAt: string };
    expect(new Date(expiresAt).getTime() - Date.now()).toBeGreaterThan(
      STUDIO_SESSION_DAYS * DAY_MS - 60_000,
    );
    const set = response.headers.get('set-cookie') ?? '';
    expect(set).toMatch(/^studio_session=[\w-]{40,};/);
    expect(set).toContain('HttpOnly');
    expect(set).toContain('Secure');
    expect(set).toContain('SameSite=Strict');
    expect(set).toContain('Path=/');

    const session = await call('/api/session', { cookie: cookieOf(response) });
    expect(session.status).toBe(200);
    expect(await session.json()).toEqual({ expiresAt });
  });

  it('keeps the device signed in until the 90 days are over', async () => {
    const { device, signedIn } = studio();
    const cookie = await device();
    passTime((STUDIO_SESSION_DAYS - 1) * DAY_MS);
    expect(await signedIn(cookie)).toBe(true);
    passTime(DAY_MS + 60_000);
    expect(await signedIn(cookie)).toBe(false);
  });

  it('refuses a wrong password and sets no cookie', async () => {
    const { signIn } = studio();
    const response = await signIn('not the password');
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'WRONG_PASSWORD' });
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('locks an IP address out for an hour after 5 wrong passwords, and no other', async () => {
    const { signIn, device } = studio();
    for (let tries = 1; tries <= 4; tries++) {
      expect((await signIn('wrong')).status, `try ${String(tries)}`).toBe(401);
    }
    const fifth = await signIn('wrong');
    expect(fifth.status).toBe(429);
    expect(await fifth.json()).toEqual({ code: 'LOCKED' });
    expect(Number(fifth.headers.get('retry-after'))).toBe(3600);

    // Locked: the right password too, until the hour is over.
    expect((await signIn(TEST_STUDIO_PASSWORD)).status).toBe(429);
    await device(TEST_STUDIO_PASSWORD, newIp());
    passTime(HOUR_MS - 60_000);
    expect((await signIn(TEST_STUDIO_PASSWORD)).status).toBe(429);
    passTime(2 * 60_000);
    await device();
  });

  it('counts wrong passwords afresh after a sign-in', async () => {
    const { signIn, device } = studio();
    for (let tries = 1; tries <= 4; tries++) await signIn('wrong');
    await device();
    for (let tries = 1; tries <= 4; tries++) {
      expect((await signIn('wrong')).status).toBe(401);
    }
  });

  it('does not lock for 5 wrong passwords spread over more than an hour', async () => {
    const { signIn, device } = studio();
    for (let tries = 1; tries <= 4; tries++) {
      await signIn('wrong');
      passTime(20 * 60_000);
    }
    expect((await signIn('wrong')).status).toBe(401);
    await device();
  });

  it('signs this device out, and only this one', async () => {
    const { call, device, signedIn } = studio();
    const phone = await device();
    const laptop = await device();
    const out = await call('/api/session', { method: 'DELETE', cookie: phone });
    expect(out.status).toBe(204);
    expect(out.headers.get('set-cookie')).toMatch(/^studio_session=;/);
    expect(await signedIn(phone)).toBe(false);
    expect(await signedIn(laptop)).toBe(true);
  });
});

describe('the studio API door', () => {
  it('rejects every studio route without a session', async () => {
    const { call } = studio();
    const routes = [
      ['GET', '/api/session'],
      ['DELETE', '/api/session'],
      ['GET', '/api/words?q=слово'],
      ['POST', '/api/generations'],
      ['GET', '/api/history'],
      ['GET', '/api/spend'],
      ['GET', '/api/nothing'],
    ] as const;
    for (const [method, path] of routes) {
      const response = await call(path, { method });
      expect(response.status, `${method} ${path}`).toBe(401);
      expect(await response.json()).toEqual({ code: 'UNAUTHORIZED' });
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    const forged = await call('/api/session', { cookie: 'studio_session=forged' });
    expect(forged.status).toBe(401);
  });

  it('refuses a write without the x-studio header, sign-in too', async () => {
    const { call, device } = studio();
    const cookie = await device();
    const signIn = await call('/api/session', {
      method: 'POST',
      body: { password: TEST_STUDIO_PASSWORD },
      write: false,
    });
    expect(signIn.status).toBe(403);
    const out = await call('/api/session', { method: 'DELETE', cookie, write: false });
    expect(out.status).toBe(403);
  });

  it('refuses a sign-in body past a few kilobytes before it reads it', async () => {
    const { call } = studio();
    const response = await call('/api/session', {
      method: 'POST',
      body: { password: 'x'.repeat(64 * 1024) },
    });
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ code: 'TOO_LARGE' });
  });

  it('refuses a malformed sign-in', async () => {
    const { call } = studio();
    const response = await call('/api/session', { method: 'POST', body: { password: '' } });
    expect(response.status).toBe(400);
  });

  it('limits sign-ins per IP address, locked ones too', async () => {
    const { signIn } = studio();
    const codes: string[] = [];
    for (let tries = 1; tries <= 11; tries++) {
      codes.push(((await (await signIn('wrong')).json()) as { code: string }).code);
    }
    expect(codes).toEqual([
      ...Array<string>(4).fill('WRONG_PASSWORD'),
      ...Array<string>(6).fill('LOCKED'),
      'TOO_MANY_REQUESTS',
    ]);
  });

  it('limits every studio API request per IP address', async () => {
    const { call } = studio();
    let last: Response | undefined;
    for (let request = 1; request <= 301; request++) last = await call('/api/session');
    expect(last?.status).toBe(429);
    expect(await last?.json()).toEqual({ code: 'TOO_MANY_REQUESTS' });
    expect(Number(last?.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});
