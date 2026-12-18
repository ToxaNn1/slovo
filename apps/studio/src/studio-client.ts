import {
  isRefusalStatus,
  type RefusalStatus,
  type ParamsOf,
  STUDIO_WRITE_HEADER,
  StudioRefusalSchema,
  type StudioRoute,
  type StudioUpload,
  studioPath,
} from '@slovo/contracts/studio';

import { parseAnswer } from './answer';

/** What a call of a route sends: its path's params and its body. */
export interface StudioInput<Path extends string, Body> {
  readonly params: ParamsOf<Path>;
  readonly body: Body;
}

/** What an upload sends: its path's params, its query, and the file with its type. */
export interface StudioFile<Path extends string, Query, Mime extends string> {
  readonly params: ParamsOf<Path>;
  readonly query: Query;
  readonly mime: Mime;
  readonly file: Blob;
}

/** What a route the owner reads refusals of gives back. */
export type StudioResult<T> = { kind: 'ok'; value: T } | { kind: 'failed'; message: string };

/** The answer, or a refusal with its status and the server's words for the owner. */
export type StudioAsked<T> =
  | { kind: 'ok'; value: T }
  | { kind: 'refused'; status: RefusalStatus; message: string; body: unknown };

/** A route as its errors name it: `POST /api/posts/:id/group`. */
const whatOf = (route: { readonly method: string; readonly path: string }) =>
  `${route.method} /api${route.path}`;

/** A GET's body as its query string: each field that is set, `?` only when there is one. */
function queryOf(body: unknown): string {
  if (typeof body !== 'object' || body === null) return '';
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(body)) {
    if (typeof value === 'string' || typeof value === 'number') query.set(name, String(value));
  }
  return query.size > 0 ? `?${query.toString()}` : '';
}

/**
 * The studio's one client of its declared routes (ADR 0219): the path, the
 * method, the write header and the body from the declaration, the answer read
 * by its schema where it enters the page.
 */
export function studioClient(fetcher: typeof fetch) {
  function send<Path extends string, Body>(
    route: StudioRoute<Path, Body, unknown, boolean>,
    { params, body }: StudioInput<Path, Body>,
  ): Promise<Response> {
    const path = studioPath(route.path, params);
    if (route.method === 'GET') {
      return fetcher(`${path}${queryOf(body)}`, { method: 'GET', credentials: 'same-origin' });
    }
    const json = body === undefined ? {} : { 'content-type': 'application/json' };
    return fetcher(path, {
      method: route.method,
      credentials: 'same-origin',
      headers: { [STUDIO_WRITE_HEADER]: '1', ...json },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  const client = {
    /** The answer; anything else throws. */
    async call<Path extends string, Body, Answer>(
      route: StudioRoute<Path, Body, Answer, boolean>,
      input: StudioInput<Path, Body>,
    ): Promise<Answer> {
      const response = await send(route, input);
      const what = whatOf(route);
      if (!response.ok) throw new Error(`${what}: ${String(response.status)}`);
      return parseAnswer(route.answer, await response.json(), what);
    },

    /** Sends a file's bytes as the upload declares; the answer, anything else throws. */
    async upload<Path extends string, Query, Mime extends string, Answer>(
      route: StudioUpload<Path, Query, Mime, Answer>,
      { params, query, mime, file }: StudioFile<Path, Query, Mime>,
    ): Promise<Answer> {
      const response = await fetcher(`${studioPath(route.path, params)}${queryOf(query)}`, {
        method: route.method,
        credentials: 'same-origin',
        headers: { [STUDIO_WRITE_HEADER]: '1', 'content-type': mime },
        body: file,
      });
      const what = whatOf(route);
      if (!response.ok) throw new Error(`${what}: ${String(response.status)}`);
      return parseAnswer(route.answer, await response.json(), what);
    },

    /** The answer, or `unauthorized` on a 401 (no session, a wrong password); anything else throws. */
    async authorized<Path extends string, Body, Answer>(
      route: StudioRoute<Path, Body, Answer, boolean>,
      input: StudioInput<Path, Body>,
    ): Promise<Answer | 'unauthorized'> {
      const response = await send(route, input);
      const what = whatOf(route);
      if (response.status === 401) return 'unauthorized';
      if (!response.ok) throw new Error(`${what}: ${String(response.status)}`);
      return parseAnswer(route.answer, await response.json(), what);
    },

    /** The answer, or a refusal with its status and the server's words; anything else throws. */
    async ask<Path extends string, Body, Answer>(
      route: StudioRoute<Path, Body, Answer, true>,
      input: StudioInput<Path, Body>,
    ): Promise<StudioAsked<Answer>> {
      const response = await send(route, input);
      const what = whatOf(route);
      if (response.ok) {
        return { kind: 'ok', value: parseAnswer(route.answer, await response.json(), what) };
      }
      const { status } = response;
      if (!isRefusalStatus(status)) throw new Error(`${what}: ${String(status)}`);
      const body: unknown = await response.json().catch(() => undefined);
      const refusal = StudioRefusalSchema.safeParse(body);
      return {
        kind: 'refused',
        status,
        message: refusal.success ? refusal.data.message : `${what}: ${String(status)}`,
        body,
      };
    },

    /** The answer, or a refusal with the server's words for the owner; anything else throws. */
    async attempt<Path extends string, Body, Answer>(
      route: StudioRoute<Path, Body, Answer, true>,
      input: StudioInput<Path, Body>,
    ): Promise<StudioResult<Answer>> {
      const asked = await client.ask(route, input);
      return asked.kind === 'ok' ? asked : { kind: 'failed', message: asked.message };
    },
  };
  return client;
}
