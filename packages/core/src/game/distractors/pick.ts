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
 * key is no option's nor one of `taken`, and that no such key rules out;
 * with `apart`, one a few letters apart from an option (see `nearlyAlike`)
 * only when no other group is left. Fewer when the groups run out.
 */
export function pickDistractors<T extends Offer>(
  rightKey: string,
  groups: Iterable<readonly T[]>,
  {
    taken = [],
    count = ROUND_OPTIONS - 1,
    apart = false,
  }: { readonly taken?: Iterable<string>; readonly count?: number; readonly apart?: boolean } = {},
): T[] {
  const keys = new Set([rightKey, ...taken]);
  const optionKeys = [rightKey];
  const picked: T[] = [];
  const all = apart ? Array.from(groups) : groups;
  const chosen = new Set<number>();
  for (const closeToo of apart ? [false, true] : [true]) {
    if (picked.length === count) break;
    let index = -1;
    for (const group of all) {
      index += 1;
      if (chosen.has(index)) continue;
      const offer = group.find(
        ({ key, ruledOutBy }) =>
          !keys.has(key) && (ruledOutBy === undefined || !keys.has(ruledOutBy)),
      );
      if (offer === undefined) continue;
      if (!closeToo && optionKeys.some((option) => nearlyAlike(option, offer.key))) continue;
      chosen.add(index);
      keys.add(offer.key);
      optionKeys.push(offer.key);
      picked.push(offer);
      // Stop before the next group is drawn: a lazy group may draw randomness.
      if (picked.length === count) break;
    }
  }
  return picked;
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
