import type { Edition } from '../edition/edition';
import { createInTurn } from '../in-turn';
import type { KnowledgeMark } from '../knowledge/knowledge-record';
import type {
  CounterChange,
  CounterDelta,
  CounterEvent,
  CounterUse,
  CounterUses,
  UserStateChanges,
} from '../ports';
import { sharesStatistics, type StatisticsConsent } from '../statistics/statistics-consent';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

/**
 * The Community Counters of this device: the changes it counted
 * from the reader's own Knowledge Marks and Favorites, kept `device-only` until they are
 * sent.
 */
export interface CommunityCounters {
  /**
   * The changes counted and not yet sent, merged per Entry, by Entry id, read
   * afresh on each call. An Entry whose changes cancel out is not in it.
   */
  unsent(): Promise<ReadonlyMap<string, CounterDelta>>;
  /**
   * Writes, through `write`, the changes to write with the Entry's new mark, none for no mark, that
   * count the difference between what this device counted and the mark: a
   * new mark adds one, a move Known ↔ Unknown moves one, removing a mark this
   * device counted takes one away. A mark from before the update was never
   * counted, so removing it changes nothing and changing it counts as new.
   * None with the `communityCounters` Feature Switch off or sharing off. The
   * Knowledge Marks call it when the reader taps a mark on a card, the
   * Yesterday card's included, and never for a Game answer. The changes are
   * made and `write` runs in the counters' turn (`countersTurnOf`), so what
   * they were made from is still kept when they are written.
   */
  countMark(entryId: string, mark: KnowledgeMark | undefined, write: WriteCounted): Promise<void>;
  /**
   * Writes, through `write` and in the same turn, the changes to write with the Entry going into Favorites or out of them,
   * by the same rule: adding it saves one, removing an Entry this device
   * counted saved takes one away. A Favorite from before the update was never
   * counted, so removing it changes nothing and adding it again counts as new.
   * None with the `communityCounters` Feature Switch off or sharing off.
   * Favorites call it when the reader adds or removes an Entry.
   */
  countSaved(entryId: string, saved: boolean, write: WriteCounted): Promise<void>;
  /**
   * Counts one use of the Entry among its unsent changes, in the counters'
   * turn: its card seen in the Feed, its Pronunciation listened to, its Share
   * Card sent, an answer right or wrong in a Game. Uses of one Entry add up
   * until they are sent. None with the `communityCounters` Feature Switch off
   * or sharing off, so a use then is never sent later.
   */
  countUse(entryId: string, use: CounterUse): Promise<void>;
}

/** The write of a mark or a Favorite with the counters' changes that count it. */
type WriteCounted = (counted: UserStateChanges) => Promise<void>;

const turns = new WeakMap<object, ReturnType<typeof createInTurn>>();

/**
 * The turn of the Community Counters' records of a user state: whoever
 * changes what this device counted or the unsent changes from what it read of
 * them reads and writes in it, so the counting of a mark and a batch leaving
 * the unsent changes never start from the same records. One per user state
 * as it is handed to the Core composition and to `openCounterSending`, which
 * are opened apart over the one user state.
 */
export function countersTurnOf(userState: object): ReturnType<typeof createInTurn> {
  const turn = turns.get(userState) ?? createInTurn();
  turns.set(userState, turn);
  return turn;
}

/** What this device counted for an Entry. */
interface Counted {
  readonly mark: KnowledgeMark | null;
  readonly saved: boolean;
}

const nothingCounted: Counted = { mark: null, saved: false };

const unchanged: CounterDelta = { known: 0, unknown: 0, saved: 0 };

/** One count's change from what was counted to what is: each is 0 or 1, so the change is −1, 0 or +1. */
const changeOf = (was: boolean, is: boolean): CounterChange => (was === is ? 0 : is ? 1 : -1);

/** The sum of two changes of one count, if it is a change: −1, 0 or +1. */
function sumOf(a: CounterChange, b: CounterChange): CounterChange | undefined {
  const total = a + b;
  return total === -1 || total === 0 || total === 1 ? total : undefined;
}

/** Every use the Community Counters count. */
export const counterUses: readonly CounterUse[] = [
  'seen',
  'listened',
  'shared',
  'gameRight',
  'gameWrong',
];

/** The uses of `one` with those of `other` added, or taken away by `sign` −1; a use of none is left out. */
function usesOf(one: CounterUses, other: CounterUses, sign: 1 | -1 = 1): CounterUses {
  const uses: Partial<Record<CounterUse, number>> = {};
  for (const use of counterUses) {
    const total = (one[use] ?? 0) + sign * (other[use] ?? 0);
    if (total > 0) uses[use] = total;
  }
  return uses;
}

/** The sum of the marks and Favorites of two deltas, if each of its counts is a change; their uses aside. */
function sumOfDeltas(one: CounterDelta, other: CounterDelta): CounterDelta | undefined {
  const known = sumOf(one.known, other.known);
  const unknown = sumOf(one.unknown, other.unknown);
  const saved = sumOf(one.saved, other.saved);
  return known === undefined || unknown === undefined || saved === undefined
    ? undefined
    : { known, unknown, saved };
}

/**
 * Two changes one after the other, merged. Each sums what was counted at two
 * moments, so the sum stays −1, 0 or +1 and none is ever lost; their uses add up.
 */
function merged(one: CounterDelta, other: CounterDelta): CounterDelta {
  const sum = sumOfDeltas(one, other);
  if (sum === undefined) {
    throw new Error(`Merged counter changes out of range: ${JSON.stringify([one, other])}`);
  }
  return { ...sum, ...usesOf(one, other) };
}

/** A change the other way. */
const opposite = (change: CounterChange): CounterChange =>
  change === 1 ? -1 : change === -1 ? 1 : 0;

const negated = (delta: CounterDelta): CounterDelta => ({
  known: opposite(delta.known),
  unknown: opposite(delta.unknown),
  saved: opposite(delta.saved),
});

const isUnchanged = (delta: CounterDelta) =>
  delta.known === 0 &&
  delta.unknown === 0 &&
  delta.saved === 0 &&
  counterUses.every((use) => delta[use] === undefined);

/** Opens the Community Counters over the user state, for the Core composition. */
export function openCommunityCounters({
  edition,
  userState,
  inTurn,
  consent,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  userState: UserState;
  /** The Statistics consent of this device (ADR 0210); without it, no one is asked. */
  consent?: StatisticsConsent | undefined;
  /** The counters' turn of the user state (`countersTurnOf`). */
  inTurn: ReturnType<typeof createInTurn>;
}): CommunityCounters {
  const { countersCounted, countersUnsent } = userStateRecords;

  /** The changes that count the Entry as `next` gives it from what this device counted. */
  async function count(
    entryId: string,
    next: (counted: Counted) => Counted,
  ): Promise<UserStateChanges> {
    if (!edition.isFeatureEnabled('communityCounters')) return new Map();
    if (!(await sharesStatistics(userState, consent))) return new Map();
    const counted = (await userState.read(countersCounted.record(entryId))) ?? nothingCounted;
    const is = next(counted);
    const delta: CounterDelta = {
      known: changeOf(counted.mark === 'known', is.mark === 'known'),
      unknown: changeOf(counted.mark === 'unknown', is.mark === 'unknown'),
      saved: changeOf(counted.saved, is.saved),
    };
    if (isUnchanged(delta)) return new Map();
    const unsent = merged(
      (await userState.read(countersUnsent.record(entryId))) ?? unchanged,
      delta,
    );
    return new Map([
      ...countersCounted.record(entryId).change(is.mark === null && !is.saved ? undefined : is),
      ...countersUnsent.record(entryId).change(isUnchanged(unsent) ? undefined : unsent),
    ]);
  }

  const writeCounted = (
    entryId: string,
    next: (counted: Counted) => Counted,
    write: WriteCounted,
  ) => inTurn(async () => write(await count(entryId, next)));

  return {
    unsent: () => userState.list(countersUnsent),
    countMark: (entryId, mark, write) =>
      writeCounted(entryId, (counted) => ({ ...counted, mark: mark ?? null }), write),
    countSaved: (entryId, saved, write) =>
      writeCounted(entryId, (counted) => ({ ...counted, saved }), write),
    countUse: (entryId, use) =>
      inTurn(async () => {
        if (!edition.isFeatureEnabled('communityCounters')) return;
        if (!(await sharesStatistics(userState, consent))) return;
        const unsent = (await userState.read(countersUnsent.record(entryId))) ?? unchanged;
        await userState.write(
          new Map(
            countersUnsent.record(entryId).change(merged(unsent, { ...unchanged, [use]: 1 })),
          ),
        );
      }),
  };
}

/**
 * The changes that forget what waits to be sent, for turning sharing off,
 * or only what waits for the Entries `ofEntries`, for a batch the
 * backend refused: each unsent change goes, and what this device counted goes
 * back to what it had sent, so a later change counts from there.
 */
export async function forgetUnsentCounters(
  userState: Pick<UserState, 'read' | 'list'>,
  ofEntries?: readonly string[],
): Promise<UserStateChanges> {
  const { countersCounted, countersUnsent } = userStateRecords;
  const changes = new Map<string, string | undefined>();
  for (const [entryId, unsent] of await userState.list(countersUnsent)) {
    if (ofEntries !== undefined && !ofEntries.includes(entryId)) continue;
    const counted = (await userState.read(countersCounted.record(entryId))) ?? nothingCounted;
    const was = (is: boolean, change: CounterChange) => (is ? 1 : 0) - change === 1;
    const sent: Counted = {
      mark: was(counted.mark === 'known', unsent.known)
        ? 'known'
        : was(counted.mark === 'unknown', unsent.unknown)
          ? 'unknown'
          : null,
      saved: was(counted.saved, unsent.saved),
    };
    for (const change of [
      ...countersCounted
        .record(entryId)
        .change(sent.mark === null && !sent.saved ? undefined : sent),
      ...countersUnsent.record(entryId).change(undefined),
    ]) {
      changes.set(...change);
    }
  }
  return changes;
}

/**
 * The changes that take what the backend counted off the unsent changes, so
 * what this device counted stays what the backend has with the unsent
 * changes. A change counted while the request was out stays; a mark removed
 * while it was out, or one sharing turned off forgot, leaves the opposite of
 * what was sent, to send next.
 */
export async function unsentAfterSending(
  userState: Pick<UserState, 'read'>,
  events: readonly CounterEvent[],
): Promise<UserStateChanges> {
  const { countersUnsent } = userStateRecords;
  const changes = new Map<string, string | undefined>();
  for (const { entryId, ...sent } of events) {
    const unsent = (await userState.read(countersUnsent.record(entryId))) ?? unchanged;
    // A rest of marks out of range is no change this device can send: it is
    // forgotten. The uses counted while the request was out stay.
    const rest = {
      ...(sumOfDeltas(unsent, negated(sent)) ?? unchanged),
      ...usesOf(unsent, sent, -1),
    };
    for (const change of countersUnsent
      .record(entryId)
      .change(isUnchanged(rest) ? undefined : rest)) {
      changes.set(...change);
    }
  }
  return changes;
}
