import type { DailyGoal } from '@slovo/contracts';

import { dateKeyOf, dayNumber, localDateAfter, parseLocalDate } from '../local-date';
import type { XpRecord } from './records';
import { ACTIVE_DAY_XP } from './streak';

type WordGoalRecord = Extract<XpRecord, { kind: 'word-goal' }>;
type WeekGoalRecord = Extract<XpRecord, { kind: 'week-goal' }>;

/** The start of the id of a Streak return's record, before its missed date (ADR 0244). */
export const STREAK_RETURN_ID = 'streak-return-';

/** Whether a record's id, scoped after a reset or not, is a Streak return's. */
const isStreakReturnId = (id: string) => id.startsWith(STREAK_RETURN_ID);
type XpGoalRecord = Extract<XpRecord, { kind: 'daily-goal' }>;
type XpEntryRecord = Extract<XpRecord, { kind: 'xp' }>;

/** The latest reset marker of a Progress reset: the fold counts only the records after its instant. */
export interface ResetMarker {
  readonly id: string;
  readonly date: string;
  readonly at: string;
}

/** The rules of the Edition the fold of the XP log follows. */
export interface XpLogRules {
  /** The Review XP a local day counts at most (the Edition's XP table). */
  readonly reviewDailyCap: number;
  /** Whether the Daily Goal is on (its Feature Switch): off, no day has a goal in force. */
  readonly dailyGoal: boolean;
}

/** A record of the XP log by its id, with its instant, as a day lists them. */
export interface KeptRecord {
  readonly at: string;
  readonly id: string;
  readonly record: XpRecord;
}

/** What the XP log holds for the Badges (ADR 0066), derived from its records. */
export interface XpLogMilestones {
  /** The Game Modes with a win: a finished Game with at least half the answers right, which earned XP. */
  readonly wins: ReadonlySet<string>;
  /** The right Game answers that earned XP, by Game Mode. */
  readonly rightByMode: ReadonlyMap<string, number>;
  /** The Game Modes with a finished Game right in every Round. */
  readonly flawless: ReadonlySet<string>;
  /** Each Game answer, right (one that earned XP) or wrong, with its Game Mode, in the order given. */
  readonly answers: readonly { readonly mode: string; readonly right: boolean }[];
  /** The rarities of the Words with a right Game answer that earned XP. */
  readonly rightRarities: ReadonlySet<number>;
  /** The local dates of the Daily Crosswords solved. */
  readonly crosswords: ReadonlySet<string>;
  /** The Badges earned: the local date each was earned on, by Badge id. */
  readonly badges: ReadonlyMap<string, string>;
  /** The Badges the reader has opened, which ends their «НОВА» mark, by Badge id. */
  readonly opened: ReadonlySet<string>;
}

/**
 * Counts XP records in turn: Review XP up to the daily cap of its date,
 * Seen-Word records up to the most the Daily Goal in force let them count at
 * any instant of their date, which a later record may raise.
 */
export interface XpCounter {
  /** The XP the record counts, given the records counted before it. */
  readonly count: (record: XpEntryRecord) => number;
  /** The Review XP counted on a local date so far. */
  readonly reviewXpOf: (date: string) => number;
  /** The Seen-Word records counted on a local date so far. */
  readonly seenWordsOf: (date: string) => number;
}

/**
 * The XP log folded (ADR 0066): what its records after the latest reset
 * marker come to. Every progress value the app shows is read off it.
 */
export interface XpLogFold {
  /** The latest reset marker, by instant and then by id; none before the first Progress reset. */
  readonly marker: ResetMarker | undefined;
  /** The `word-goal` records by date and instant, a reset leaving them. */
  readonly wordGoals: readonly WordGoalRecord[];
  /**
   * The Daily Goal set on a local date: the last `word-goal` on or before it,
   * `null` where «Без цілі» turned it off, `undefined` before any. With `at`,
   * the goal set by that instant of the day.
   */
  readonly goalSetOn: (date: string, at?: string) => DailyGoal | null | undefined;
  /** The Daily Goal in force on a local date (at an instant of it): none while it is off or none is set. */
  readonly goalOf: (date: string, at?: string) => DailyGoal | undefined;
  /**
   * The Weekly Goal in force on a local date, or at the instant `at` of it
   * (ADR 0244): the last `week-goal` on or before it, while no `word-goal`
   * came after it; none with the Daily Goal's switch off.
   */
  readonly weekGoalOf: (date: string, at?: string) => DailyGoal | undefined;
  /** Whether a record counts: it comes after the latest reset marker, or there is none. */
  readonly counts: (record: XpRecord) => boolean;
  /** A counter of XP records afresh, by the same caps. */
  readonly counter: () => XpCounter;
  /**
   * Folds in a record kept after the fold was made, in the order kept, so an
   * append costs its own record. A record at or before the marker counts
   * nothing; a `word-goal`, a reset or an id kept before needs a fold anew.
   */
  readonly add: (id: string, record: XpRecord) => void;
  /** All XP earned after the marker. */
  readonly total: number;
  /** The XP earned on each local date that has any. */
  readonly byDate: ReadonlyMap<string, number>;
  /**
   * The Active Days the log makes: a day with a Daily Goal once it is met, a
   * day without one with at least 5 XP, a day with 5 XP before its goal was set.
   */
  readonly active: ReadonlySet<string>;
  /** The local dates the Daily Goal was met on: their `goal-met` records. */
  readonly met: ReadonlySet<string>;
  /** The missed local dates a consumed Streak freeze covers, the Streak returns' included. */
  readonly frozen: ReadonlySet<string>;
  /** The missed local dates a Streak return covers (ADR 0244): its freeze record by a return's id. */
  readonly returned: ReadonlySet<string>;
  /** The length of each Break and when it was started last, by the local date it starts on. */
  readonly started: ReadonlyMap<string, { readonly days: number; readonly at: string }>;
  /** The days each Break covers by the local date it starts on, cut at the day it ended early. */
  readonly breaks: ReadonlyMap<string, number>;
  /**
   * The days each Break pauses the Streak on, by the local date the pause
   * starts: its days from the day it started, or from the day after when
   * that day was already an Active Day, which keeps counting.
   */
  readonly paused: ReadonlyMap<string, number>;
  /** The Daily Crosswords solved, by their date, with the Solve time in seconds where it was kept. */
  readonly solves: ReadonlyMap<string, number | undefined>;
  /** The Games finished. */
  readonly finished: number;
  /** The right Game answers: the Rounds that earned XP. */
  readonly right: number;
  readonly milestones: XpLogMilestones;
  /** The counted records of each local date, by instant and then by id. */
  readonly ofDate: ReadonlyMap<string, readonly KeptRecord[]>;
  /** The Daily Goals in XP of ADR 0066, set before the Daily Goal counted Words. */
  readonly xpGoals: readonly XpGoalRecord[];
  /** The Review XP counted on a local date. */
  readonly reviewXpOf: (date: string) => number;
  /** The Seen-Word records counted on a local date. */
  readonly seenWordsOf: (date: string) => number;
}

/**
 * Where `item` goes in `inOrder`, a list by instant and then by id, so the
 * records at one instant read the same on every device: after every item
 * not after it.
 */
function placeOf(
  inOrder: readonly Pick<KeptRecord, 'at' | 'id'>[],
  item: Pick<KeptRecord, 'at' | 'id'>,
): number {
  let low = 0;
  let high = inOrder.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    const other = inOrder[middle];
    if (other === undefined) break;
    const before = other.at === item.at ? other.id <= item.id : other.at < item.at;
    if (before) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * The date of the Daily Crossword a record's id names. A crossword opened
 * before midnight and solved after is still its own date's, while its XP is
 * the day's it was earned on, so the run of crosswords reads the id and not
 * the record's date.
 */
const crosswordDateOf = (id: string): string | undefined =>
  /^daily-crossword-(\d{4}-\d{2}-\d{2})$/.exec(id)?.[1];

/** The latest reset marker by instant, then by id, so every device picks the same one. */
function latestMarker(records: Iterable<[string, XpRecord]>): ResetMarker | undefined {
  let latest: ResetMarker | undefined;
  for (const [id, record] of records) {
    if (record.kind !== 'reset') continue;
    if (
      latest === undefined ||
      record.at > latest.at ||
      (record.at === latest.at && id > latest.id)
    )
      latest = { id, date: record.date, at: record.at };
  }
  return latest;
}

/**
 * The days each Break covers, by its start, cut at the day it ended early;
 * a Break started again after it ended, on its first day, is not cut.
 */
function breaksOf(
  started: ReadonlyMap<string, { days: number; at: string }>,
  ended: ReadonlyMap<string, { date: string; startedAt: string }>,
): Map<string, number> {
  const breaks = new Map<string, number>();
  for (const [start, { days, at }] of started) {
    const end = ended.get(start);
    const covered =
      end === undefined || end.startedAt < at
        ? days
        : Math.min(days, dayNumber(parseLocalDate(end.date)) - dayNumber(parseLocalDate(start)));
    if (covered > 0) breaks.set(start, covered);
  }
  return breaks;
}

/**
 * Folds the XP log, its records by id in the order kept, by the Edition's
 * rules: only the records after the latest reset marker count, Review XP up
 * to the daily cap and Seen-Word XP up to the Daily Goal in force as they
 * came, never less than a day had earned before its goal changed, a day is an
 * Active Day once its goal is met or, with none in force, once it has 5 XP.
 */
export function foldXpLog(
  records: Iterable<[string, XpRecord]>,
  { reviewDailyCap, dailyGoal }: XpLogRules,
): XpLogFold {
  const all = [...records];
  const marker = latestMarker(all);
  const counts = (record: XpRecord) => marker === undefined || record.at > marker.at;
  const wordGoals = all
    .flatMap(([, record]) => (record.kind === 'word-goal' ? [record] : []))
    .sort((one, other) =>
      one.date === other.date ? one.at.localeCompare(other.at) : one.date.localeCompare(other.date),
    );

  function goalSetOn(date: string, at?: string): DailyGoal | null | undefined {
    let last: WordGoalRecord | undefined;
    for (const record of wordGoals) {
      if (record.date > date) break;
      if (record.date === date && at !== undefined && record.at > at) break;
      last = record;
    }
    return last?.goal;
  }
  const goalOf = (date: string, at?: string) =>
    dailyGoal ? (goalSetOn(date, at) ?? undefined) : undefined;

  const byDateAndInstant = (one: { date: string; at: string }, other: typeof one) =>
    one.date === other.date ? one.at.localeCompare(other.at) : one.date.localeCompare(other.date);
  const weekGoals = all
    .flatMap(([, record]) => (record.kind === 'week-goal' ? [record] : []))
    .sort(byDateAndInstant);
  /** The last of the goal records on or before the date, or its instant `at`. */
  function lastOf<T extends { date: string; at: string }>(
    goals: readonly T[],
    date: string,
    at?: string,
  ): T | undefined {
    let last: T | undefined;
    for (const record of goals) {
      if (record.date > date) break;
      if (record.date === date && at !== undefined && record.at > at) break;
      last = record;
    }
    return last;
  }
  function weekGoalOf(date: string, at?: string): DailyGoal | undefined {
    if (!dailyGoal) return undefined;
    const week: WeekGoalRecord | undefined = lastOf(weekGoals, date, at);
    if (week === undefined) return undefined;
    const word = lastOf(wordGoals, date, at);
    // A week goal is written with a `word-goal` of none at its instant: a tie is the week's.
    return word === undefined || byDateAndInstant(word, week) <= 0 ? week.goal : undefined;
  }

  /** How many of the instants, in order, are at or before `instant`. */
  function countUpTo(instants: readonly string[], instant: string): number {
    let low = 0;
    let high = instants.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if ((instants[middle] ?? '') <= instant) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  /** The instants of a local date at which its Daily Goal may change: those of its goal records. */
  const goalChanges = new Map<string, string[]>();
  for (const { date, at } of [...wordGoals, ...weekGoals]) {
    const ofDay = goalChanges.get(date);
    if (ofDay === undefined) goalChanges.set(date, [at]);
    else ofDay.push(at);
  }

  function counter(): XpCounter {
    const reviewXp = new Map<string, number>();
    const seenWords = new Map<string, number>();
    /** The instants of the Seen-Word records counted on each local date, in order. */
    const seenAt = new Map<string, string[]>();

    /**
     * The Seen-Word records a local date counts: the most its records up to
     * an instant came to under the Daily Goal in force at that instant, at any
     * instant of the day. So a goal lowered, or a move from a Weekly to a
     * Daily Goal, takes back nothing earned before it, a goal raised counts
     * the records it makes room for, and none counts past the highest goal.
     * It reads only the instants, so it is the same in any order kept. A day
     * with one goal throughout, as nearly every day is, needs no look at them.
     */
    function seenWordsCounted(date: string, instants: readonly string[]): number {
      const changes = goalChanges.get(date);
      if (changes === undefined) return Math.min(instants.length, dayGoalOf(date));
      let most = 0;
      for (const instant of [...instants, ...changes]) {
        most = Math.max(most, Math.min(countUpTo(instants, instant), goalAt(date, instant)));
      }
      return most;
    }
    const dayGoals = new Map<string, number>();
    /** The Daily Goal of a date on which none was set, none counting as no cap. */
    function dayGoalOf(date: string): number {
      let goal = dayGoals.get(date);
      if (goal === undefined) {
        goal = goalOf(date) ?? Infinity;
        dayGoals.set(date, goal);
      }
      return goal;
    }
    const goalsAt = new Map<string, number>();
    /** The Daily Goal in force at the instant of the date, none counting as no cap. */
    function goalAt(date: string, instant: string): number {
      const key = `${date} ${instant}`;
      let goal = goalsAt.get(key);
      if (goal === undefined) {
        goal = goalOf(date, instant) ?? Infinity;
        goalsAt.set(key, goal);
      }
      return goal;
    }

    return {
      count: ({ source, date, at, amount }) => {
        if (source === 'seen-word') {
          const instants = seenAt.get(date) ?? [];
          instants.splice(countUpTo(instants, at), 0, at);
          seenAt.set(date, instants);
          const before = seenWords.get(date) ?? 0;
          const counted = seenWordsCounted(date, instants);
          seenWords.set(date, counted);
          return (counted - before) * amount;
        }
        if (source !== 'review-answer') return amount;
        const before = reviewXp.get(date) ?? 0;
        const counted = Math.max(0, Math.min(amount, reviewDailyCap - before));
        reviewXp.set(date, before + counted);
        return counted;
      },
      reviewXpOf: (date) => reviewXp.get(date) ?? 0,
      seenWordsOf: (date) => seenWords.get(date) ?? 0,
    };
  }

  let total = 0;
  let finished = 0;
  let right = 0;
  const byDate = new Map<string, number>();
  /** The XP of each date earned while no goal was in force, which makes an Active Day at 5. */
  const ungoaled = new Map<string, number>();
  const active = new Set<string>();
  const met = new Set<string>();
  const frozen = new Set<string>();
  const returned = new Set<string>();
  const started = new Map<string, { days: number; at: string }>();
  /** The day each Break ended early and the start it ended, by the local date it starts on. */
  const ended = new Map<string, { date: string; startedAt: string }>();
  const solves = new Map<string, number | undefined>();
  const { count, reviewXpOf, seenWordsOf } = counter();
  const goalsFor = new Map<string, DailyGoal | undefined>();
  const goalFor = (date: string) => {
    if (!goalsFor.has(date)) goalsFor.set(date, goalOf(date));
    return goalsFor.get(date);
  };
  const wins = new Set<string>();
  const rightByMode = new Map<string, number>();
  const flawless = new Set<string>();
  /** The instant and the id of each Game answer, in the order of `answers`. */
  const answered: Pick<KeptRecord, 'at' | 'id'>[] = [];
  const answers: { mode: string; right: boolean }[] = [];
  const rightRarities = new Set<number>();
  const crosswords = new Set<string>();
  const badges = new Map<string, string>();
  const opened = new Set<string>();
  const ofDate = new Map<string, KeptRecord[]>();
  const xpGoals: XpGoalRecord[] = [];

  function answer(at: string, id: string, mode: string, isRight: boolean): void {
    const index = placeOf(answered, { at, id });
    answered.splice(index, 0, { at, id });
    answers.splice(index, 0, { mode, right: isRight });
  }

  function add(id: string, record: XpRecord): void {
    if (!counts(record)) return;
    const kept = { at: record.at, id, record };
    const ofDay = ofDate.get(record.date);
    if (ofDay === undefined) ofDate.set(record.date, [kept]);
    else ofDay.splice(placeOf(ofDay, kept), 0, kept);
    switch (record.kind) {
      case 'wrong-answer':
        answer(record.at, id, record.mode, false);
        break;
      case 'badge':
        badges.set(record.badge, record.date);
        break;
      case 'freeze':
        frozen.add(record.date);
        if (isStreakReturnId(id)) returned.add(record.date);
        break;
      case 'break': {
        const before = started.get(record.date);
        started.set(record.date, {
          days: Math.max(before?.days ?? 0, record.days),
          at: before === undefined || record.at > before.at ? record.at : before.at,
        });
        break;
      }
      case 'break-end': {
        const before = ended.get(record.start);
        if (
          before === undefined ||
          record.startedAt > before.startedAt ||
          (record.startedAt === before.startedAt && record.date < before.date)
        ) {
          ended.set(record.start, { date: record.date, startedAt: record.startedAt });
        }
        break;
      }
      case 'daily-goal':
        xpGoals.push(record);
        break;
      case 'word-goal':
      case 'week-goal':
      case 'reset':
        break;
      case 'goal-met':
        // A day met stays met whatever goal is set later, «Без цілі» included.
        active.add(record.date);
        met.add(record.date);
        break;
      case 'badge-opened':
        opened.add(record.badge);
        break;
      case 'xp': {
        switch (record.source) {
          case 'game-finished': {
            finished += 1;
            const { mode, right: rightOf, played, won } = record;
            if (mode === undefined || won === false) break;
            wins.add(mode);
            if (played !== undefined && played > 0 && rightOf === played) flawless.add(mode);
            break;
          }
          case 'game-round': {
            right += 1;
            const { mode, rarity } = record;
            if (mode !== undefined) {
              rightByMode.set(mode, (rightByMode.get(mode) ?? 0) + 1);
              answer(record.at, id, mode, true);
            }
            if (rarity !== undefined) rightRarities.add(rarity);
            break;
          }
          case 'daily-crossword': {
            const date = crosswordDateOf(id) ?? record.date;
            crosswords.add(date);
            solves.set(date, record.solveSeconds);
            break;
          }
          default:
            break;
        }
        const amount = count(record);
        total += amount;
        const xp = (byDate.get(record.date) ?? 0) + amount;
        byDate.set(record.date, xp);
        // A day with a goal is active once met: its `goal-met` record says so.
        // A day that reached 5 XP before its goal was set stays active.
        if (goalFor(record.date) === undefined) {
          if (xp >= ACTIVE_DAY_XP) active.add(record.date);
        } else if (goalOf(record.date, record.at) === undefined) {
          const free = (ungoaled.get(record.date) ?? 0) + amount;
          ungoaled.set(record.date, free);
          if (free >= ACTIVE_DAY_XP) active.add(record.date);
        }
      }
    }
  }

  for (const [id, record] of all) add(id, record);

  /**
   * Whether the local date was an Active Day before the instant `at`, from
   * its records before it: its goal met, or 5 XP earned while no goal was in
   * force. A record at the same instant may have come after, so it is left out.
   */
  function activeBefore(date: string, at: string): boolean {
    const goalLater = goalFor(date) !== undefined;
    let xp = 0;
    for (const { record } of ofDate.get(date) ?? []) {
      if (record.at >= at) break;
      if (record.kind === 'goal-met') return true;
      if (record.kind !== 'xp' || (goalLater && goalOf(date, record.at) !== undefined)) continue;
      xp += record.amount;
      if (xp >= ACTIVE_DAY_XP) return true;
    }
    return false;
  }

  /**
   * The Breaks as they pause the Streak: one that started on an Active Day
   * pauses its days from the day after, so the days chosen are the days
   * paused; an early end stops the pause the day before it.
   */
  function pausedOf(): Map<string, number> {
    const paused = new Map<string, number>();
    for (const [start, { days, at }] of started) {
      const startNumber = dayNumber(parseLocalDate(start));
      const shift = activeBefore(start, at) ? 1 : 0;
      const first = startNumber + shift;
      const end = ended.get(start);
      const stop =
        end === undefined || end.startedAt < at
          ? first + days
          : Math.min(first + days, dayNumber(parseLocalDate(end.date)));
      if (stop > first)
        paused.set(dateKeyOf(localDateAfter(parseLocalDate(start), shift)), stop - first);
    }
    return paused;
  }

  return {
    marker,
    wordGoals,
    goalSetOn,
    goalOf,
    weekGoalOf,
    counts,
    counter,
    add,
    get total() {
      return total;
    },
    get finished() {
      return finished;
    },
    get right() {
      return right;
    },
    byDate,
    active,
    met,
    frozen,
    returned,
    started,
    get breaks() {
      return breaksOf(started, ended);
    },
    get paused() {
      return pausedOf();
    },
    solves,
    milestones: { wins, rightByMode, flawless, answers, rightRarities, crosswords, badges, opened },
    ofDate,
    xpGoals,
    reviewXpOf,
    seenWordsOf,
  };
}

/**
 * The Active Days: those the fold of the XP log makes, and those kept as
 * records of their own (from before 1.0) after the date of the latest reset
 * marker: a day recorded on or before it counts no more.
 */
export function activeDaysOf(
  recorded: Iterable<string>,
  { marker, active }: Pick<XpLogFold, 'marker' | 'active'>,
): Set<string> {
  const days = new Set([...recorded].filter((date) => marker === undefined || date > marker.date));
  for (const date of active) days.add(date);
  return days;
}
