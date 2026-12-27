import { fill } from '@slovo/contracts';

import type { Cycle } from '../feed/cycle';
import type { Edition } from '../edition/edition';
import type { Entries } from '../entries/entries';
import {
  dateKeyOf,
  dayNumber,
  compareTimesOfDay,
  formatTimeOfDay,
  localDateAfter,
  localTimeOf,
  parseLocalDate,
  parseTimeOfDay,
  todayDate,
  type LocalDate,
  type TimeOfDay,
  todayKey,
} from '../local-date';
import type {
  Clock,
  EveningMessage,
  NotificationPermission,
  NotificationSchedulerPort,
  PlannedNotification,
  PlannedSound,
  Random,
} from '../ports';
import {
  createReservedWords,
  slotId,
  type PlannedWord,
  type Slot,
  type StoredPlan,
} from '../feed/reserved-words';
import { renderStress } from '../entries/stress';
import { notificationBody } from './notification-text';
import type { OwnWord, OwnWords } from '../own-words/own-words';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import { readCountersShown } from '../settings/counters-shown';
import type { WordOfTheDay } from '../feed/word-of-the-day';
import type { ActiveDays } from '../progress/active-days';
import { deriveStreak } from '../progress/streak';
import type { WordsSeenToday } from '../progress/words-seen-today';
import type { XpLog } from '../progress/xp-log';

/** How many local days of Notification times the plan reaches, from the next time ahead. */
const PLAN_DAYS = 14;

/** The time the coming mornings' Words are Reserved at for the daily wallpaper while there is no Notification time. */
const MORNING_WITHOUT_TIME: TimeOfDay = parseTimeOfDay('00:00');

/**
 * How many notifications the device holds pending at once (iOS keeps the
 * first 64 and drops the rest): the plan never hands over more, the evening
 * Reminders and the farewell of the polite pause included, so more Word
 * notifications a day reach fewer days ahead.
 */
export const PENDING_NOTIFICATIONS_AT_MOST = 64;

/**
 * Where the Word of a notification comes from, «Які слова»: a Word new to
 * the reader (unseen in the Cycle), one of their Favorites, or one Due for
 * Review on the notification's day.
 */
export type WordSource = 'new' | 'favorite' | 'due';

/** Every Word source, in the order the screen lists them and a day takes turns over them. */
export const WORD_SOURCES: readonly WordSource[] = ['new', 'favorite', 'due'];

/** A day of the week, Monday 1 to Sunday 7. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Every day of the week, Monday first. */
export const WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/** The day of the week of a local date. */
export function weekdayOf(date: LocalDate): Weekday {
  // Day 0 of `dayNumber` is a Thursday.
  return (((((dayNumber(date) + 3) % 7) + 7) % 7) + 1) as Weekday;
}

/**
 * What the plan follows: the Word notifications' times of a day, in time
 * order, none while notifications are off; the days of the week they come
 * on; where their Words come from; and the time of the evening Reminder,
 * which comes every day, or none.
 */
export interface PlanSchedule {
  readonly wordTimes: readonly TimeOfDay[];
  readonly days: readonly Weekday[];
  readonly sources: readonly WordSource[];
  readonly reminder: TimeOfDay | undefined;
}

/** The schedule of nothing: no notification comes. */
export const NO_PLAN_SCHEDULE: PlanSchedule = {
  wordTimes: [],
  days: WEEKDAYS,
  sources: ['new'],
  reminder: undefined,
};

/**
 * What the plan needs from the shell: the device's notification scheduler,
 * and from the Edition's UI strings the mark that ends a cut body, the title
 * templates, each with `{word}`, and the farewell of the polite pause.
 */
export interface NotificationScheduling {
  readonly scheduler: NotificationSchedulerPort;
  readonly ellipsis: string;
  readonly titles: readonly string[];
  readonly farewell: string;
  /** The evening texts of the 1.0 plan. */
  readonly streakWarning: string;
  readonly goalNotMet: string;
  readonly noWordToday: string;
}

/** An Own Word may take the morning of every third local day, so Words keep the others. */
const OWN_WORD_EVERY = 3;
/** The fewest turns the Own Words go round in, so one alone comes once in 15 days. */
const OWN_WORD_TURNS = 5;

/**
 * The Own Word of a day's morning notification, or nothing on a Word's day.
 * It follows from the date alone, so planning again gives a day the same one.
 */
function ownWordOn(date: LocalDate, ownWords: readonly OwnWord[]): OwnWord | undefined {
  const day = dayNumber(date);
  if (day % OWN_WORD_EVERY !== 0) return undefined;
  return ownWords[(day / OWN_WORD_EVERY) % Math.max(ownWords.length, OWN_WORD_TURNS)];
}

/** The Streak below which the evening notification never warns of it. */
const STREAK_WARNING_AT = 7;

const { notificationTitles: titlesRecord } = userStateRecords;

/**
 * What the plan needs to know of the Edition: its id, which every
 * notification carries, its notification sound, if it has one, and the
 * effective values of the Feature Switches it follows, notifications, the
 * Word of the Day and the daily wallpaper, which it reads each time it plans.
 */
export interface PlanEdition extends Pick<Edition, 'id' | 'isFeatureEnabled'> {
  /** The file name of the Edition's own sound; without one, notifications play the system sound. */
  readonly notificationSound?: string | undefined;
}

/**
 * The notification the plan holds for the next morning: its Word, the body
 * of the Word's notification, and its time.
 */
export interface MorningNotification {
  readonly wordId: string;
  /** The primary Definition, cut as the notification cuts it. */
  readonly body: string;
  /** The earliest Notification time; nothing when no time is left. */
  readonly time: TimeOfDay | undefined;
}

/**
 * A time the reader just picked whose minute had not passed as they picked it:
 * it still comes on that `date`, at once when a plan made within that minute
 * or just past it no longer has it ahead.
 */
export interface DueTime {
  readonly kind: TimedSlot['kind'];
  /** The local date it was picked on. */
  readonly date: LocalDate;
  readonly time: TimeOfDay;
}

/** The schedule, the sound and the permission the plan follows. */
interface PlanSettings {
  readonly schedule: PlanSchedule;
  readonly sound: boolean;
  /** Whether the device lets the app notify, as the scheduler reported it. */
  readonly permission: NotificationPermission;
  /** The times the reader just picked, for the one plan their pick makes. */
  readonly due: readonly DueTime[];
}

/** Today's local date and the local time now, or `aheadMs` from now, both of one reading of the clock. */
function momentOf(clock: Clock, aheadMs = 0): { today: LocalDate; now: TimeOfDay } {
  const instant = new Date(clock.now().getTime() + aheadMs);
  const at: Clock = { now: () => instant, timeZone: () => clock.timeZone() };
  return { today: todayDate(at), now: localTimeOf(instant, at) };
}

/** A slot of the plan and what comes at it: a Word notification or the evening Reminder. */
interface TimedSlot {
  readonly slot: Slot;
  readonly kind: 'word' | 'evening';
  /** The local days from today to the slot's date. */
  readonly day: number;
}

/** The slots of one local date, in time order: its Word times while its day of the week is on, and the Reminder's. */
function slotsOfDay(schedule: PlanSchedule, date: LocalDate, day: number): TimedSlot[] {
  const words = schedule.days.includes(weekdayOf(date)) ? schedule.wordTimes : [];
  const timed: TimedSlot[] = words.map((time) => ({ slot: { date, time }, kind: 'word', day }));
  if (schedule.reminder !== undefined) {
    timed.push({ slot: { date, time: schedule.reminder }, kind: 'evening', day });
  }
  return timed.sort((one, other) => compareTimesOfDay(one.slot.time, other.slot.time));
}

/** Whether a slot is still ahead of `now`. A time due this minute has passed. */
const isAhead = ({ slot, day }: TimedSlot, now: TimeOfDay): boolean =>
  day > 0 || compareTimesOfDay(slot.time, now) > 0;

/** How long before its minute a picked time comes at once already: the device may be told of it too late. */
const AT_ONCE_BEFORE_MS = 1000;

/** How many minutes after its own a picked time comes no more: the onboarding's waits for the reader to answer iOS. */
const TOO_LATE_MINUTES = 60;

/** The slots of the times `due` that come at once: their minute has started, less than an hour ago, or is about to. */
function slotsAtOnce(schedule: PlanSchedule, clock: Clock, due: readonly DueTime[]): TimedSlot[] {
  const { today, now } = momentOf(clock, AT_ONCE_BEFORE_MS);
  return due.flatMap(({ kind, date, time }) => {
    const day = dayNumber(date) - dayNumber(today);
    const minutesLate = compareTimesOfDay(now, time) - day * 24 * 60;
    if (minutesLate < 0 || minutesLate >= TOO_LATE_MINUTES) return [];
    return slotsOfDay(schedule, date, day).filter(
      (timed) => timed.kind === kind && compareTimesOfDay(timed.slot.time, time) === 0,
    );
  });
}

/** What tells a slot from every other: its date, its time and what comes at it. */
const keyOf = ({ slot, kind }: TimedSlot) => `${slotId(slot)} ${kind}`;

/** The local days the slots are looked for over at most, so a schedule of one day a week still fills `PLAN_DAYS` days of times. */
const DAYS_LOOKED_AT = PLAN_DAYS * WEEKDAYS.length + 1;

/**
 * When each notification the plan covers comes, in time order: every time
 * from the next one still to come today, for `PLAN_DAYS` days' worth of the
 * Word times and of the Reminder's each.
 */
function slotsAhead(schedule: PlanSchedule, clock: Clock): TimedSlot[] {
  const { today, now } = momentOf(clock);
  const limit = { word: schedule.wordTimes.length * PLAN_DAYS, evening: PLAN_DAYS };
  const taken = { word: 0, evening: 0 };
  const slots: TimedSlot[] = [];
  for (let day = 0; day < DAYS_LOOKED_AT; day += 1) {
    for (const timed of slotsOfDay(schedule, localDateAfter(today, day), day)) {
      if (taken[timed.kind] < limit[timed.kind] && isAhead(timed, now)) {
        taken[timed.kind] += 1;
        slots.push(timed);
      }
    }
  }
  return slots;
}

/**
 * The slots of the polite pause: every time from the next one
 * still to come today to the last of the `PLAN_DAYS`th local day after today,
 * the last of which is the farewell. Every plan is made with the app open,
 * so today is the day of the last open.
 */
function slotsUntilPause(
  schedule: PlanSchedule,
  clock: Clock,
): { slots: TimedSlot[]; farewell: Slot | undefined } {
  const { today, now } = momentOf(clock);
  const slots: TimedSlot[] = [];
  for (let day = 0; day <= PLAN_DAYS; day += 1) {
    for (const timed of slotsOfDay(schedule, localDateAfter(today, day), day)) {
      if (isAhead(timed, now)) slots.push(timed);
    }
  }
  const farewell = slots.pop()?.slot;
  return { slots, farewell };
}

/**
 * A template drawn with `random` from `count`, never `previous`: the draw
 * lands among the others. With one template, that one.
 */
function drawTemplate(count: number, previous: number | undefined, random: Random): number {
  const others = previous === undefined || previous >= count || count < 2 ? count : count - 1;
  const drawn = Math.min(Math.floor(random.next() * others), others - 1);
  return others < count && drawn >= (previous ?? 0) ? drawn + 1 : drawn;
}

/** Whether a slot is this morning's: today at the earliest Notification time. */
function isMorningOf(earliest: TimeOfDay, clock: Clock): (slot: Slot) => boolean {
  const today = dayNumber(todayDate(clock));
  return ({ date, time }) => dayNumber(date) === today && compareTimesOfDay(time, earliest) === 0;
}

/** The plan of the Notification times on the device's scheduler, for the Notifications module. */
export interface NotificationPlanner {
  /** Whether the device lets the app notify. */
  permission(): Promise<NotificationPermission>;
  /** Asks the reader for permission to notify when they haven't been asked yet, and reports it. */
  askPermission(): Promise<NotificationPermission>;
  plan(settings: PlanSettings): Promise<void>;
  /** What the evening notifications of a plan made now would say: a change of it calls for a new plan. */
  eveningKey(schedule: PlanSchedule): Promise<string>;
  /** Whether a notification is planned with the Word. */
  isReserved(wordId: string): Promise<boolean>;
  /**
   * The next morning notification of a plan made now as if the device let
   * the app notify: the first at the earliest Word time, this morning's
   * while its time is ahead, else the next day's that is on. With no time
   * left, today's Word of the Day while it is unseen, with no time: the
   * morning a time added ahead today would bring. Nothing when the Cycle has
   * no Word for it.
   */
  nextMorning(schedule: PlanSchedule): Promise<MorningNotification | undefined>;
}

/**
 * The planner without a scheduler, as in tools and in tests of other
 * features: there is nobody to ask, so the permission stays not asked,
 * nothing is planned or Reserved, and there is no next morning.
 */
export const noNotificationPlanner: NotificationPlanner = {
  permission: () => Promise.resolve('not-asked'),
  askPermission: () => Promise.resolve('not-asked'),
  plan: () => Promise.resolve(),
  eveningKey: () => Promise.resolve(''),
  isReserved: () => Promise.resolve(false),
  nextMorning: () => Promise.resolve(undefined),
};

/** The Words the plan may take from the reader's own lists, read afresh at each plan. */
export interface PlanWordLists {
  /** The Entries in Favorites, newest first. */
  favorites(): readonly string[];
  /** The Entries the reader is learning, each with the local days to its next Review. */
  learning(): readonly { readonly entryId: string; readonly daysUntilReview: number }[];
}

/** No Favorites and nothing to Review, as in tests of other features. */
export const noPlanWordLists: PlanWordLists = { favorites: () => [], learning: () => [] };

/**
 * Makes the plan of the Notification times, for the Notifications module,
 * and hands it to the device's scheduler. The plan is a list of
 * floating local dates and times, each with one Word, and the user state
 * keeps it as the Reserved Words, one Word per notification.
 *
 * While the device doesn't let the app notify, the plan is empty and nothing
 * is Reserved. Otherwise each Word notification comes at each of the Word
 * times on each day of the week that is on, and gets an eligible Word, never
 * a Correction, and no Word twice. Where the Word comes from takes turns over
 * the Word sources that are on, in the order new, Favorites, Due: a new Word
 * is unseen in the Cycle; a Favorite is a Word in Favorites; a Due Word is
 * one due for Review on the notification's day. A source with no Word left
 * gives a new Word instead, so a notification never goes empty for it.
 *
 * With the `dailyWallpaper` Feature Switch on, the plan also Reserves a Word
 * for each coming morning no Word notification comes on, a day of the week
 * that is off or every day while no notifications come: the daily wallpaper
 * shows it and the Word of the Day takes it when the day comes.
 *
 * The earliest time of each
 * local day carries that day's Word of the Day, whatever the sources: today's is the Word of the
 * Day module's while it is unseen, and no other notification carries it; a
 * later day's is the Word the plan Reserves for that morning, which the Word
 * of the Day module takes when the day comes, before a plan is made on it,
 * so a new day keeps its morning Word even once its notification
 * has passed. Planning again keeps every
 * notification still ahead whose Word still comes from its source, unseen
 * for a new Word, and is not needed elsewhere, so the plan doesn't churn, and
 * gives the others the next unseen Words in the Cycle order after the
 * furthest Word planned before, so a notification that has passed unopened
 * doesn't bring its Word straight back. When the Cycle runs out of unseen
 * Words, the latest notifications stay empty; the plan never starts a new
 * Cycle. Every plan replaces what the device held before.
 *
 * The evening Reminder comes every day at its time, whatever the days of
 * the week, when it has something to say (the Streak warning or the Daily
 * Goal not met). The plan holds at most `PENDING_NOTIFICATIONS_AT_MOST`
 * notifications, the Reminders and the farewell included: the latest ones
 * past it are left out, so more Word times a day reach fewer days ahead.
 *
 * With the Feature Switch of notifications off the plan is empty, like while
 * the device doesn't allow notifications, and there is no next morning. With the Word of the Day's off no notification carries
 * it: the earliest time of a day is a notification like the others.
 *
 * With the `politePause` Feature Switch on, the plan reaches no further than
 * the 14th local day after the last open, and the last time of that day is
 * the Edition's farewell, with no title and no Word, so it Reserves none;
 * nothing comes after it until the next open plans again. Off,
 * the plan holds 14 days of times from the next one ahead.
 *
 * The plan is the active Edition's alone (ADR 0065): the composition opens
 * for that one Edition, so no other Edition plans, and every plan replaces
 * all the device held. Each notification carries the Edition's id.
 *
 * While the reader has Own Words shown in notifications, the morning of every
 * third day may carry one instead of a Word, and then Reserves none; its title
 * is the Own Word as written.
 *
 * Each notification of a Word is titled by one of the Edition's title templates with
 * its Word, the Lemma with its Stress; the body is the primary Definition.
 * A notification still ahead keeps its template unless the one before it now
 * has the same; any other is drawn with `random`, never the template of the
 * notification just before, the last that came included.
 *
 * `nextMorning` answers which morning notification a plan made now would
 * hold, also while the device doesn't let the app notify, and writes nothing.
 */
export function createNotificationPlanner({
  cycle,
  entries,
  ownWords,
  userState,
  clock,
  random,
  edition,
  wordOfTheDay,
  xpLog,
  activeDays,
  wordsToday,
  lists = noPlanWordLists,
  scheduling: { scheduler, ellipsis, titles, farewell, ...evening },
}: {
  cycle: Pick<Cycle, 'order' | 'unseen'>;
  entries: Pick<Entries, 'get' | 'getMany'>;
  ownWords: Pick<OwnWords, 'shownIn'>;
  userState: UserState;
  clock: Clock;
  random: Random;
  edition: PlanEdition;
  wordOfTheDay: Pick<WordOfTheDay, 'chosen'>;
  xpLog: Pick<XpLog, 'dayOf' | 'days'>;
  activeDays: Pick<ActiveDays, 'days'>;
  wordsToday: Pick<WordsSeenToday, 'count'>;
  lists?: PlanWordLists;
  scheduling: NotificationScheduling;
}): NotificationPlanner {
  const reservedWords = createReservedWords({ userState });
  /**
   * The slots brought at once, a moment before their minute at the earliest:
   * a plan made in that moment still has them ahead, and would bring them again.
   */
  const broughtAtOnce = new Set<string>();

  /** The Words the notifications without one take, in the order they take them. */
  function freshWords(planned: Iterable<string>, taken: ReadonlySet<string>): string[] {
    const place = new Map(cycle.order().words.map((id, index) => [id, index]));
    const furthest = Math.max(-1, ...Array.from(planned, (id) => place.get(id) ?? -1));
    const unseen = cycle.unseen().words.filter((id) => !taken.has(id));
    const after = (id: string) => (place.get(id) ?? -1) > furthest;
    return [...unseen.filter(after), ...unseen.filter((id) => !after(id))];
  }

  /**
   * The source of each Word slot: the morning of each day the Word of the
   * Day's, a new Word, while its Feature Switch is on; the others take
   * turns over the sources that are on, in time order.
   */
  function sourcesOf(slots: readonly TimedSlot[], sources: readonly WordSource[]): WordSource[] {
    const turns = WORD_SOURCES.filter((source) => sources.includes(source));
    const morningFirst = edition.isFeatureEnabled('wordOfTheDay');
    let turn = 0;
    return slots.map(({ slot }, index) => {
      const first =
        index === 0 || dayNumber(slots[index - 1]?.slot.date ?? slot.date) !== dayNumber(slot.date);
      if (morningFirst && first) return 'new';
      const source = turns[turn % turns.length] ?? 'new';
      turn += 1;
      return source;
    });
  }

  /**
   * The Word of each notification that gets one, given the stored plan and
   * the earliest Notification time.
   */
  function chooseWords(
    timed: readonly TimedSlot[],
    stored: StoredPlan,
    earliest: TimeOfDay | undefined,
    sources: readonly WordSource[],
  ): PlannedWord[] {
    const slots = timed.map(({ slot }) => slot);
    const eligible = new Set(cycle.order().words);
    const unseen = new Set(cycle.unseen().words);
    // Each source goes on after the Word it gave the latest notification, so its Words
    // come in turn and the one that came longest ago comes first.
    const favorites = afterLatest(
      lists.favorites().filter((id) => eligible.has(id)),
      (id) => id,
      stored,
    );
    const learning = afterLatest(
      lists.learning().filter(({ entryId }) => eligible.has(entryId)),
      ({ entryId }) => entryId,
      stored,
    );
    const sourceOf = sourcesOf(timed, sources);
    /** Whether a Word comes from the source on the slot's day. */
    const isOf = (source: WordSource, wordId: string, day: number) =>
      source === 'new'
        ? unseen.has(wordId)
        : source === 'favorite'
          ? favorites.includes(wordId)
          : learning.some(
              ({ entryId, daysUntilReview }) => entryId === wordId && daysUntilReview <= day,
            );
    const kept = new Map<Slot, string>();
    // Today's Word of the Day goes to this morning's notification or to none.
    const today = todaysWordOfTheDay();
    const keptWords = new Set<string>(today === undefined ? [] : [today]);
    const morning = earliest === undefined ? undefined : slots.find(isMorningOf(earliest, clock));
    if (morning !== undefined && today !== undefined && unseen.has(today)) kept.set(morning, today);
    timed.forEach(({ slot, day }, index) => {
      if (kept.has(slot)) return;
      const wordId = stored.wordAt(slot);
      if (
        wordId !== undefined &&
        isOf(sourceOf[index] ?? 'new', wordId, day) &&
        !keptWords.has(wordId)
      ) {
        kept.set(slot, wordId);
        keptWords.add(wordId);
      }
    });
    const fresh = freshWords(stored.words, keptWords);
    const taken = new Set(keptWords);
    /** The next Word of the source not taken yet, or the next new one when it has none. */
    function next(source: WordSource, day: number): string | undefined {
      const own =
        source === 'favorite'
          ? favorites.find((id) => !taken.has(id))
          : source === 'due'
            ? learning.find(
                ({ entryId, daysUntilReview }) => daysUntilReview <= day && !taken.has(entryId),
              )?.entryId
            : undefined;
      if (own !== undefined) return own;
      while (fresh.length > 0) {
        const wordId = fresh.shift();
        if (wordId !== undefined && !taken.has(wordId)) return wordId;
      }
      return undefined;
    }
    return timed.flatMap(({ slot, day }, index) => {
      const wordId = kept.get(slot) ?? next(sourceOf[index] ?? 'new', day);
      if (wordId === undefined) return [];
      taken.add(wordId);
      return [{ slot, wordId }];
    });
  }

  /**
   * The list turned to start after the item whose Word the stored plan gave its latest
   * notification, the items before it at the end; as it was when the plan holds none of them.
   */
  function afterLatest<Item>(
    list: readonly Item[],
    wordOf: (item: Item) => string,
    stored: StoredPlan,
  ): Item[] {
    const latest = stored.latestOf(new Set(list.map(wordOf)));
    const at = list.findIndex((item) => wordOf(item) === latest);
    return at === -1 ? [...list] : [...list.slice(at + 1), ...list.slice(0, at + 1)];
  }

  /** Today's Word of the Day, unless its Feature Switch is off and no notification carries it. */
  function todaysWordOfTheDay(): string | undefined {
    return edition.isFeatureEnabled('wordOfTheDay') ? wordOfTheDay.chosen()?.wordId : undefined;
  }

  /**
   * The title template of each planned notification, in time order, and
   * keeps them with the template of the last notification that came.
   */
  async function chooseTemplates(planned: readonly PlannedWord[]): Promise<number[]> {
    const stored = (await userState.read(titlesRecord)) ?? { planned: {} };
    const { today, now: time } = momentOf(clock);
    const now = slotId({ date: today, time });
    const cameLast = Object.keys(stored.planned).reduce<string | undefined>(
      (greatest, id) => (id <= now && (greatest === undefined || id > greatest) ? id : greatest),
      undefined,
    );
    const last = cameLast === undefined ? stored.last : stored.planned[cameLast];
    let previous = last;
    const templates = new Map<string, number>();
    for (const { slot } of planned) {
      const id = slotId(slot);
      const kept = stored.planned[id];
      previous =
        kept !== undefined && kept < titles.length && kept !== previous
          ? kept
          : drawTemplate(titles.length, previous, random);
      templates.set(id, previous);
    }
    const next = {
      ...(last === undefined ? {} : { last }),
      planned: Object.fromEntries(templates),
    };
    if (JSON.stringify(next) !== JSON.stringify(stored)) {
      await userState.write(titlesRecord.change(next));
    }
    return planned.map(({ slot }) => templates.get(slotId(slot)) ?? 0);
  }

  const notificationsOn = () => edition.isFeatureEnabled('notifications');

  /**
   * The Word slots, those with an Own Word, the evening slots and the
   * farewell's while the polite pause and the farewell are on, at most
   * `PENDING_NOTIFICATIONS_AT_MOST` of them in all: the latest past it are
   * left out. An Own Word takes the earliest Word time of its day alone. The
   * slots that come `now` are the first of them.
   */
  function slotsOf(
    schedule: PlanSchedule,
    now: readonly TimedSlot[] = [],
  ): {
    slots: TimedSlot[];
    own: { slot: Slot; word: OwnWord }[];
    evenings: Slot[];
    farewell: Slot | undefined;
  } {
    const [earliest] = schedule.wordTimes;
    if (earliest === undefined && schedule.reminder === undefined) {
      return { slots: [], own: [], evenings: [], farewell: undefined };
    }
    const paused = edition.isFeatureEnabled('politePause')
      ? slotsUntilPause(schedule, clock)
      : { slots: slotsAhead(schedule, clock), farewell: undefined };
    const farewellSlot = edition.isFeatureEnabled('notificationFarewell')
      ? paused.farewell
      : undefined;
    const within = [
      ...now,
      ...paused.slots.filter((timed) => !broughtAtOnce.has(keyOf(timed))),
    ].slice(0, PENDING_NOTIFICATIONS_AT_MOST - (farewellSlot === undefined ? 0 : 1));
    const wordSlots = within.filter(({ kind }) => kind === 'word');
    const shown = ownWords.shownIn('notifications');
    const own = wordSlots.flatMap(({ slot }) => {
      if (earliest === undefined || compareTimesOfDay(slot.time, earliest) !== 0) return [];
      const word = ownWordOn(slot.date, shown);
      return word === undefined ? [] : [{ slot, word }];
    });
    const taken = new Set(own.map(({ slot }) => slot));
    return {
      slots: wordSlots.filter(({ slot }) => !taken.has(slot)),
      own,
      evenings: within.filter(({ kind }) => kind === 'evening').map(({ slot }) => slot),
      farewell: farewellSlot,
    };
  }

  /**
   * Whether the evening slots stay silent: while the reader hides the
   * counters («Без лічильників»), since every evening message is a nudge by
   * a counter or by a day not Active yet.
   */
  async function eveningSilent(): Promise<boolean> {
    return !(await readCountersShown({ edition, userState })).eveningNotifications;
  }

  /** Whether the Streak warning may be sent: not while the reader hides the Streak (ADR 0244). */
  async function streakWarningShown(): Promise<boolean> {
    return (await readCountersShown({ edition, userState })).streakWarning;
  }

  /**
   * The evening message of a local date, projected with no XP earned from now
   * on: the Streak warning while the Streak is 7 or more, the day is below an
   * Active Day's XP and no freeze is held; else, on a day with a Daily Goal, the
   * goal-not-met notification while it is not met, and on a day without one (a
   * Weekly Goal or no goal) the no-word notification while the date is no
   * Active Day and has no Word Seen, even one too few for an Active Day; else
   * none. None on the days of a Break.
   */
  function eveningMessageOf(date: string, streakWarning: boolean): EveningMessage | undefined {
    const { breaks, frozen } = xpLog.days;
    const onBreak = [...breaks].some(([start, days]) => {
      const from = dayNumber(parseLocalDate(start));
      const day = dayNumber(parseLocalDate(date));
      return day >= from && day < from + days;
    });
    if (onBreak) return undefined;
    const { dailyGoal } = xpLog.dayOf(date);
    const xpOn = edition.isFeatureEnabled('xpLog');
    const { streak, freezesHeld } = deriveStreak({
      activeDays: activeDays.days,
      frozen,
      breaks: xpLog.days.paused,
      today: date,
      freezes: edition.isFeatureEnabled('streakFreezes'),
    });
    if (
      streakWarning &&
      xpOn &&
      streak >= STREAK_WARNING_AT &&
      !xpLog.days.active.has(date) &&
      freezesHeld === 0
    ) {
      return 'streakWarning';
    }
    if (dailyGoal !== null) return dailyGoal.met ? undefined : 'goalNotMet';
    // The Active Days, not the XP log's: with the XP log off, opening the app makes one.
    if (activeDays.days.has(date)) return undefined;
    return date === todayKey(clock) && wordsToday.count() > 0 ? undefined : 'noWordToday';
  }

  function soundOf(on: boolean): PlannedSound {
    if (!on) return 'silent';
    return edition.notificationSound === undefined ? 'system' : { file: edition.notificationSound };
  }

  async function nextMorning(schedule: PlanSchedule): Promise<MorningNotification | undefined> {
    const [earliest] = schedule.wordTimes;
    if (!notificationsOn()) return undefined;
    const today = todaysWordOfTheDay();
    const wordId =
      earliest === undefined
        ? today !== undefined && cycle.unseen().words.includes(today)
          ? today
          : undefined
        : chooseWords(
            slotsOf(schedule).slots,
            await reservedWords.stored(),
            earliest,
            schedule.sources,
          ).find(({ slot }) => compareTimesOfDay(slot.time, earliest) === 0)?.wordId;
    const word = wordId === undefined ? undefined : await entries.get(wordId);
    if (word?.kind !== 'word') return undefined;
    return {
      wordId: word.id,
      body: notificationBody(word.primaryDefinition, ellipsis),
      time: earliest,
    };
  }

  /**
   * The mornings the daily wallpaper needs a Word for and no Word
   * notification comes on, `PLAN_DAYS` days ahead; none with its Feature
   * Switch off.
   */
  function morningsWithout(slots: readonly TimedSlot[], morning: TimeOfDay): TimedSlot[] {
    if (!edition.isFeatureEnabled('dailyWallpaper')) return [];
    const notified = new Set(slots.map(({ day }) => day));
    return slotsAhead({ ...NO_PLAN_SCHEDULE, wordTimes: [morning] }, clock).filter(
      ({ day }) => !notified.has(day),
    );
  }

  async function plan({ schedule, sound, permission, due }: PlanSettings): Promise<void> {
    const allowed = permission === 'allowed' && notificationsOn();
    const timedNow = allowed ? slotsAtOnce(schedule, clock, due) : [];
    for (const timed of timedNow) broughtAtOnce.add(keyOf(timed));
    const {
      slots,
      own,
      evenings,
      farewell: farewellSlot,
    } = allowed
      ? slotsOf(schedule, timedNow)
      : { slots: [], own: [], evenings: [], farewell: undefined };
    const slotsNow = new Set(timedNow.map(({ slot }) => slot));
    /** When the notification of a slot comes. */
    const whenOf = (slot: Slot) => ({
      date: dateKeyOf(slot.date),
      time: formatTimeOfDay(slot.time),
      ...(slotsNow.has(slot) ? { atOnce: true as const } : {}),
    });
    const [morning = MORNING_WITHOUT_TIME] = schedule.wordTimes;
    const mornings = morningsWithout(slots, morning);
    const reservedSlots = [...slots, ...mornings].sort((one, other) => one.day - other.day);
    const stored = await reservedWords.stored();
    const chosen = chooseWords(reservedSlots, stored, morning, schedule.sources);
    const words = await entries.getMany(chosen.map(({ wordId }) => wordId));
    const reservations = chosen.flatMap((reserved) => {
      const word = words.get(reserved.wordId);
      return word?.kind === 'word' ? [{ reserved, word }] : [];
    });
    const unnotified = new Set(mornings.map(({ slot }) => slot));
    const planned = reservations.filter(({ reserved }) => !unnotified.has(reserved.slot));
    const templates = await chooseTemplates(planned.map(({ reserved }) => reserved));
    const notifications = planned.map(
      ({ reserved: { slot }, word }, index): PlannedNotification => ({
        kind: 'word',
        editionId: edition.id,
        ...whenOf(slot),
        // Every Edition lists its templates, so a template is always drawn.
        title: fill(titles[templates[index] ?? 0] ?? '{word}', { word: renderStress(word) }),
        body: notificationBody(word.primaryDefinition, ellipsis),
        wordId: word.id,
        sound: soundOf(sound),
      }),
    );
    for (const { slot, word } of own) {
      notifications.push({
        kind: 'ownWord',
        editionId: edition.id,
        ...whenOf(slot),
        title: word.text,
        body: notificationBody(word.meaning, ellipsis),
        ownWordId: word.ownWordId,
        sound: soundOf(sound),
      });
    }
    const silent = await eveningSilent();
    const streakWarning = await streakWarningShown();
    for (const slot of silent ? [] : evenings) {
      const message = eveningMessageOf(dateKeyOf(slot.date), streakWarning);
      if (message === undefined) continue;
      notifications.push({
        kind: 'evening',
        editionId: edition.id,
        ...whenOf(slot),
        message,
        body: evening[message],
        sound: soundOf(sound),
      });
    }
    notifications.sort((one, other) =>
      `${one.date}T${one.time}`.localeCompare(`${other.date}T${other.time}`),
    );
    if (farewellSlot !== undefined) {
      notifications.push({
        kind: 'farewell',
        editionId: edition.id,
        date: dateKeyOf(farewellSlot.date),
        time: formatTimeOfDay(farewellSlot.time),
        body: farewell,
        sound: soundOf(sound),
      });
    }
    await stored.replace(reservations.map(({ reserved }) => reserved));
    await scheduler.replacePlan(notifications);
  }

  return {
    permission: () => scheduler.permission(),
    askPermission: () => scheduler.askPermission(),
    plan,
    eveningKey: async (schedule) => {
      if (!notificationsOn() || (await eveningSilent())) return '';
      const streakWarning = await streakWarningShown();
      return slotsOf(schedule)
        .evenings.flatMap((slot) => {
          const date = dateKeyOf(slot.date);
          const message = eveningMessageOf(date, streakWarning);
          return message === undefined ? [] : [`${date} ${message}`];
        })
        .join();
    },
    isReserved: (wordId) => reservedWords.isReserved(wordId),
    nextMorning,
  };
}
