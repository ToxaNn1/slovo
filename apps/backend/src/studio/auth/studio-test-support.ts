import { expect } from 'vitest';

import { newIp, TEST_STUDIO_PASSWORD, testApp } from '../../test-support';

const HOST = 'https://studio.slovoapp.org';

/** A studio backend and the ways a test talks to its API, from an IP address of its own. */
export function studio(backend = testApp({ studio: {} })) {
  const ip = newIp();
  const call = (
    path: string,
    { method = 'GET', body, cookie, write = method !== 'GET', from = ip }: CallOptions = {},
  ) => {
    const headers = new Headers();
    if (body !== undefined) headers.set('content-type', 'application/json');
    if (cookie !== undefined) headers.set('cookie', cookie);
    if (write) headers.set('x-studio', '1');
    return backend.send(
      new Request(new URL(path, HOST), {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      from,
    );
  };
  const signIn = (password: string, from = ip) =>
    call('/api/session', { method: 'POST', body: { password }, from });
  /** Signs a device in and answers its cookie. */
  const device = async (password = TEST_STUDIO_PASSWORD, from = ip) => {
    const response = await signIn(password, from);
    expect(response.status).toBe(200);
    return cookieOf(response);
  };
  const signedIn = async (cookie: string) =>
    (await call('/api/session', { cookie })).status === 200;
  return { backend, call, signIn, device, signedIn };
}

interface CallOptions {
  readonly method?: string;
  readonly body?: unknown;
  readonly cookie?: string | undefined;
  readonly write?: boolean;
  readonly from?: string;
}

/** The `name=value` of the session cookie an answer sets. */
export function cookieOf(response: Response): string {
  const set = response.headers.get('set-cookie');
  expect(set).not.toBeNull();
  return (set ?? '').split(';')[0] ?? '';
}

