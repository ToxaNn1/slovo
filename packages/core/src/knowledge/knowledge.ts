import type { Edition } from '../edition/edition';
import type { EntryRows } from '../entries/entry-row';
import type { HiddenEntries } from '../mix/hidden-entries';
import type { ReadsAgain } from '../read-again';
import { createInTurn, createSubscribers } from '../in-turn';
import { todayDate, type LocalDate } from '../local-date';
import type { Clock, UserStateChanges } from '../ports';
import type { Subject } from '../subject';
import type { UserState } from '../user-state/user-state';
import { openKeptKnowledgeMarks, type ReviewXp } from './kept-knowledge-marks';
import { knowledgeMarkChange } from './knowledge-mark-change';
import {
  answerKnowledge,
  shownMark,
  type KnowledgeMark,
  type KnowledgeRecord,
} from './knowledge-record';
import { knowledgeReads } from './knowledge-reads';
import { knowledgeStateOf, sameKnowledgeState, type KnowledgeState } from './knowledge-state';

export type { ReviewXp } from './kept-knowledge-marks';
export type { KnowledgeState, KnownCounts, LearningEntry } from './knowledge-state';

/**
 * The Knowledge Marks of every Entry, read from the user state
 * once, when they open, so open them once per app session (the Core
 * composition does). A change is made in memory only once it is written.
 * With the `knowledge` Feature Switch off nothing is marked, and the marks
 * there are stay.
 */
export interface Knowledge {
  /**
   * The marks as they stand, made again when a mark changes, when an Entry
   * is hidden or restored and when the composition turns to a new local day.
   * A change never edits it: it makes a new one and tells the subscribers, so
   * it stays the same object until something changes.
   */
  readonly state: KnowledgeState;
  /**
   * The Entries the reader is weak on: marked Unknown or due for Review
   * today, a Hidden Entry left out, in no set order, which the Game asks
   * about in up to 5 of its Rounds. None with the `knowledge` Feature Switch
   * off.
   */
  weak(): readonly string[];
  /**
   * How many of the Entries are marked Known, Learned or not, each id once,
   * for a set such as a Category's or a Collection's Entries. 0 with the
   * `knowledge` Feature Switch off.
   */
  knownAmong(entryIds: readonly string[]): number;
  /** Whether the Entry is marked Known, for its card's «ЗНАЮ» stamp. False with the `knowledge` Feature Switch off. */
  isKnown(entryId: string): boolean;
  /**
   * The reader taps a mark on the Entry's card: the mark the card shows
   * removes it, deleting the record; any other tap answers the Entry today,
   * as `answer` does. The change counts for the Community Counters.
   * A tap on an Entry due for Review is a Review answer: it earns its XP, up
   * to the Edition's daily cap (ADR 0066).
   */
  tap(entryId: string, mark: KnowledgeMark): Promise<void>;
  /**
   * The reader sets a mark, by a swipe or the card's menu: the mark the card
   * shows already changes nothing; any other answers the Entry today, as a
   * tap does, and can be undone until the next change of a mark. The change
   * counts for the Community Counters. A set on an Entry due for
   * Review is a Review answer: it earns its XP once per Entry on a local day,
   * up to the Edition's daily cap (ADR 0066). The changes `also`, when
   * given, are kept in the same write as the mark, so both hold or neither;
   * they are kept alone when the mark stays as it is.
   */
  set(entryId: string, mark: KnowledgeMark, also?: UserStateChanges): Promise<void>;
  /**
   * Sets each mark in order, as `set` does, as one change: the subscribers
   * are told once, after the last, so a screen that reads the marks redraws
   * once (the Due Quiz «Перевір себе» marks its answers so). A mark that
   * fails to be written holds back none after it; the call then rejects with
   * the first failure.
   */
  setAll(marks: readonly { entryId: string; mark: KnowledgeMark }[]): Promise<void>;
  /**
   * The reader clears the Entry's mark from the card's menu, deleting its
   * record; nothing changes for an Entry with no record. The change counts
   * for the Community Counters.
   */
  clear(entryId: string): Promise<void>;
  /**
   * Undoes the last set while no other mark has changed since: the Entry's
   * record is again exactly what it was, or none, its confirmation too, and
   * the Community Counters count it back. The XP the set earned stays.
   * Nothing changes when there is no set to undo.
   */
  undo(): Promise<void>;
  /**
   * Answers the Entry today by the interval rule alone, as a mistake in the
   * Game does with Unknown. It counts nothing for the Community Counters.
   */
  answer(entryId: string, mark: KnowledgeMark): Promise<void>;
  /**
   * The reader answered the Entry right in a Game or a Quick Question: it is
   * confirmed from now on, its mark and Review as they are. Nothing changes
   * for an Entry confirmed before.
   */
  confirm(entryId: string): Promise<void>;
  /** Calls `listener` after each change of the state. Returns the call that stops it. */
  /** The confirmed Entries counted in `state`, confirmed after the instant: what a Badge counts after a Progress reset. */
  confirmedAfter(at: string): number;
  subscribe(listener: () => void): () => void;
}

/**
 * Opens the Knowledge Marks over the user state, for the Core composition.
 * The state follows `dayStarted`, the new local day the day change turns to,
 * and a tapped mark is written through `countMark`, with the Community
 * Counters' changes that count it; the marks name what they need of the counters, as the
 * counters read the marks' type.
 */
export async function openKnowledge({
  edition,
  rows,
  hiddenEntries,
  userState,
  clock,
  countMark,
  dayStarted,
  xp,
  reviewAnswered,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  rows: EntryRows;
  hiddenEntries: Pick<HiddenEntries, 'has' | 'subscribe'>;
  userState: UserState;
  clock: Clock;
  countMark: (
    entryId: string,
    mark: KnowledgeMark | undefined,
    write: (counted: UserStateChanges) => Promise<void>,
  ) => Promise<void>;
  dayStarted: Pick<Subject<LocalDate>, 'subscribe'>;
  /** The XP log, which a Review answer earns XP in. */
  xp: ReviewXp;
  /** Tells of the reader's answer to an Entry due for Review; it never throws. */
  reviewAnswered: (entryId: string, mark: KnowledgeMark) => Promise<void>;
}): Promise<Knowledge & ReadsAgain> {
  const kept = await openKeptKnowledgeMarks({ rows, userState, clock, xp });
  const inTurn = createInTurn();
  /** The last set, while it can be undone: the Entry, its record before and whether the set confirmed it. */
  let undoable:
    { entryId: string; previous: KnowledgeRecord | undefined; confirmed: boolean } | undefined;
  const subscribers = createSubscribers();

  const stateOf = (had?: Pick<KnowledgeState, 'known' | 'confirmed'>) =>
    knowledgeStateOf(kept, (entryId) => hiddenEntries.has(entryId), todayDate(clock), had);

  let state = stateOf();
  hiddenEntries.subscribe(follow);
  /** While `setAll` runs, the subscribers wait: whether the state changed meanwhile. */
  let holding: { changed: boolean } | undefined;

  /** Makes the state again, and tells the subscribers when it changed. */
  function follow(): void {
    const next = stateOf(state);
    if (sameKnowledgeState(next, state)) return;
    state = next;
    if (holding === undefined) subscribers.tell();
    else holding.changed = true;
  }

  /**
   * Keeps the change of the Entry's mark, with the Community Counters'
   * changes when it `counts`, then follows it. Any change of a mark ends the
   * set that could be undone.
   */
  async function keep(
    entryId: string,
    record: KnowledgeRecord | undefined,
    counts: boolean,
    confirming: 'add' | 'remove' | 'none',
    review = false,
    also?: UserStateChanges,
  ): Promise<void> {
    undoable = undefined;
    const write = async (counted: UserStateChanges): Promise<void> => {
      await kept.write(
        entryId,
        { record, confirming, review, ...(also === undefined ? {} : { also }) },
        counted,
      );
      follow();
    };
    if (counts) await countMark(entryId, record?.mark, write);
    else await write(new Map());
  }

  /**
   * Marks the Entry by the change the record and today give
   * (`knowledgeMarkChange`), unless the switch is off. A tap `counts` for the
   * Community Counters; a Game answer doesn't. A set that changes the record
   * can be undone when `canUndo`. The changes `also` are kept in the same
   * write as the mark, and alone when the mark stays.
   */
  const change = (
    entryId: string,
    next: (record: KnowledgeRecord | undefined) => KnowledgeRecord | undefined | 'same',
    { counts, canUndo, also }: { counts: boolean; canUndo: boolean; also?: UserStateChanges },
  ) =>
    inTurn(async () => {
      const alone = async () => {
        if (also !== undefined) await userState.write(also);
      };
      if (!edition.isFeatureEnabled('knowledge')) return alone();
      await kept.readRow(entryId);
      const previous = kept.records.get(entryId);
      const marked = knowledgeMarkChange(previous, next(previous), {
        counts,
        now: () => clock.now().toISOString(),
        today: () => todayDate(clock),
        firstReviewToday: () => kept.firstReviewToday(entryId),
        canConfirm: () =>
          edition.isFeatureEnabled('confirmedEntries') && !kept.confirmed.has(entryId),
      });
      if (marked.kind === 'same') return alone();
      if (marked.kind === 'clear') return keep(entryId, undefined, counts, 'none', false, also);
      const { record, review, confirms } = marked;
      await keep(entryId, record, counts, confirms ? 'add' : 'none', review, also);
      if (canUndo) undoable = { entryId, previous, confirmed: confirms };
      if (review) await reviewAnswered(entryId, record.mark);
    });

  /** Puts back the record before the last set, unless there is none to undo or the switch is off. */
  const undo = () =>
    inTurn(async () => {
      const last = undoable;
      if (last === undefined || !edition.isFeatureEnabled('knowledge')) return;
      await keep(last.entryId, last.previous, true, last.confirmed ? 'remove' : 'none');
    });

  /** Confirms the Entry, unless the `confirmedEntries` switch is off or it is confirmed already. */
  const confirm = (entryId: string) =>
    inTurn(async () => {
      if (!edition.isFeatureEnabled('confirmedEntries') || kept.confirmed.has(entryId)) return;
      await kept.readRow(entryId);
      await kept.confirm(entryId);
      undoable = undefined;
      follow();
    });

  dayStarted.subscribe(follow);

  const set = (entryId: string, mark: KnowledgeMark, also?: UserStateChanges) =>
    change(
      entryId,
      (record) => {
        const today = todayDate(clock);
        return shownMark(record, today) === mark ? 'same' : answerKnowledge(record, mark, today);
      },
      { counts: true, canUndo: true, ...(also === undefined ? {} : { also }) },
    );

  const reads = knowledgeReads({ edition, kept, hiddenEntries, state: () => state });

  return {
    get state() {
      return reads.state;
    },
    weak: reads.weak,
    knownAmong: reads.knownAmong,
    isKnown: reads.isKnown,
    confirmedAfter: reads.confirmedAfter,
    tap: (entryId, mark) =>
      change(
        entryId,
        (record) => {
          const today = todayDate(clock);
          return shownMark(record, today) === mark
            ? undefined
            : answerKnowledge(record, mark, today);
        },
        { counts: true, canUndo: false },
      ),
    set,
    async setAll(marks) {
      const failures: unknown[] = [];
      const held = { changed: false };
      holding = held;
      try {
        for (const { entryId, mark } of marks) {
          await set(entryId, mark).catch((error: unknown) => {
            failures.push(error);
          });
        }
      } finally {
        holding = undefined;
        if (held.changed) subscribers.tell();
      }
      if (failures.length > 0) throw failures[0];
    },
    clear: (entryId) => change(entryId, () => undefined, { counts: true, canUndo: false }),
    undo,
    answer: (entryId, mark) =>
      change(entryId, (record) => answerKnowledge(record, mark, todayDate(clock)), {
        counts: false,
        canUndo: false,
      }),
    confirm,
    readAgain: () =>
      inTurn(async () => {
        const before = state;
        await kept.readAgain();
        follow();
        return state !== before;
      }),
    subscribe: subscribers.subscribe,
  };
}
