/**
 * The rules of a free-style video that need no database: which Generation a
 * Scenario's video is made from, and which video a rewrite or a repair takes.
 */
import type { GenerationRequest, Scenario } from '@slovo/contracts/studio';

/** What a Scenario's video is made from: a ready word Generation's Scenario. */
export interface ScenarioSource {
  readonly request: GenerationRequest;
  readonly lemma: string;
  readonly wordId: string;
  readonly scenario: Scenario;
}

/**
 * The Scenario at `index` of a ready Generation about a Word (ADR 0221);
 * undefined for a Generation that is missing, not ready or about an idea,
 * and for an index with no Scenario.
 */
export function scenarioOf(
  generation:
    | {
        readonly status: string;
        readonly request: GenerationRequest;
        readonly scenarios: readonly Scenario[];
      }
    | undefined,
  index: number,
): ScenarioSource | undefined {
  if (generation?.status !== 'ready' || !Number.isInteger(index)) return undefined;
  const { request } = generation;
  const scenario = generation.scenarios[index];
  if (request.subject.kind !== 'word' || scenario === undefined) return undefined;
  return { request, lemma: request.subject.lemma, wordId: request.subject.wordId, scenario };
}

/** Only a ready video is rewritten or repaired. */
export function reworkable<Row extends { readonly status: string }>(
  found: Row | undefined,
): found is Row {
  return found?.status === 'ready';
}

/**
 * What a runtime error the Player met comes to: a ready video is repaired
 * once, for the version the Player ran; a second error, or one of an older
 * version, finds the repair spent.
 */
export function repairOf<
  Row extends { readonly status: string; readonly version: number; readonly repaired: boolean },
>(
  found: Row | undefined,
  version: number,
):
  | { readonly kind: 'repair'; readonly found: Row }
  | { readonly kind: 'spent' }
  | { readonly kind: 'missing' } {
  if (!reworkable(found)) return { kind: 'missing' };
  return found.repaired || found.version !== version
    ? { kind: 'spent' }
    : { kind: 'repair', found };
}
