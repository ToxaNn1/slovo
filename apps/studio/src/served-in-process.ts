import {
  hasParams,
  matchStudioPath,
  STUDIO_WRITE_HEADER,
  type StudioReply,
  type StudioRoute,
} from '@slovo/contracts/studio';

import type { StudioInput } from './studio-client';

/** A declared route with what it answers, served in process. */
export interface Served {
  readonly method: string;
  readonly path: string;
  /** The response to a request of the route, by its params and its JSON body. */
  respond(params: Readonly<Record<string, string>>, json: unknown): Promise<Response>;
}

const notFound = () => Response.json({ code: 'NOT_FOUND' }, { status: 404 });

/**
 * A route served by `handle`, as the backend serves it: a body that is not
 * the route's is refused, an answer is checked by the route's schema, so a
 * fake that drifts from the declaration fails its test.
 */
export function serve<Path extends string, Body, Answer>(
  route: StudioRoute<Path, Body, Answer, boolean>,
  handle: (
    input: StudioInput<Path, Body>,
  ) => StudioReply<NoInfer<Answer>> | Promise<StudioReply<NoInfer<Answer>>>,
): Served {
  return {
    method: route.method,
    path: route.path,
    async respond(params, json) {
      const body = route.body.safeParse(json);
      if (!body.success || !hasParams(route.path, params)) {
        return Response.json({ code: 'INVALID_REQUEST' }, { status: 400 });
      }
      const reply = await handle({ params, body: body.data });
      if (reply.kind === 'not-found') return notFound();
      if (reply.kind === 'refused') return Response.json(reply.refusal, { status: reply.status });
      return Response.json(route.answer.parse(reply.answer), { status: route.status });
    },
  };
}

/** The served routes as a `fetch` the studio's client takes: the studio API in process. */
export function servedInProcess(served: readonly Served[]): typeof fetch {
  return async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      'https://studio.test',
    );
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    if (method !== 'GET' && !headers.has(STUDIO_WRITE_HEADER)) {
      return Response.json({ code: 'FORBIDDEN' }, { status: 403 });
    }
    const text = typeof init?.body === 'string' ? init.body : undefined;
    for (const route of served) {
      const params =
        route.method === method ? matchStudioPath(route.path, url.pathname) : undefined;
      if (params !== undefined) {
        const json: unknown =
          method === 'GET'
            ? Object.fromEntries(url.searchParams)
            : text === undefined
              ? undefined
              : JSON.parse(text);
        return route.respond(params, json);
      }
    }
    return notFound();
  };
}
