import { describe, expect, it } from 'vitest';

import { testApp } from './test-support';

describe('request timings', () => {
  it("time a request by its route's pattern and status, never its path, query or client", async () => {
    const { request, served } = testApp();

    const response = await request('/uk/c/acc_7f3c9a1e2b4d4c0f?email=anna%40mail.com');

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(served).toHaveLength(1);
    expect(served[0]).toEqual({
      route: 'GET /:edition/c/:id',
      status: response.status,
      startedAt: expect.any(Number) as unknown,
      ms: expect.any(Number) as unknown,
    });
    const text = JSON.stringify(served);
    expect(text).not.toContain('acc_7f3c9a1e2b4d4c0f');
    expect(text).not.toContain('anna');
  });

  it('time the API by its own pattern, a 5xx with its status', async () => {
    const { client, served } = testApp({
      google: { verify: () => Promise.reject(new Error('Google did not answer')) },
    });

    await expect(
      client.account.signInWithGoogle({ idToken: 'a-token', editionId: 'uk' }),
    ).rejects.toMatchObject({ status: 500 });

    expect(served).toEqual([expect.objectContaining({ route: 'POST /v1/*', status: 500 })]);
  });

  it("leave out Railway's health check, which is no reader's request", async () => {
    const { request, served } = testApp();

    await request('/health');

    expect(served).toEqual([]);
  });
});
