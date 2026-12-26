import type { Entries, EntryIds } from '../entries/entries';
import type { Random } from '../ports';
import type { ReadsAgain } from '../read-again';
import { NOTHING_STAGED, type StagedPiece } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

/**
 * The current Cycle: every Entry it covers in an order shuffled with its seed,
 * and the Entries Seen in it. It is read from the user state once, when it
 * opens, and kept in memory after that, so open one per app session and share
 * it (ADR 0013). A change is made in memory only once the caller has written
 * it: each is a staged piece. When eligibility changes, it reads the eligible
 * Entries again.
 */
export interface Cycle {
  /** Every Entry the Cycle covers, each kind in the Cycle order. */
  order(): EntryIds;
  /** Whether the Cycle covers the Entry. */
  covers(entryId: string): boolean;
  /** Whether the Cycle covers no Entry at all. */
  isEmpty(): boolean;
  /** Whether it is the first Cycle: no Entry was Seen in an earlier one. */
  isFirst(): boolean;
  /** The Entries of the Cycle not Seen yet, each kind in the Cycle order. */
  unseen(): EntryIds;
  /** Whether the Entry is Seen in this Cycle, also one the Cycle no longer covers. */
  isSeen(entryId: string): boolean;
  /** The change that makes the Entry Seen. It changes nothing when the Entry is Seen already. */
  markSeen(entryId: string): StagedPiece;
  /**
   * The change that starts a new Cycle: nothing Seen, the Entries eligible
   * now, in a new shuffle from a new seed drawn from the random port, with
   * the id after the further of this Cycle and the one stored; it deletes
   * the Seen marks of the Cycles it ends. When the user state holds a
   * further Cycle with Entries not Seen in it, as another device started,
   * the change writes nothing and takes that Cycle. `order` is the
   * new Cycle's Entries not Seen yet, in its order.
   */
  start(): Promise<StagedPiece & { readonly order: EntryIds }>;
  /**
   * Reads the eligible Entries again, once eligibility has changed (a Hidden
   * Entry, the Mix), and covers those from now on. The seed and what is Seen
   * stay, and so does the order of the Entries that stay: an Entry eligible
   * again takes back its place. It writes nothing. Of reads that overlap,
   * here or in `start`, the one asked for last wins.
   */
  readEligibleAgain(): Promise<void>;
}

const { cycle: cycleRecord, seen: seenRecords } = userStateRecords;

/** The ids of the Seen marks of the Cycle with the id. */
function seenIn(marks: ReadonlyMap<string, number>, cycleId: number): string[] {
  return [...marks].flatMap(([id, seenInCycle]) => (seenInCycle === cycleId ? [id] : []));
}

/** A seed for the shuffle of a new Cycle. */
function drawSeed(random: Random): number {
  return Math.floor(random.next() * 2 ** 32);
}

/** The value with its bits mixed by the murmur3 finalizer. */
function mix(value: number): number {
  let hash = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/** The place of the id in a shuffle with the seed: an FNV-1a hash of the id that starts from the seed. */
function rank(id: string, seed: number): number {
  let hash = mix(seed);
  for (let index = 0; index < id.length; index += 1) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 0x01000193);
  }
  return mix(hash);
}

/**
 * The ids in an order that depends only on the seed and each id, so a Cycle
 * keeps its order across restarts, and the ids that stay keep theirs when
 * some leave or come back.
 */
function shuffle(ids: readonly string[], seed: number): string[] {
  const ranked = ids.map((id) => ({ id, rank: rank(id, seed) }));
  ranked.sort((first, second) => first.rank - second.rank || (first.id < second.id ? -1 : 1));
  return ranked.map(({ id }) => id);
}

/** Each kind's list of the ids, with what `of` makes of it. */
const eachList = (ids: EntryIds, of: (list: readonly string[]) => readonly string[]): EntryIds => ({
  words: of(ids.words),
  corrections: of(ids.corrections),
  idioms: of(ids.idioms),
  synonymRows: of(ids.synonymRows),
  tips: of(ids.tips),
});

/** Every list of the ids, whatever its kind. */
const allLists = ({ words, corrections, idioms, synonymRows, tips }: EntryIds) => [
  words,
  corrections,
  idioms,
  synonymRows,
  tips,
];

/**
 * Opens the current Cycle, or starts the first one with a seed from the
 * random port. A Cycle covers the Entries eligible when it opens or starts,
 * and shuffles them with its seed. The first Cycle opens with the Starter
 * Words, shuffled among themselves, so a new phone's first cards play the
 * media the app bundles; a later Cycle orders them as any Word.
 */
export async function openCycle({
  entries,
  userState,
  random,
  starterWords,
}: {
  entries: Pick<Entries, 'eligible'>;
  userState: UserState;
  random: Random;
  /** The ids of the Words whose media the app bundles as Starter Media. */
  starterWords: readonly string[];
}): Promise<Cycle & ReadsAgain> {
  const starters = new Set(starterWords);
  /** The Entries in the order of the Cycle with the id and the seed. */
  function orderOf(ids: EntryIds, { id, seed }: { id: number; seed: number }): EntryIds {
    const shuffledIds = eachList(ids, (list) => shuffle(list, seed));
    if (id !== 1) return shuffledIds;
    const { words } = shuffledIds;
    return {
      ...shuffledIds,
      words: [
        ...words.filter((word) => starters.has(word)),
        ...words.filter((word) => !starters.has(word)),
      ],
    };
  }

  const stored = await userState.read(cycleRecord);
  let cycle = stored ?? { id: 1, seed: drawSeed(random) };
  if (stored === undefined) await userState.write(cycleRecord.change(cycle));
  let order = orderOf(await entries.eligible(), cycle);
  // Only the marks of this Cycle; one of another Cycle reads as not Seen.
  const seen = new Set(seenIn(await userState.list(seenRecords), cycle.id));

  /**
   * The unseen Entries, kept until the order or the Seen marks change: the
   * Feed asks for them several times on each card it gets ready, over every
   * eligible Entry (app pass 06.12).
   */
  let unseenKept:
    { readonly order: EntryIds; readonly seen: number; readonly ids: EntryIds } | undefined;
  /** Counts the changes of `seen`, so the unseen Entries kept know they are stale. */
  let seenChanges = 0;
  function unseen(): EntryIds {
    if (unseenKept?.order === order && unseenKept.seen === seenChanges) return unseenKept.ids;
    const ids = eachList(order, (list) => list.filter((id) => !seen.has(id)));
    unseenKept = { order, seen: seenChanges, ids };
    return ids;
  }

  // Each read of the eligible Entries is numbered as it is asked for, and the
  // Cycle keeps what the last one asked for read, whichever ends last.
  let readsAsked = 0;
  let readKept = 0;
  async function readEligible(): Promise<{ eligible: EntryIds; keepIfLatest(): boolean }> {
    const asked = (readsAsked += 1);
    const eligible = await entries.eligible();
    return {
      eligible,
      keepIfLatest() {
        if (asked < readKept) return false;
        readKept = asked;
        return true;
      },
    };
  }

  return {
    order: () => order,
    covers: (entryId) => allLists(order).some((list) => list.includes(entryId)),
    isEmpty: () => allLists(order).every((list) => list.length === 0),
    isFirst: () => cycle.id === 1,
    unseen,
    isSeen: (entryId) => seen.has(entryId),
    markSeen(entryId) {
      if (seen.has(entryId)) return NOTHING_STAGED;
      return {
        changes: seenRecords.record(entryId).change(cycle.id),
        commit() {
          seen.add(entryId);
          seenChanges += 1;
        },
      };
    },
    async start() {
      const stored = await userState.read(cycleRecord);
      const read = await readEligible();
      const marks = await userState.list(seenRecords);
      // A further Cycle another device started, with Entries left to See, is taken, not ended.
      if (stored !== undefined && stored.id > cycle.id) {
        const takenOrder = orderOf(read.eligible, stored);
        const takenSeen = new Set(seenIn(marks, stored.id));
        const left = eachList(takenOrder, (list) => list.filter((id) => !takenSeen.has(id)));
        if (allLists(left).some((list) => list.length > 0)) {
          return {
            order: left,
            changes: new Map(),
            commit() {
              order = read.keepIfLatest() ? takenOrder : orderOf(order, stored);
              cycle = stored;
              seen.clear();
              for (const id of takenSeen) seen.add(id);
              seenChanges += 1;
            },
          };
        }
      }
      const ended = Math.max(cycle.id, stored?.id ?? 0);
      const started = { id: ended + 1, seed: drawSeed(random) };
      const startedOrder = orderOf(read.eligible, started);
      // Every Seen mark of the Cycles it ends, also any kept by another Cycle
      // over the user state or brought from another Cycle by a device.
      const endedIds = [...marks].flatMap(([id, seenInCycle]) =>
        seenInCycle <= ended ? [id] : [],
      );
      return {
        order: startedOrder,
        changes: new Map([
          ...cycleRecord.change(started),
          ...endedIds.flatMap((id) => [...seenRecords.record(id).change(undefined)]),
        ]),
        commit() {
          // Entries read again since are covered with the new seed.
          order = read.keepIfLatest() ? startedOrder : orderOf(order, started);
          cycle = started;
          seen.clear();
          seenChanges += 1;
        },
      };
    },
    async readEligibleAgain() {
      const read = await readEligible();
      if (read.keepIfLatest()) order = orderOf(read.eligible, cycle);
    },
    // A Cycle stored further, or the same with the Account's seed, as a sync
    // pull writes them, is taken with its Seen marks; the marks of this Cycle
    // another device wrote join those Seen here. Covers the same Entries.
    async readAgain() {
      const stored = await userState.read(cycleRecord);
      const marks = await userState.list(seenRecords);
      if (stored === undefined || stored.id < cycle.id) return false;
      const taken = stored.id > cycle.id || stored.seed !== cycle.seed;
      if (taken) {
        order = orderOf(order, stored);
        if (stored.id > cycle.id) seen.clear();
        cycle = stored;
      }
      const before = seen.size;
      for (const id of seenIn(marks, cycle.id)) seen.add(id);
      if (!taken && seen.size === before) return false;
      seenChanges += 1;
      return true;
    },
  };
}
