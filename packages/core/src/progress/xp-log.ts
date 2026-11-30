import type { DailyGoal, XpTable } from '@slovo/contracts';

import { createSubscribers } from '../in-turn';
import { dayNumber, parseLocalDate, todayBounds, todayKey } from '../local-date';
import type { Clock, Random } from '../ports';
import type { Analytics } from '../analytics/analytics';
import type { Edition } from '../edition/edition';
import type { EntryRows } from '../entries/entry-row';
import type { History, HistoryEntry, Seen } from '../saved/history';
import type { CrosswordSolve } from '../game/crossword-ports';
import type { XpAction, XpAward } from '../game/game-xp';
import type { LocalDate } from '../local-date';
import type { Subject } from '../subject';
import { NOTHING_STAGED, type StagedPiece } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import type { XpRecord } from './records';
import { userStateRecords } from '../user-state-schema';
import { levelOf, type LevelState } from './levels';
import { ACTIVE_DAY_XP } from './streak';
import { readXpLog } from './xp-days';
import { xpEntryOf } from './xp-entry';

const { xpLog: xpRecords } = userStateRecords;

/** The Daily Goal of a local day and whether the day met it. */
export interface DailyGoalState {
  /**
   * The Words to See on the day: the last goal set on or before it. A past
   * day before any goal in Words holds the goal in XP of ADR 0066 instead.
   */
  readonly goal: DailyGoal;
  /** Whether the day's Words Seen reached the goal in force at some moment of the day: a day met stays met. */
  readonly met: boolean;
}

/** Today's Daily Goal, with the Words Seen today. */
export interface TodaysDailyGoal extends DailyGoalState {
  /** The Words Seen today, in the clock's time zone. */
  readonly seen: number;
}

/** One local day as the XP log derives it. */
export interface XpDay {
  /** The XP earned on the day. */
  readonly xp: number;
  /** The day's Daily Goal; `null` before the reader set one, or while the Daily Goal is off. */
  readonly dailyGoal: DailyGoalState | null;
}

/** What the XP log hands over: the XP derived from its records, never stored. */
export interface XpLogState {
  /** All XP ever earned in this Edition. */
  readonly total: number;
  /** The XP earned today, in the clock's time zone. */
  readonly today: number;
  /** The Level the total reaches, while the Edition's `levels` Feature Switch is on (ADR 0066). */
  readonly level: LevelState | undefined;
  /** Today's Daily Goal and whether it is met; `null` before the reader set one, or while the Daily Goal is off. */
  readonly dailyGoal: TodaysDailyGoal | null;
}

/** What the XP log holds by local date `YYYY-MM-DD`, for the Active Days and the Streak. */
export interface XpLogDays {
  /** The local date the log was last derived for as today: the date of `state`'s today, till the day change reaches it. */
  readonly date: string;
  /** The XP earned on each local date that has any. */
  readonly byDate: ReadonlyMap<string, number>;
  /**
   * The Active Days the log makes: a day with a Daily Goal once
   * it is met, a day without one with at least 5 XP.
   */
  readonly active: ReadonlySet<string>;
  /** The missed local dates a consumed Streak freeze covers. */
  readonly frozen: ReadonlySet<string>;
  /**
   * The Breaks: the days each covers by the local date it starts on, cut at
   * the day a Break ended early; a Break ended on its first day
   * covers none and is left out.
   */
  readonly breaks: ReadonlyMap<string, number>;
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
 * What a change of the XP log came from: the reader setting the Daily Goal
 * (`daily-goal-set`), which may make today an Active Day but is no learning
 * action, or anything else (`other`).
 */
export type XpLogChange = 'daily-goal-set' | 'progress-reset' | 'other';

/** The latest reset marker of a Progress reset: the fold counts only the records after its instant. */
export interface ResetMarker {
  readonly id: string;
  readonly date: string;
  readonly at: string;
}

export type { CrosswordSolve };

/**
 * The XP log (ADR 0066): an append-only log of the XP each learning action
 * earned and of the Daily Goals set, kept per Edition, which the total,
 * today's XP and each day's goal state are derived from.
 * The amounts and the Review cap come from the Edition's XP table; the log
 * syncs as a union by record id, so two devices agree and no record doubles.
 * The Daily Crossword of a date earns once, Review answers count up to
 * the cap a day, and a Word Seen for the first time earns once, up to the
 * day's Daily Goal, however many devices' records merge.
 */
export interface XpLog {
  /** The XP as it stands, in memory for the session. */
  readonly state: XpLogState;
  /** The XP and the freezes by local date, in memory for the session. */
  readonly days: XpLogDays;
  /** The record the action appends, for another write; empty when it earns nothing. */
  award(action: XpAction): XpAward;
  /**
   * The freeze-consumed records that cover the missed local dates, for another
   * write. A date has one such record by its id, so two devices that cover the
   * same day merge into one.
   */
  freeze(dates: readonly string[]): StagedPiece;
  /**
   * The Break-started record of a Break of `days` from today, for another
   * write. A date has one such record by its id, so two devices that start a
   * Break on the same day merge into one.
   */
  startBreak(days: number): StagedPiece;
  /**
   * The record that ends the Break starting on `start` today, for another
   * write: the Break covers the days before today only. A Break has
   * one such record by its id; of two from two devices the earlier day holds.
   */
  endBreak(start: string): StagedPiece;
  /** What the Badges are evaluated against, in memory for the session. */
  readonly milestones: XpLogMilestones;
  /**
   * The Badge-earned records of the Badges, for another write. A Badge has one
   * such record by its id, so two devices that earn it merge into one, and an
   * earned Badge is never earned again or removed.
   */
  earn(badges: readonly string[]): StagedPiece;
  /** The record of a Game Round answered wrong in `mode`, for another write; it earns no XP. */
  answeredWrong(mode: string): StagedPiece;
  /**
   * The Badge-opened record of a Badge, for another write. A Badge
   * has one such record by its id, so two devices that open it merge into one.
   */
  open(badge: string): StagedPiece;
  /** The local date (`YYYY-MM-DD`) the total XP first reached `total`, if it has. */
  reachedOn(total: number): string | undefined;
  /**
   * The Daily Crossword solve of a local date `YYYY-MM-DD`, if it is solved:
   * its Solve time in seconds, if one was kept, and whether the Crossword
   * Hint was used. A solve recorded before them reads as no time and no
   * hint.
   */
  crosswordSolveOn(date: string): CrosswordSolve | undefined;
  /**
   * An Entry becoming Seen, for the write that keeps its Seen mark and its
   * History entry: the Seen-Word XP of a Word Seen for the first time, up to
   * the day's Daily Goal, and today's goal met once the Words Seen reach it.
   * No state keeps the Entry Seen without them.
   */
  seen(seen: Pick<Seen, 'entryId' | 'seenAt'>): Promise<StagedPiece>;
  /**
   * Calls `listener` after each change of the XP, with what it came from, and
   * once for each Entry that became Seen. Returns the call that stops it.
   */
  subscribe(listener: (change: XpLogChange) => void): () => void;
  /** The XP and the Daily Goal of a local date `YYYY-MM-DD`: a past day keeps the goal it had. */
  dayOf(date: string): XpDay;
  /**
   * Sets the Daily Goal from today on, or turns it off with `null` («Без
   * цілі»): today's goal changes, a day already met stays met, and the
   * earlier days keep theirs. The Words Seen today while no goal was in force
   * earn their Seen-Word XP with it, up to the goal (ADR 0202). Nothing while
   * the Daily Goal is off.
   */
  setDailyGoal(goal: DailyGoal | null): Promise<void>;
  /**
   * Whether the reader ever chose a Daily Goal, «Без цілі» included: a
   * `word-goal` record is in the log, whatever its date (ADR 0202).
   */
  readonly dailyGoalChosen: boolean;
  /**
   * Calls `listener` once when a learning action makes today's Daily Goal
   * met: the celebration's trigger. A goal set to what today has already met
   * calls nothing. Returns the call that stops it.
   */
  subscribeGoalMet(listener: () => void): () => void;
  /**
   * Calls `listener` once when a learning action reaches a new Level, with
   * the Level reached: the celebration's trigger. A log opened over a Level
   * already reached, as after a sync, calls nothing. Returns the call that
   * stops it.
   */
  onLevelReached(listener: (level: LevelState) => void): () => void;
  /** The latest reset marker, after which every progress value counts; none before the first Progress reset. */
  readonly resetMarker: ResetMarker | undefined;
  /**
   * The Progress reset: writes a reset marker and the Daily Goal in
   * force after it, so every progress value counts from zero and the goal
   * stays. Nothing with the `progressReset` switch off.
   */
  reset(): Promise<void>;
}

/** The award of an action that earns nothing: no change to write, nothing to make in memory. */
type WordGoalRecord = Extract<XpRecord, { kind: 'word-goal' }>;
type XpGoalRecord = Extract<XpRecord, { kind: 'daily-goal' }>;

/** A record kept in the log, with its id and its instant. */
interface Kept {
  readonly at: string;
  readonly id: string;
  readonly record: XpRecord;
}

/**
 * Where `item` goes in `inOrder`, a list by instant and then by id, so the
 * records at one instant read the same on every device: after every item
 * not after it.
 */
function placeOf(
  inOrder: readonly Pick<Kept, 'at' | 'id'>[],
  item: Pick<Kept, 'at' | 'id'>,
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

const NOTHING_EARNED: XpAward = { ...NOTHING_STAGED, amount: 0 };

/**
 * The XP an action earns by the Edition's XP table, with the Review XP
 * already earned today, which the table's daily cap bounds.
 */
function amountOf(table: XpTable, action: XpAction, reviewToday: number): number {
  switch (action.source) {
    case 'game-round':
      return table.round;
    case 'game-finished':
      return action.played > 0 && action.right / action.played >= table.finishedGameShare
        ? table.finishedGame
        : 0;
    case 'game-best':
      return table.bestResult;
    case 'daily-crossword':
      return table.dailyCrossword;
    case 'review-answer':
      return Math.max(0, Math.min(table.reviewAnswer, table.reviewDailyCap - reviewToday));
    case 'quick-question':
      return table.quickQuestion;
  }
}

/** The id of the Daily Crossword's record of a date: one solve a day. */
const crosswordIdOf = (date: string) => `daily-crossword-${date}`;

/**
 * The date of the Daily Crossword a record's id names. A crossword opened
 * before midnight and solved after is still its own date's, while its XP is
 * the day's it was earned on, so the run of crosswords reads the id and not
 * the record's date.
 */
const crosswordDateOf = (id: string): string | undefined =>
  /^daily-crossword-(\d{4}-\d{2}-\d{2})$/.exec(id)?.[1];

/**
 * The id of the action's record. The Daily Crossword of a date has one, and
 * so has the Review answer of an Entry on `today`, so a second award is
 * refused, after a restart too, and two devices' awards merge into one
 * record; any other action's id is new, made by `newId`. The Review answer's
 * is `scoped`, so the answer earns again after a Progress reset the same day.
 * The Daily Crossword's is not: a reset leaves the crossword solved, and it
 * stays one solve a day.
 */
function fixedIdOf(
  action: XpAction,
  today: string,
  scoped: (id: string) => string,
): string | undefined {
  if (action.source === 'daily-crossword') return crosswordIdOf(action.date);
  if (action.source === 'review-answer') return scoped(`review-answer-${today}-${action.entryId}`);
  return undefined;
}

/** Opens the XP log over the user state, for the Core composition. */
export async function openXpLog({
  edition,
  userState,
  clock,
  random,
  dayTurned,
  analytics,
  history,
  rows,
  isFirstCycle,
}: {
  edition: Pick<Edition, 'isFeatureEnabled' | 'xp' | 'levels'>;
  userState: Pick<UserState, 'list' | 'write'>;
  /** The Entries Seen, whose Words today count toward the Daily Goal. */
  history: Pick<History, 'list' | 'cleared'>;
  /** The Entry rows, which tell whether an Entry becoming Seen is a Word. */
  rows: Pick<EntryRows, 'row'>;
  /** Whether a Word Seen now may be Seen for the first time: only in the first Cycle. */
  isFirstCycle: () => boolean;
  clock: Clock;
  random: Random;
  dayTurned: Pick<Subject<LocalDate>, 'subscribe'>;
  /** Where the Level's and the Daily Goal's events go (ADR 0068). */
  analytics: Pick<Analytics, 'track'>;
}): Promise<XpLog> {
  const on = edition.isFeatureEnabled('xpLog');
  const levelsOn = edition.isFeatureEnabled('levels');
  const goalOn = edition.isFeatureEnabled('dailyGoal');
  const seenWordOn = edition.isFeatureEnabled('seenWordXp');
  const kept = on ? await readXpLog(userState) : undefined;
  const records = new Map<string, XpRecord>(kept?.records);
  // The days past 30 fold into XP days (ADR 0205); a fold that fails is the next launch's.
  const toFold = kept?.foldChanges(todayKey(clock)) ?? new Map<string, string | undefined>();
  if (toFold.size > 0) await userState.write(toFold).catch(() => undefined);
  /** The latest reset marker by instant, then by id, so every device picks the same one. */
  function latestMarker(): ResetMarker | undefined {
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
  let marker = latestMarker();
  /** Whether a record counts: it comes after the latest reset marker, or there is none. */
  const counts = (record: XpRecord) => marker === undefined || record.at > marker.at;
  /**
   * The id of a record kept once per Badge, per day or per date range, made
   * anew after each reset marker, so a Badge is earned again and a day is met
   * again after a Progress reset.
   */
  const scoped = (id: string) => (marker === undefined ? id : `${id}~${marker.id}`);
  /** The `word-goal` records by date and instant, so a goal is looked up among them and not in the whole log; made anew after one is added. */
  let wordGoals: WordGoalRecord[] | undefined;
  function wordGoalsInOrder(): readonly WordGoalRecord[] {
    wordGoals ??= [...records.values()]
      .filter((record): record is WordGoalRecord => record.kind === 'word-goal')
      .sort((one, other) =>
        one.date === other.date
          ? one.at.localeCompare(other.at)
          : one.date.localeCompare(other.date),
      );
    return wordGoals;
  }
  /**
   * Keeps a record in the log and folds it into what the log derives. A goal
   * in Words changes what the records after it count, and a record under an
   * id already kept takes another's place, so either folds the log anew.
   */
  function keep(id: string, record: XpRecord): void {
    const anew = records.has(id) || record.kind === 'word-goal' || record.kind === 'reset';
    records.set(id, record);
    if (!anew) {
      if (counts(record)) folded.add(id, record);
      return;
    }
    wordGoals = undefined;
    marker = latestMarker();
    folded = foldAll();
  }
  const subscribers = createSubscribers<XpLogChange>();
  const goalMetSubscribers = createSubscribers();
  const levelReachedSubscribers = createSubscribers<LevelState>();
  /** Tells the records of one session apart when the clock and the random source stand still. */
  let sequence = 0;

  /**
   * Counts records in turn: Review XP up to the daily cap of its date, and
   * the Seen-Word records up to the Daily Goal in Words of its date, also as
   * two devices' logs merge. `reviewXpOf` is the Review XP counted on a date
   * so far, `seenWordsOf` the Seen-Word records, `goalFor` the goal in
   * force on a date, looked up once.
   */
  function counter() {
    const reviewXp = new Map<string, number>();
    const seenWords = new Map<string, number>();
    const goals = new Map<string, DailyGoal | undefined>();
    function goalFor(date: string): DailyGoal | undefined {
      if (!goals.has(date)) goals.set(date, goalOf(date));
      return goals.get(date);
    }
    return {
      count: ({ source, date, amount }: Extract<XpRecord, { kind: 'xp' }>): number => {
        if (source === 'seen-word') {
          const before = seenWords.get(date) ?? 0;
          if (before >= (goalFor(date) ?? Infinity)) return 0;
          seenWords.set(date, before + 1);
          return amount;
        }
        if (source !== 'review-answer') return amount;
        const before = reviewXp.get(date) ?? 0;
        const counted = Math.max(0, Math.min(amount, edition.xp.reviewDailyCap - before));
        reviewXp.set(date, before + counted);
        return counted;
      },
      reviewXpOf: (date: string) => reviewXp.get(date) ?? 0,
      seenWordsOf: (date: string) => seenWords.get(date) ?? 0,
      goalFor,
    };
  }

  /**
   * The goal in force on a local date: the last `word-goal` set on or before
   * it, unless that one turned it off. With `at`, the goal in force at that
   * instant of the day: a goal set later that day is not in force yet.
   */
  function goalOf(date: string, at?: string): DailyGoal | undefined {
    if (!goalOn) return undefined;
    let last: WordGoalRecord | undefined;
    for (const record of wordGoalsInOrder()) {
      if (record.date > date) break;
      if (record.date === date && at !== undefined && record.at > at) break;
      last = record;
    }
    return last?.goal ?? undefined;
  }

  const metId = (date: string) => scoped(`goal-met-${date}`);

  function dailyGoalOf(date: string): DailyGoalState | null {
    const goal = goalOf(date);
    return goal === undefined ? null : { goal, met: records.has(metId(date)) };
  }

  /** Whether a `word-goal` record, «Без цілі» included, was set on or before the local date. */
  const wordGoalSetBy = (date: string) => {
    const first = wordGoalsInOrder()[0];
    return first !== undefined && first.date <= date;
  };

  /**
   * A past day with no goal in Words but a goal in XP from before Words
   * counted: met, as it was then, once the day's XP reached the
   * goal in force at that moment, the last `daily-goal` set before the day
   * or that day. `undefined` without such a goal.
   */
  function xpGoalOf(
    date: string,
    ofDay: readonly Kept[],
    count: (record: Extract<XpRecord, { kind: 'xp' }>) => number,
  ): DailyGoalState | undefined {
    let before: XpGoalRecord | undefined;
    for (const record of folded.xpGoals) {
      if (
        record.date < date &&
        (before === undefined ||
          record.date > before.date ||
          (record.date === before.date && record.at > before.at))
      )
        before = record;
    }
    let goal = before?.goal;
    let xp = 0;
    let met = false;
    for (const { record } of ofDay) {
      if (record.kind === 'xp') xp += count(record);
      else if (record.kind === 'daily-goal') goal = record.goal;
      if (goal !== undefined && xp >= goal) met = true;
    }
    return goal === undefined ? undefined : { goal, met };
  }

  function dayOf(date: string): XpDay {
    const { count } = counter();
    const ofDay = folded.ofDate.get(date) ?? [];
    const dailyGoal =
      goalOn && date < todayKey(clock) && !wordGoalSetBy(date)
        ? (xpGoalOf(date, ofDay, counter().count) ?? null)
        : dailyGoalOf(date);
    let xp = 0;
    for (const { record } of ofDay) if (record.kind === 'xp') xp += count(record);
    return { xp, dailyGoal };
  }

  /**
   * The one rule of a Word Seen today, with today's bounds read once: an
   * Entry ahead of today, after the clock moved back, is not today's.
   */
  function wordSeenToday(): (entry: Pick<HistoryEntry, 'seenAt' | 'row'>) => boolean {
    const { start, end } = todayBounds(clock);
    return ({ seenAt, row }) => {
      const time = seenAt.getTime();
      return row.kind === 'word' && time >= start && time < end;
    };
  }

  /** The Words Seen today that History holds. */
  const wordsSeenToday = (): HistoryEntry[] => history.list.filter(wordSeenToday());

  /** The count of the Words Seen today, those a clear took out of History included. */
  const seenToday = (): number => history.cleared(todayKey(clock)).words + wordsSeenToday().length;

  /**
   * What the records come to, a record at a time: `add` folds one record in,
   * in the order the records were kept, so an append costs its own record
   * and not the log's length.
   */
  function fold() {
    let total = 0;
    const byDate = new Map<string, number>();
    /** The XP of each date earned while no goal was in force, which makes an Active Day at 5. */
    const ungoaled = new Map<string, number>();
    const active = new Set<string>();
    const frozen = new Set<string>();
    /** The length of each Break and when it was started last, by the local date it starts on. */
    const started = new Map<string, { days: number; at: string }>();
    /** The day each Break ended early and the start it ended, by the local date it starts on. */
    const ended = new Map<string, { date: string; startedAt: string }>();
    /** The Review and Seen-Word XP of each date, which count up to their caps even as two devices' logs merge. */
    const { count, reviewXpOf, seenWordsOf, goalFor } = counter();
    const wins = new Set<string>();
    const rightByMode = new Map<string, number>();
    const flawless = new Set<string>();
    /** The instant and the id of each Game answer, in the order of `answers`. */
    const answered: Pick<Kept, 'at' | 'id'>[] = [];
    const answers: { mode: string; right: boolean }[] = [];
    const rightRarities = new Set<number>();
    const crosswords = new Set<string>();
    const badges = new Map<string, string>();
    const opened = new Set<string>();
    const ofDate = new Map<string, Kept[]>();
    const xpGoals: XpGoalRecord[] = [];

    function answer(at: string, id: string, mode: string, right: boolean): void {
      const index = placeOf(answered, { at, id });
      answered.splice(index, 0, { at, id });
      answers.splice(index, 0, { mode, right });
    }

    function add(id: string, record: XpRecord): void {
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
          break;
        case 'goal-met':
          // A day met stays met whatever goal is set later, «Без цілі» included.
          active.add(record.date);
          break;
        case 'badge-opened':
          opened.add(record.badge);
          break;
        case 'xp': {
          switch (record.source) {
            case 'game-finished': {
              const { mode, right, played } = record;
              if (mode === undefined) break;
              wins.add(mode);
              if (played !== undefined && played > 0 && right === played) flawless.add(mode);
              break;
            }
            case 'game-round': {
              const { mode, rarity } = record;
              if (mode !== undefined) {
                rightByMode.set(mode, (rightByMode.get(mode) ?? 0) + 1);
                answer(record.at, id, mode, true);
              }
              if (rarity !== undefined) rightRarities.add(rarity);
              break;
            }
            case 'daily-crossword':
              crosswords.add(crosswordDateOf(id) ?? record.date);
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

    const milestones: XpLogMilestones = {
      wins,
      rightByMode,
      flawless,
      answers,
      rightRarities,
      crosswords,
      badges,
      opened,
    };
    return {
      add,
      get total() {
        return total;
      },
      reviewXpOf,
      seenWordsOf,
      byDate,
      active,
      frozen,
      started,
      get breaks() {
        return breaksOf(started, ended);
      },
      milestones,
      ofDate,
      xpGoals,
    };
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

  /** The fold of every record kept, in the order kept. */
  function foldAll(): ReturnType<typeof fold> {
    const all = fold();
    for (const [id, record] of records) if (counts(record)) all.add(id, record);
    return all;
  }
  let folded = foldAll();

  /** The log as of today, read off the fold. */
  function derive(): XpLogDays & {
    state: XpLogState;
    milestones: XpLogMilestones;
  } {
    const date = todayKey(clock);
    const { total, byDate, active, frozen, breaks, milestones } = folded;
    const { xp, dailyGoal } = dayOf(date);
    return {
      date,
      state: {
        total,
        today: xp,
        dailyGoal: dailyGoal === null ? null : { ...dailyGoal, seen: seenToday() },
        level: levelsOn ? levelOf(edition.levels, total) : undefined,
      },
      byDate,
      active,
      frozen,
      breaks,
      milestones,
    };
  }
  let derived = derive();

  function change(cause: XpLogChange = 'other'): void {
    const wasMet = derived.state.dailyGoal?.met === true;
    const previousDate = derived.date;
    const before = derived.state.level?.level;
    derived = derive();
    const { state } = derived;
    const reached =
      before !== undefined && state.level !== undefined && state.level.level > before
        ? state.level
        : undefined;
    if (reached !== undefined) {
      void analytics.track('levelReached', { level: reached.level }).catch(() => undefined);
    }
    subscribers.tell(cause);
    if (reached !== undefined) levelReachedSubscribers.tell(reached);
    if (state.dailyGoal?.met === true && !wasMet && derived.date === previousDate) {
      // Met by setting the goal, today is met but nothing celebrates.
      if (cause !== 'daily-goal-set') goalMetSubscribers.tell();
      void analytics.track('dailyGoalMet', { goal: state.dailyGoal.goal }).catch(() => undefined);
    }
  }

  function crosswordSolveOn(date: string): CrosswordSolve | undefined {
    const record = records.get(crosswordIdOf(date));
    if (record?.kind !== 'xp' || record.source !== 'daily-crossword') return undefined;
    return { solveSeconds: record.solveSeconds, hinted: record.hinted ?? false };
  }

  function reachedOn(total: number): string | undefined {
    let sum = 0;
    // Each record counts what `derive` counts it, so a Review answer past the cap reaches nothing.
    const { count } = counter();
    const inTime = [...records.values()].sort((a, b) => a.at.localeCompare(b.at));
    for (const record of inTime) {
      if (record.kind !== 'xp' || !counts(record)) continue;
      sum += count(record);
      if (sum >= total) return record.date;
    }
    return undefined;
  }

  /** An id no other device makes: the instant, a random part and this session's count. */
  function newId(at: Date): string {
    const randomPart = Math.floor(random.next() * 36 ** 8)
      .toString(36)
      .padStart(8, '0');
    sequence += 1;
    return `${at.getTime().toString(36)}-${randomPart}-${sequence.toString(36)}`;
  }

  function award(action: XpAction): XpAward {
    // One reading of the clock: the fixed id and the record name the local date of the record's instant.
    const at = clock.now();
    const today = todayKey({ now: () => at, timeZone: () => clock.timeZone() });
    const fixedId = fixedIdOf(action, today, scoped);
    if (!on || (fixedId !== undefined && records.has(fixedId))) return NOTHING_EARNED;
    // The Review XP of the record's own day, not of the day the log was last derived on.
    const amount = amountOf(edition.xp, action, folded.reviewXpOf(today));
    if (amount === 0) return NOTHING_EARNED;
    const id = fixedId ?? newId(at);
    const record = xpEntryOf({
      ...action,
      kind: 'xp',
      date: today,
      at: at.toISOString(),
      amount,
    });
    return {
      changes: xpRecords.record(id).change(record),
      amount,
      commit() {
        keep(id, record);
        change();
      },
    };
  }

  /** The append of several records at once: one write, one change told, and none for no record. */
  function appendAll(added: ReadonlyMap<string, XpRecord>): StagedPiece {
    return {
      changes: new Map(
        [...added].flatMap(([id, record]) => [...xpRecords.record(id).change(record)]),
      ),
      commit() {
        if (added.size === 0) return;
        for (const [id, record] of added) keep(id, record);
        change();
      },
    };
  }

  function freeze(dates: readonly string[]): StagedPiece {
    const at = clock.now().toISOString();
    return appendAll(
      new Map(dates.map((date) => [scoped(`freeze-${date}`), { kind: 'freeze', date, at }])),
    );
  }

  function earn(badges: readonly string[]): StagedPiece {
    const date = todayKey(clock);
    const at = clock.now().toISOString();
    return appendAll(
      new Map(
        badges.map((badge) => [scoped(`badge-${badge}`), { kind: 'badge', date, at, badge }]),
      ),
    );
  }

  function answeredWrong(mode: string): StagedPiece {
    if (!on) return NOTHING_EARNED;
    const at = clock.now();
    // No draw from `random`: a wrong answer leaves the Game's own draws as they were.
    sequence += 1;
    const id = `${at.getTime().toString(36)}-wrong-${sequence.toString(36)}`;
    const record: XpRecord = {
      kind: 'wrong-answer',
      date: todayKey(clock),
      at: at.toISOString(),
      mode,
    };
    return {
      changes: xpRecords.record(id).change(record),
      commit() {
        keep(id, record);
        change();
      },
    };
  }

  function open(badge: string): StagedPiece {
    const id = scoped(`badge-opened-${badge}`);
    const record: XpRecord = {
      kind: 'badge-opened',
      date: todayKey(clock),
      at: clock.now().toISOString(),
      badge,
    };
    return {
      changes: xpRecords.record(id).change(record),
      commit() {
        keep(id, record);
        change();
      },
    };
  }

  function startBreak(days: number): StagedPiece {
    const date = todayKey(clock);
    const id = scoped(`break-${date}`);
    const record: XpRecord = { kind: 'break', date, at: clock.now().toISOString(), days };
    return {
      changes: xpRecords.record(id).change(record),
      commit() {
        keep(id, record);
        change();
      },
    };
  }

  function endBreak(start: string): StagedPiece {
    const id = scoped(`break-end-${start}`);
    const record: XpRecord = {
      kind: 'break-end',
      date: todayKey(clock),
      at: clock.now().toISOString(),
      start,
      startedAt: folded.started.get(start)?.at ?? clock.now().toISOString(),
    };
    return {
      changes: xpRecords.record(id).change(record),
      commit() {
        keep(id, record);
        change();
      },
    };
  }

  /** The goal-met record of today, when the `seen` Words Seen today reach `goal` and today is not met yet. */
  function metToday(goal: DailyGoal | undefined, seen = seenToday()): Map<string, XpRecord> {
    const date = todayKey(clock);
    if (goal === undefined || records.has(metId(date)) || seen < goal) return new Map();
    return new Map([[metId(date), { kind: 'goal-met', date, at: clock.now().toISOString() }]]);
  }

  async function write(
    added: ReadonlyMap<string, XpRecord>,
    cause: XpLogChange = 'other',
  ): Promise<void> {
    await userState.write(
      new Map([...added].flatMap(([id, record]) => [...xpRecords.record(id).change(record)])),
    );
    for (const [id, record] of added) keep(id, record);
    change(cause);
  }

  async function reset(): Promise<void> {
    // Off while `xpLog` is (DEPENDS_ON).
    if (!edition.isFeatureEnabled('progressReset')) return;
    const at = clock.now();
    const date = todayKey(clock);
    const added = new Map<string, XpRecord>([
      [newId(at), { kind: 'reset', date, at: at.toISOString() }],
    ]);
    const inForce = wordGoalsInOrder().findLast((record) => record.date <= date);
    if (goalOn && inForce !== undefined)
      added.set(newId(at), { kind: 'word-goal', date, at: at.toISOString(), goal: inForce.goal });
    await write(added, 'progress-reset');
  }

  /** The Entries in History so far, also those cleared since: a Word among them is not Seen for the first time. */
  const inHistory = new Set(history.list.map(({ entryId }) => entryId));
  const seenWordId = (entryId: string) => `seen-word-${entryId}`;

  /**
   * The Seen-Word records of the Words Seen today, each Seen for the first
   * time: in the first Cycle, never earned on any device, while today's
   * Seen-Word records are fewer than `goal` in Words.
   */
  function seenWordXp(
    goal: DailyGoal | undefined,
    entryIds: readonly string[],
  ): Map<string, XpRecord> {
    const added = new Map<string, XpRecord>();
    if (!seenWordOn || goal === undefined || !isFirstCycle()) return added;
    const at = clock.now();
    const today = todayKey({ now: () => at, timeZone: () => clock.timeZone() });
    // Today's Seen-Word records, not those of the day the log was last derived on.
    let counted = folded.seenWordsOf(today);
    for (const entryId of entryIds) {
      if (records.has(seenWordId(entryId)) || counted >= goal) continue;
      counted += 1;
      added.set(seenWordId(entryId), {
        kind: 'xp',
        date: today,
        at: at.toISOString(),
        source: 'seen-word',
        amount: edition.xp.seenWord,
      });
    }
    return added;
  }

  async function seen({ entryId, seenAt }: Pick<Seen, 'entryId' | 'seenAt'>): Promise<StagedPiece> {
    const goal = goalOf(todayKey(clock));
    // Without a goal a Word earns nothing and meets nothing, so its row is not read.
    const row = goal === undefined ? undefined : await rows.row(entryId);
    const wordToday = row !== undefined && wordSeenToday()({ seenAt, row });
    // The Word may be in History already, Seen today in an earlier Cycle: it counts once.
    const others = wordsSeenToday().filter((entry) => entry.entryId !== entryId).length;
    const seenWith = history.cleared(todayKey(clock)).words + others + (wordToday ? 1 : 0);
    const added = new Map([
      ...seenWordXp(goal, wordToday && !inHistory.has(entryId) ? [entryId] : []),
      ...metToday(goal, seenWith),
    ]);
    return {
      changes: new Map(
        [...added].flatMap(([id, record]) => [...xpRecords.record(id).change(record)]),
      ),
      commit() {
        inHistory.add(entryId);
        for (const [id, record] of added) keep(id, record);
        // The Words Seen changed also when nothing was earned.
        change();
      },
    };
  }

  async function setDailyGoal(goal: DailyGoal | null): Promise<void> {
    if (!goalOn) return;
    const at = clock.now();
    const date = todayKey(clock);
    const record: XpRecord = { kind: 'word-goal', date, at: at.toISOString(), goal };
    // The Words Seen today while no goal was in force earn their XP with the goal (ADR 0202).
    const seenWithNoGoal = seenWordXp(
      goal ?? undefined,
      wordsSeenToday()
        .filter(({ seenAt }) => goalOf(date, seenAt.toISOString()) === undefined)
        .map(({ entryId }) => entryId),
    );
    await write(
      new Map([[newId(at), record], ...seenWithNoGoal, ...metToday(goal ?? undefined)]),
      'daily-goal-set',
    );
    await analytics.track('dailyGoalChanged', { goal }).catch(() => undefined);
  }

  dayTurned.subscribe(() => {
    change();
  });

  return {
    get state() {
      return derived.state;
    },
    get days() {
      return derived;
    },
    get milestones() {
      return derived.milestones;
    },
    award,
    seen,
    answeredWrong,
    earn,
    open,
    freeze,
    startBreak,
    endBreak,
    reachedOn,
    crosswordSolveOn,
    subscribe: subscribers.subscribe,
    dayOf,
    setDailyGoal,
    get dailyGoalChosen() {
      return wordGoalsInOrder().length > 0;
    },
    subscribeGoalMet: goalMetSubscribers.subscribe,
    onLevelReached: levelReachedSubscribers.subscribe,
    get resetMarker() {
      return marker;
    },
    reset,
  };
}
