import type { z } from 'zod';

/** A request's JSON body read by `schema`; a body that is no JSON fails it like a wrong one. */
export async function bodyOf<T extends z.ZodType>(request: Request, schema: T) {
  const json: unknown = await request.json().catch(() => undefined);
  return schema.safeParse(json);
}
