import type { Random } from '../../ports';
import { shuffled } from '../../shuffled';
import { nearlyAlike } from './letters';

/** How many options a Round offers, exactly one of them correct. */
export const ROUND_OPTIONS = 4;

/**
 * The key Analytics name the asked Entry's own Distractor at `index` of its
 * list by, from 0: `own-1` to `own-3` (ticket #2617).
 */
export const ownDistractorKey = (index: number): string => `own-${String(index + 1)}`;

/**
 * The most groups a pick reads looking for offers it doesn't shun or keep
 * apart, before it falls back to the best of those it has read: a pool full
 * of look-alikes or shared roots then costs a Round no more than this, and a
 * lazy order is never ranked whole for it.
 */
export const PICKY_READS = 256;

/**
 * A Distractor a pick may offer: its Comparison Key, which no two options
 * share, and the key of a text that rules it out when an option has it.
 */
export interface Offer {
  readonly key: string;
  readonly ruledOutBy?: string;
}

/** The options of a pick, in the order it shows them, and the place of the right one. */
export interface PickedOptions<T> {
  readonly options: readonly T[];
  readonly correct: number;
}

/** The options of a pick and the key of each, in the same order (see `PickContent.keys`). */
export interface KeyedOptions<T> extends PickedOptions<T> {
  readonly keys: readonly string[];
}

/**
 * Up to `count` Distractors for the right option, each the first offer of a
 * group (one Entry's offers, best first), taken in the groups' order, whose
 * key is no option's nor one of `taken`, and that no such key rules out.
 * Only when no other group is left among the first `PICKY_READS`, one a
 * few letters apart from an option with `apart` (see `nearlyAlike`), or one
 * `shunned` beside the Distractors picked before it, such as one that shares
 * a root with an option. Fewer when the groups run out. Each group is read
 * once, as far as the pick needs, though a second pass goes over them again.
 */
export function pickDistractors<T extends Offer>(
  rightKey: string,
  groups: Iterable<readonly T[]>,
  {
    taken = [],
    count = ROUND_OPTIONS - 1,
    apart = false,
    shunned,
  }: {
    readonly taken?: Iterable<string>;
    readonly count?: number;
    readonly apart?: boolean;
    readonly shunned?: (offer: T, picked: readonly T[]) => boolean;
  } = {},
): T[] {
  const keys = new Set([rightKey, ...taken]);
  const optionKeys = [rightKey];
  const picked: T[] = [];
  const all = readOnce(groups);
  const chosen = new Set<number>();
  const picky = (offer: T) =>
    (apart && optionKeys.some((option) => nearlyAlike(option, offer.key))) ||
    shunned?.(offer, picked) === true;
  for (const pickyPass of apart || shunned !== undefined ? [true, false] : [false]) {
    if (picked.length === count) break;
    let index = -1;
    for (const group of all) {
      index += 1;
      const offer = chosen.has(index)
        ? undefined
        : group.find(
            ({ key, ruledOutBy }) =>
              !keys.has(key) && (ruledOutBy === undefined || !keys.has(ruledOutBy)),
          );
      if (offer !== undefined && !(pickyPass && picky(offer))) {
        chosen.add(index);
        keys.add(offer.key);
        optionKeys.push(offer.key);
        picked.push(offer);
      }
      // Stop before the next group is drawn: a lazy group may draw randomness.
      if (picked.length === count || (pickyPass && index + 1 >= PICKY_READS)) break;
    }
  }
  return picked;
}

/** The items, each drawn from the source once, as far as the furthest pass over them reads. */
function readOnce<T>(source: Iterable<T>): Iterable<T> {
  const read: T[] = [];
  const iterator = source[Symbol.iterator]();
  let done = false;
  return {
    *[Symbol.iterator]() {
      for (let place = 0; ; place += 1) {
        if (place < read.length) {
          yield* read.slice(place, place + 1);
          continue;
        }
        if (done) return;
        const step = iterator.next();
        if (step.done === true) {
          done = true;
          return;
        }
        read.push(step.value);
        yield step.value;
      }
    },
  };
}

/**
 * The right option and its Distractors in a random order, and the place of
 * the right one; nothing with fewer than `count` Distractors.
 */
export function optionsOf<T>(
  right: T,
  distractors: readonly T[],
  random: Random,
  count = ROUND_OPTIONS - 1,
): PickedOptions<T> | undefined {
  if (distractors.length < count) return undefined;
  const options = shuffled([right, ...distractors], random);
  return { options, correct: options.indexOf(right) };
}
