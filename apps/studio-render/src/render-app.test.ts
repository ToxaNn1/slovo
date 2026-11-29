import { describe, expect, it } from 'vitest';

import { createRenderApp, HEALTH_PATH } from './render-app';

describe('studio-render over HTTP', () => {
  it('answers its health check', async () => {
    const response = await createRenderApp().request(HEALTH_PATH);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('answers an unknown path as JSON', async () => {
    const response = await createRenderApp().request('/nothing');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ code: 'NOT_FOUND' });
  });
});
