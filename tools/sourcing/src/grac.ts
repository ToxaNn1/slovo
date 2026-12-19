/**
 * ГРАК, the General Regionally Annotated Corpus of Ukrainian (uacorpus.org,
 * a volunteer project of Jena University), as a Word source (ADR 0196): how
 * often a Lemma is used and a few concordance lines as the writer's basis.
 * The texts are under copyright: a line is read, never quoted.
 */
import { z } from 'zod';

import { HostUnreachableError, type PoliteClient } from './polite-client';

/** Its NoSketch Engine, which answers JSON without a login. */
const CONCORDANCE = 'https://sketch.uacorpus.org/bonito/run.cgi/concordance';
const CORPUS = 'grac19a';
/** The concordance lines asked per Lemma: enough to see the senses in use. */
export const GRAC_LINES = 5;
/** The words of context on each side of a hit. */
const CONTEXT_WORDS = 8;

/** How the corpus asks to be named wherever its numbers are used. */
export const GRAC_CITATION =
  'ГРАК: Генеральний регіонально анотований корпус української мови (uacorpus.org)';

export interface GracUsage {
  /** Every hit of the Lemma in the corpus. */
  readonly hits: number;
  /** Hits per million words. */
  readonly perMillion: number;
  /** A few lines of context, the Lemma's form in `[…]`; a basis, never quoted. */
  readonly lines: readonly string[];
}

/** The concordance of one Lemma, as JSON. */
export function gracUrl(lemma: string): string {
  const query = new URLSearchParams({
    corpname: CORPUS,
    q: `q[lemma="${lemma}"]`,
    pagesize: String(GRAC_LINES),
    format: 'json',
    kwicleftctx: `-${String(CONTEXT_WORDS)}`,
    kwicrightctx: String(CONTEXT_WORDS),
  });
  return `${CONCORDANCE}?${query.toString()}`;
}

const Tokens = z.array(z.object({ str: z.string() })).default([]);

const Concordance = z.object({
  concsize: z.number().int().nonnegative(),
  relsize: z.number().nonnegative().optional(),
  Lines: z.array(z.object({ Left: Tokens, Kwic: Tokens, Right: Tokens })),
});

/** The usage a concordance answer gives; `undefined` when the body is no concordance. */
export function parseGrac(body: string): GracUsage | undefined {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return undefined;
  }
  const parsed = Concordance.safeParse(json);
  if (!parsed.success) return undefined;
  const { concsize, relsize, Lines } = parsed.data;
  return {
    hits: concsize,
    perMillion: relsize ?? 0,
    lines: Lines.map(({ Left, Kwic, Right }) =>
      joinTokens([
        ...Left.map(({ str }) => str),
        `[${Kwic.map(({ str }) => str).join(' ')}]`,
        ...Right.map(({ str }) => str),
      ]),
    ),
  };
}

/** Tokens as text: no space before a closing mark or after an opening one. */
function joinTokens(tokens: readonly string[]): string {
  return tokens
    .join(' ')
    .replace(/\s+([,.;:!?…»)])/gu, '$1')
    .replace(/([«(])\s+/gu, '$1')
    .trim();
}

/**
 * The Lemma's usage in ГРАК: one request per Lemma, kept in the cache, under
 * the client's per-host interval. `undefined` when the corpus is out of reach
 * or answers no concordance, so a draft goes on without it.
 */
export async function fetchGrac(
  client: PoliteClient,
  lemma: string,
): Promise<GracUsage | undefined> {
  try {
    const response = await client.get(gracUrl(lemma), {
      accept: (body) => parseGrac(body) !== undefined,
    });
    return response.status === 200 ? parseGrac(response.body) : undefined;
  } catch (error) {
    if (error instanceof HostUnreachableError) return undefined;
    throw error;
  }
}
