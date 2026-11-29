import { Hono } from 'hono';

/** The health path Railway checks; it wakes the sleeping service too. */
export const HEALTH_PATH = '/health';

/**
 * The HTTP API of `studio-render`. It keeps no state: the backend owns the
 * queue and every guard. The ticket «studio-render» of spec #2242 adds the
 * job route, behind the shared secret, with the renderer as a port.
 */
export function createRenderApp() {
  return new Hono()
    .get(HEALTH_PATH, (c) => c.json({ status: 'ok' }))
    .notFound((c) => c.json({ code: 'NOT_FOUND' }, 404));
}
