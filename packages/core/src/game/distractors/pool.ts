import type { Random } from '../../ports';
import { shuffled } from '../../shuffled';

/** An Entry that may carry a Distractor pool (ADR 0232). */
interface Pooled {
  readonly distractorIds?: readonly string[] | undefined;
  /** A Word's: its pool's Words must share it. */
  readonly partOfSpeech?: string;
}

/** An Entry a pool may name. */
interface Candidate {
  readonly id: string;
  readonly retired: boolean;
  readonly partOfSpeech?: string;
}

/**
 * The place of each Entry of a list by its id, indexed once per list, as
 * every Round of a plan reads the same one.
 */
const places = new WeakMap<readonly Candidate[], ReadonlyMap<string, number>>();

function placesOf(among: readonly Candidate[]): ReadonlyMap<string, number> {
  const kept = places.get(among);
  if (kept !== undefined) return kept;
  const index = new Map(among.map((entry, place) => [entry.id, place] as const));
  places.set(among, index);
  return index;
}

/**
 * The candidates of a pick with the asked Entry's Distractor pool first, in
 * an order drawn from the random source, then the `order` the mode gives
 * (ADR 0232). A pool id is dropped when `among` has no live Entry of it that
 * the mode `admits`: one Retired, missing, of another part of speech than
 * the asked Word (its form would give it away, as `distractorOrder` never
 * offers one) or ruled out by the mode's own rules. The pick's other rules (shunned, taken) still apply to each, and
 * takes from the order when fewer than it needs are left. Without a pool,
 * the order itself, drawing nothing from the random source.
 */
export function poolFirst<E extends Candidate, T extends E>(
  asked: Pooled,
  among: readonly E[],
  admits: (candidate: E) => candidate is T,
  order: Iterable<T>,
  random: Random,
): Iterable<T> {
  const pool = asked.distractorIds;
  if (pool === undefined || pool.length === 0) return order;
  const index = placesOf(among);
  const members: T[] = [];
  for (const id of pool) {
    const place = index.get(id);
    const candidate = place === undefined ? undefined : among[place];
    if (
      candidate !== undefined &&
      !candidate.retired &&
      candidate.partOfSpeech === asked.partOfSpeech &&
      admits(candidate)
    )
      members.push(candidate);
  }
  if (members.length === 0) return order;
  const drawn = shuffled(members, random);
  return (function* () {
    yield* drawn;
    yield* order;
  })();
}
