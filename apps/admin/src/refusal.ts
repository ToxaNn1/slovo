import type { z } from 'zod';

/** A procedure of the admin API contract, as far as its declared errors go. */
interface DeclaresErrors {
  readonly '~orpc': {
    readonly errorMap: Readonly<
      Record<
        string,
        | { readonly status?: number; readonly message?: string; readonly data?: z.ZodType }
        | undefined
      >
    >;
  };
}

type ErrorMapOf<P extends DeclaresErrors> = P['~orpc']['errorMap'];
type CodeOf<P extends DeclaresErrors> = keyof ErrorMapOf<P> & string;
type DataOf<Item> = Item extends { readonly data: infer S extends z.ZodType }
  ? z.output<S>
  : undefined;

/**
 * A refusal a procedure declares in the contract: one of its error codes and
 * the data that code carries, typed by the contract's schema (ADR 0088).
 */
export type Refusal<P extends DeclaresErrors> = {
  readonly [K in CodeOf<P>]: { readonly code: K; readonly data: DataOf<ErrorMapOf<P>[K]> };
}[CodeOf<P>];

/** The owner's text of each refusal a procedure declares, by code; a code left out reads as the fallback. */
export type RefusalTexts<P extends DeclaresErrors> = {
  readonly [K in CodeOf<P>]?: string | ((data: DataOf<ErrorMapOf<P>[K]>) => string);
};

/** What the owner reads of a refusal that has no text of its own. */
export const FAILED_TEXT = 'Не вдалося. Спробуйте ще раз.';

/** The error code of an admin API refusal, such as `UNAUTHORIZED`. */
export function codeOf(error: unknown): string | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
    ? error.code
    : undefined;
}

/** The data of a refusal, or undefined when the error carries none. */
export function refusalData(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'data' in error ? error.data : undefined;
}

/**
 * A refused call read against the errors its procedure declares: the code and
 * its data, parsed by the contract's schema. Undefined for any other error: a
 * code the procedure does not declare, data off its schema, or no answer.
 */
export function refusalOf<P extends DeclaresErrors>(
  procedure: P,
  error: unknown,
): Refusal<P> | undefined;
export function refusalOf(
  procedure: DeclaresErrors,
  error: unknown,
): { readonly code: string; readonly data: unknown } | undefined {
  const code = codeOf(error);
  const { errorMap } = procedure['~orpc'];
  if (code === undefined || !Object.hasOwn(errorMap, code)) return undefined;
  const schema = errorMap[code]?.data;
  if (schema === undefined) return { code, data: undefined };
  const data = schema.safeParse(refusalData(error));
  return data.success ? { code, data: data.data } : undefined;
}

/**
 * What the owner reads of a refused call: the text of its declared code, given
 * the code's data, or `fallback` for a code without a text and any other error.
 */
export function refusalText<P extends DeclaresErrors>(
  procedure: P,
  error: unknown,
  texts: RefusalTexts<P>,
  fallback?: string,
): string;
export function refusalText(
  procedure: DeclaresErrors,
  error: unknown,
  texts: Readonly<Record<string, string | ((data: unknown) => string) | undefined>>,
  fallback: string = FAILED_TEXT,
): string {
  const refusal = refusalOf(procedure, error);
  const text = refusal === undefined ? undefined : texts[refusal.code];
  if (text === undefined || refusal === undefined) return fallback;
  return typeof text === 'string' ? text : text(refusal.data);
}
