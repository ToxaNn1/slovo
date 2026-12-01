/**
 * A server answer this page's schemas do not accept. After a deploy a tab
 * still runs the previous studio bundle, whose strict schemas refuse a field
 * the new server sends; the call itself went through (and may have been
 * paid), so the page asks for a reload instead of «Сервер не відповів».
 */
export class StudioUpdatedError extends Error {
  constructor(what: string, cause: unknown) {
    super(`${what}: the answer does not match this page's schema`, { cause });
    this.name = 'StudioUpdatedError';
  }
}

/** A schema of a server answer: any zod schema of `T`. */
export interface AnswerSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: unknown };
}

/** Parses a server answer once, where it enters the page. */
export function parseAnswer<T>(schema: AnswerSchema<T>, value: unknown, what: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new StudioUpdatedError(what, parsed.error);
  return parsed.data;
}
