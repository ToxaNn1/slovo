import {
  hasParams,
  type ParamsOf,
  type StudioReply,
  type StudioRoute,
  type StudioUpload,
} from '@slovo/contracts/studio';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';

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

const TOO_LARGE = { code: 'TOO_LARGE' } as const;
const BAD_REQUEST = { code: 'BAD_REQUEST' } as const;

/**
 * The handlers of a declared upload: a body past its size answers 413, of a
 * type it does not take 415, an empty one or a query not its own 400; the
 * reply is sent as `studioRoute` sends it. Mount them with
 * `.on(route.method, route.path, ...studioUploadRoute(route, handle))`.
 */
export function studioUploadRoute<Path extends string, Query, Mime extends string, Answer>(
  route: StudioUpload<Path, Query, Mime, Answer>,
  handle: (input: {
    readonly params: ParamsOf<Path>;
    readonly query: Query;
    readonly mime: Mime;
    readonly bytes: Uint8Array;
  }) => Promise<StudioReply<NoInfer<Answer>>>,
) {
  const limit = bodyLimit({
    maxSize: route.maxBytes,
    onError: (c) => c.json(TOO_LARGE, 413),
  });
  const upload = async (c: Context) => {
    const type = c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase();
    const mime = route.mimes.find((taken) => taken === type);
    if (mime === undefined) return c.json({ code: 'UNSUPPORTED_MEDIA_TYPE' }, 415);
    const params = c.req.param();
    const query = route.query.safeParse(c.req.query());
    if (!query.success || !hasParams(route.path, params)) return c.json(BAD_REQUEST, 400);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.byteLength === 0) return c.json(BAD_REQUEST, 400);
    if (bytes.byteLength > route.maxBytes) return c.json(TOO_LARGE, 413);
    const reply = await handle({ params, query: query.data, mime, bytes });
    if (reply.kind === 'not-found') return c.json({ code: 'NOT_FOUND' }, 404);
    if (reply.kind === 'refused') return c.json(reply.refusal, reply.status);
    return c.json(reply.answer, route.status);
  };
  return [limit, upload] as const;
}
