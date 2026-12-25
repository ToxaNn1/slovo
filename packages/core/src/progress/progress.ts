import type { Collections } from '../saved/collections';
import type { Favorites } from '../saved/favorites';
import type { Game } from '../game/game';
import type { GameModeOffer, OfferedBest } from '../game/game-state';
import type { History } from '../saved/history';
import type { Knowledge, KnownCounts } from '../knowledge/knowledge';
import { createSubscribers } from '../in-turn';
import { todayBounds, todayKey } from '../local-date';
import type { Clock } from '../ports';
import type { Edition } from '../edition/edition';
import type { ReadsAgain } from '../read-again';
import type { ActiveDays } from './active-days';
import { calendarWeeks, lastWeek, type CalendarDay, type CalendarWeek } from './calendar';

/**
 * The reader's progress as it stands, as the stats sheet shows it: the Streak
 * and the Best Streak derived from the Active Days, the counts of the Entries
 * the reader has Seen today and kept, the Best result of each Game Mode, and
 * the counts of the Knowledge Marks.
 */
export interface ProgressState {
  /**
   * The consecutive Active Days up to today, or up to yesterday while today
   * isn't an Active Day yet, which a day a Streak freeze covers keeps; 0 once
   * a missed day with no freeze breaks it.
   */
  readonly streak: number;
  /** The Best Streak: the longest Streak there has ever been. */
  readonly bestStreak: number;
  /** The Streak freezes held, 0 to 2; 0 with freezes off. */
  readonly freezesHeld: number;
  /** The missed days the Streak freezes covered in the current Streak; 0 with freezes off. */
  readonly freezesUsed: number;
  /** The Entries Seen today: the History entries whose time falls on today's local date. */
  readonly seenToday: number;
  /** The Entries in Favorites. */
  readonly favorites: number;
  /** The Entries in Collections, each counted once however many Collections it is in. */
  readonly inCollections: number;
  /**
   * The Best result of each Game Mode on offer that has one, in the order the
   * modes are offered, out of its Round limit as its offer has it; none before
   * the first finished Game, or with the Game off.
   */
  readonly gameBests: readonly GameModeBest[];
  /** The Entries marked Known, by kind, as the Knowledge Marks give them. */
  readonly known: KnownCounts;
  /** The Entries due for Review today, which the Knowledge Marks give with a Hidden Entry left out. */
  readonly dueToday: number;
}

/** The Best result of one Game Mode, as the stats sheet shows it. */
export interface GameModeBest {
  readonly modeId: string;
  readonly best: OfferedBest;
}

/**
 * Progress: the Active Days, and the Streak and the Best Streak derived from
 * them, never stored, with the counts of History, Favorites, Collections and
 * the Knowledge Marks and the Best result of each Game Mode, which it follows as they change. Read from the
 * user state once, when it opens, like the Cycle, so open one per app session
 * (the Core composition does).
 */
export interface Progress {
  /**
   * The progress as it stands. A change never edits it: it makes a new one and
   * tells the subscribers, so it stays the same object until a number or the
   * calendar's Break or frozen days change.
   */
  readonly state: ProgressState;
  /**
   * The weeks of the Active Days calendar as of now: the 35 days ending with
   * the current week, with the Break and frozen days; none with the
   * `activeDaysCalendar` Feature Switch off. A change of the Active Days tells
   * the subscribers, so read it again then.
   */
  calendar(): readonly CalendarWeek[];
  /**
   * The 7 days ending with today, as the Streak freeze card shows them, with
   * the Break and frozen days. Read it again after a change, as the calendar.
   */
  lastWeek(): readonly CalendarDay[];
  /** Calls `listener` after each change of the state. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
}

const sameState = (one: ProgressState, other: ProgressState) => {
  const others: Readonly<Record<string, unknown>> = { ...other };
  return Object.entries({ ...one }).every(([key, value]) => others[key] === value);
};

/**
 * The Best result of each mode on offer that has one, the list `before`
 * kept while no mode's changed, so the state stays the same object.
 */
function bestsOf(
  offers: readonly GameModeOffer[],
  before: readonly GameModeBest[],
): readonly GameModeBest[] {
  const bests = offers.flatMap(({ modeId, best }) =>
    best === undefined ? [] : [{ modeId, best }],
  );
  const same =
    bests.length === before.length &&
    bests.every(({ modeId, best }, at) => {
      const kept = before[at];
      return (
        kept?.modeId === modeId && kept.best.result === best.result && kept.best.of === best.of
      );
    });
  return same ? before : bests;
}

/**
 * Opens Progress over the Active Days, which the day change records, for the Core composition. It follows them, History, Favorites,
 * Collections, the Knowledge Marks and the Game, so a change of any of them
 * changes the state at once.
 */
export function openProgress({
  edition,
  clock,
  activeDays,
  history,
  favorites,
  collections,
  game,
  knowledge,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  clock: Clock;
  activeDays: Pick<ActiveDays, 'days' | 'frozen' | 'paused' | 'streak' | 'subscribe'>;
  history: Pick<History, 'list' | 'cleared'>;
  favorites: Favorites;
  collections: Collections;
  game: Pick<Game, 'state' | 'subscribe'>;
  knowledge: Pick<Knowledge, 'state' | 'subscribe'>;
}): Progress & ReadsAgain {
  const subscribers = createSubscribers();

  /**
   * The Entries Seen on today's local date: those in History and those a
   * clear took out of it. History is newest first, so the count stops at the
   * first one Seen before today.
   */
  function seenTodayIn(list: History['list']): number {
    const { start, end } = todayBounds(clock);
    let seenToday = history.cleared(todayKey(clock)).entries;
    for (const { seenAt } of list) {
      const time = seenAt.getTime();
      if (time < start) break;
      // An entry ahead of today, after the clock moved back, is not today's.
      if (time < end) seenToday += 1;
    }
    return seenToday;
  }

  /** The state as of now, on today's local date in the clock's time zone. */
  function stateOf(gameBestsBefore: readonly GameModeBest[] = []): ProgressState {
    return {
      ...activeDays.streak,
      seenToday: seenTodayIn(history.list),
      favorites: favorites.list.length,
      inCollections: new Set(
        collections.list.flatMap((collection) =>
          collections.entries(collection.id).map((entry) => entry.entryId),
        ),
      ).size,
      gameBests: bestsOf(game.state.modes, gameBestsBefore),
      known: knowledge.state.known,
      dueToday: knowledge.state.due.length,
    };
  }

  let state = stateOf();

  /** The records the calendar's days are read from, as of now. */
  const records = () => ({
    activeDays: activeDays.days,
    frozen: activeDays.frozen,
    breaks: activeDays.paused,
    today: todayKey(clock),
  });

  /** The Break and frozen days as of now, which the calendar draws but no number of the state counts. */
  const markedDays = () =>
    JSON.stringify([[...activeDays.paused].sort(), [...activeDays.frozen].sort()]);
  let marked = markedDays();

  /**
   * Makes the state again on today's local date, and tells the subscribers when
   * a number or the calendar's Break or frozen days changed.
   */
  function follow(): void {
    const next = stateOf(state.gameBests);
    const nextMarked = markedDays();
    if (sameState(next, state) && nextMarked === marked) return;
    state = next;
    marked = nextMarked;
    subscribers.tell();
  }

  // The XP log follows every change of History with one of its own, which the
  // Active Days pass on, so a Seen is followed once, with its XP and Streak.
  activeDays.subscribe(follow);
  for (const source of [favorites, collections, game, knowledge]) {
    source.subscribe(() => {
      follow();
    });
  }

  return {
    get state() {
      return state;
    },
    calendar: () =>
      edition.isFeatureEnabled('activeDaysCalendar') ? calendarWeeks(records()) : [],
    lastWeek: () => lastWeek(records()),
    /**
     * Makes the state again once the modules it counts read again (ADR 0237):
     * History tells it nothing by itself, so a clear on another device is
     * counted here. Answers whether the state changed.
     */
    readAgain() {
      const before = state;
      follow();
      return Promise.resolve(state !== before);
    },
    subscribe: subscribers.subscribe,
  };
}
