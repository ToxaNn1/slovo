import type { Rarity } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';

const RARITIES: readonly Rarity[] = [1, 2, 3, 4, 5];

/** The Level from which a reader's Games ask the rarest Entries too. */
const RARE_FROM_LEVEL = 5;

/** The highest rarity a Game asks a reader below `RARE_FROM_LEVEL`. */
const NEWCOMER_TOP: Rarity = 3;

/** The highest rarity of a Game's first third and of the Rounds after it that ask no rare Entry. */
const FIRST_THIRD_TOP: Rarity = 2;
const LATER_TOP: Rarity = 3;

/** The highest rarity of a Round that may ask a rare Entry; only the Game's last planned Round goes above it. */
const RARE_TOP: Rarity = 4;

/** Past its second third a Game asks up to `RARE_ROUNDS` rare Entries in every `RARE_SPAN` Rounds. */
const RARE_ROUNDS = 2;
const RARE_SPAN = 5;

/** The Entry's rarity; the middle one while it is not written yet (ADR 0217). */
const rarityOf = ({ rarity }: AskableEntry): Rarity => rarity ?? 3;

/** The Entries from the least rare to the rarest, each rarity in the order given. */
export const leastRareFirst = <E extends AskableEntry>(entries: readonly E[]): E[] =>
  [...entries].sort((one, other) => rarityOf(one) - rarityOf(other));

/** The highest rarity a Game of the reader ever asks for, while there are other Entries; every rarity with no Level. */
const topOfReader = (level: number | undefined): Rarity =>
  level !== undefined && level < RARE_FROM_LEVEL ? NEWCOMER_TOP : 5;

/**
 * The highest rarity wanted at each Round, from 1, of a Game of `rounds`
 * Rounds: it grows by thirds of the Game, the last of which mixes Rounds up
 * to the top of a reader at the Level among easier ones, and is raised to the least one that has a candidate for every Round
 * so far, so Entries that are all rare still make a Game.
 */
export function rarityRamp(
  candidates: readonly AskableEntry[],
  rounds: number,
  level: number | undefined,
): (round: number) => Rarity {
  const top = topOfReader(level);
  const within = RARITIES.map(
    (rarity) => candidates.filter((entry) => withinTop(entry, rarity)).length,
  );
  return (round) => {
    const wanted = topOfRound(round, rounds, top);
    const needed = Math.min(round, rounds);
    return (
      RARITIES.find((rarity, index) => rarity >= wanted && (within[index] ?? 0) >= needed) ?? 5
    );
  };
}

/**
 * The highest rarity the Round of a Game of `rounds` Rounds is meant for,
 * never above the reader's `top`. Rarity 5 is meant for the Round `rounds`
 * alone, so a Game asks it once at most, one with no Round limit too.
 */
function topOfRound(round: number, rounds: number, top: Rarity): Rarity {
  if (round * 3 <= rounds) return FIRST_THIRD_TOP;
  const pastSecond = round - Math.floor((rounds * 2) / 3);
  if (pastSecond <= 0 || !asksRare(pastSecond)) return LATER_TOP;
  return round === rounds || top < RARE_TOP ? top : RARE_TOP;
}

/**
 * Whether the Round, counted from 1 after the second third, may ask a rare
 * Entry: the second and the fifth of every five, so a Game of 15 Rounds has
 * one at its 12th and one at its last.
 */
const asksRare = (round: number): boolean =>
  Math.floor((round * RARE_ROUNDS + 1) / RARE_SPAN) >
  Math.floor(((round - 1) * RARE_ROUNDS + 1) / RARE_SPAN);

/** Whether the Entry is no rarer than the top. */
export const withinTop = (entry: AskableEntry, top: Rarity): boolean => rarityOf(entry) <= top;

/** Entries still to ask, given one by one for the rarity wanted. */
export interface RarityQueue {
  /**
   * Takes the first free Entry no rarer than `top`, or the least rare of the
   * free ones when there is none; with kinds in turns, of another kind than
   * the last one taken, when it has one as good. An Entry not free is dropped. Nothing once none is left.
   */
  take(top: Rarity, free: (entry: AskableEntry) => boolean): AskableEntry | undefined;
  /** The queue as it stands, whose takes leave this one alone. */
  copy(): RarityQueue;
}

/** The Entries of one kind and one rarity, in order, with their places among all of them. */
interface Lane {
  readonly kind: AskableEntry['kind'];
  readonly rarity: Rarity;
  readonly entries: { readonly entry: AskableEntry; readonly place: number }[];
}

/** Queues the Entries, in the order given within the rarity wanted, their kinds taking turns when `turns`. */
export function createRarityQueue(
  entries: readonly AskableEntry[],
  { turns }: { turns: boolean },
): RarityQueue {
  const lanes = new Map<string, Lane>();
  for (const [place, entry] of entries.entries()) {
    const rarity = rarityOf(entry);
    const key = `${entry.kind} ${String(rarity)}`;
    const lane = lanes.get(key);
    if (lane === undefined)
      lanes.set(key, { kind: entry.kind, rarity, entries: [{ entry, place }] });
    else lane.entries.push({ entry, place });
  }
  const all = [...lanes.values()];

  /** The queue with the lanes read up to `heads` and an Entry of the kind `last` taken last. */
  function queue(heads: Map<Lane, number>, last?: AskableEntry['kind']): RarityQueue {
    return {
      take(top, free) {
        let best:
          | { lane: Lane; entry: AskableEntry; over: number; again: number; place: number }
          | undefined;
        for (const lane of all) {
          let head = heads.get(lane) ?? 0;
          let first = lane.entries[head];
          while (first !== undefined && !free(first.entry)) {
            head += 1;
            first = lane.entries[head];
          }
          heads.set(lane, head);
          if (first === undefined) continue;
          const over = Math.max(0, lane.rarity - top);
          const again = turns && lane.kind === last ? 1 : 0;
          const { entry, place } = first;
          const better =
            best === undefined ||
            (over - best.over || again - best.again || place - best.place) < 0;
          if (better) best = { lane, entry, over, again, place };
        }
        if (best === undefined) return undefined;
        heads.set(best.lane, (heads.get(best.lane) ?? 0) + 1);
        last = best.lane.kind;
        return best.entry;
      },
      copy: () => queue(new Map(heads), last),
    };
  }
  return queue(new Map());
}

/**
 * Places for Rounds about the Entries, taken from `places` in their order, at
 * most `most`: each only while the Entries are enough for it and the places
 * before it, every one at a Round no less rare than its Entry.
 */
export function placesFor(
  entries: readonly AskableEntry[],
  places: readonly number[],
  most: number,
  topAt: (place: number) => Rarity,
): readonly number[] {
  let kept: readonly number[] = [];
  for (const place of places) {
    if (kept.length >= most) break;
    const tried = [...kept, place];
    const enough = tried.every((at) => {
      const upTo = tried.filter((other) => other <= at).length;
      return entries.filter((entry) => withinTop(entry, topAt(at))).length >= upTo;
    });
    if (enough) kept = tried;
  }
  return kept;
}
