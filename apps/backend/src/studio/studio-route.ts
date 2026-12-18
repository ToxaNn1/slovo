import {
  hasParams,
  type ParamsOf,
  type StudioReply,
  type StudioRoute,
} from '@slovo/contracts/studio';
import type { Context } from 'hono';

import { bodyOf } from './request-body';

/**
 * The handler of a declared Studio route (`@slovo/contracts/studio`): its
 * params and body read by the declaration, its reply sent with the route's
 * status, a refusal with its own, so the client the declaration gives reads
 * it as sent.
 */
export function studioRoute<Path extends string, Body, Answer>(
  route: StudioRoute<Path, Body, Answer, boolean>,
  handle: (input: {
    readonly params: ParamsOf<Path>;
    readonly body: Body;
  }) => Promise<StudioReply<NoInfer<Answer>>>,
) {
  return async (c: Context) => {
    const body =
      route.method === 'GET'
        ? route.body.safeParse(c.req.query())
        : await bodyOf(c.req.raw, route.body);
    const params = c.req.param();
    if (!body.success || !hasParams(route.path, params)) {
      return c.json({ code: 'INVALID_REQUEST' }, 400);
    }
    const reply = await handle({ params, body: body.data });
    if (reply.kind === 'not-found') return c.json({ code: 'NOT_FOUND' }, 404);
    if (reply.kind === 'refused') return c.json(reply.refusal, reply.status);
    return c.json(reply.answer, route.status);
  };
}
