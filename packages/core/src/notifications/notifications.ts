import type { Analytics } from '../analytics/analytics';
import { TimeOfDaySchema } from '@slovo/contracts';

import type { Cycle } from '../feed/cycle';
import type { UserSettingDefaults } from '../edition/edition';
import type { Entries } from '../entries/entries';
import { createInTurn, createSubscribers } from '../in-turn';
import {
  compareTimesOfDay,
  formatTimeOfDay,
  localDateOf,
  localTimeOf,
  parseTimeOfDay,
  type LocalDate,
} from '../local-date';
import {
  createNotificationPlanner,
  noNotificationPlanner,
  NO_PLAN_SCHEDULE,
  WEEKDAYS,
  WORD_SOURCES,
  type DueTime,
  type MorningNotification,
  type NotificationScheduling,
  type PlanEdition,
  type PlanSchedule,
  type PlanWordLists,
  type Weekday,
  type WordSource,
} from './notification-plan';
import { evenTimes } from './notification-schedule';
import { WORD_NOTIFICATIONS_A_DAY_AT_MOST } from './records';
import type { Clock, NotificationPermission, Random } from '../ports';
import type { Subject } from '../subject';
import { staged, writeStaged, type StagedPiece } from '../user-state/staged-write';
import type { OwnWords } from '../own-words/own-words';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import type { WordOfTheDay } from '../feed/word-of-the-day';
import type { ActiveDays } from '../progress/active-days';
import { wordsSeenToday } from '../progress/words-seen-today';
import type { XpLog } from '../progress/xp-log';
import type { History } from '../saved/history';

/**
 * What the Notifications module needs to know of the Edition: its default
 * Notification times, and its notification sound, if it has one.
 */
export interface NotificationsEdition extends PlanEdition {
  readonly userSettingDefaults: Pick<UserSettingDefaults, 'notificationTimes'>;
  /** Its evening time of the onboarding, the last Word time of a reader who never set one. */
  readonly onboardingNotificationTimes: { readonly evening: string };
}

/**
 * The two Notification times (ADR 0200), local times `HH:MM`: off, or on with
 * the Word's time and the Reminder's after it. A reader with no Reminder (one
 * time kept from before ADR 0200, or a time chosen on the onboarding, ADR
 * 0230) gets the Word alone until they set one.
 */
export type NotificationTimes =
  | { readonly kind: 'off' }
  | { readonly kind: 'on'; readonly word: string; readonly reminder: string | undefined };

/** Which Notification time: the first Word's («Перше»), the last Word's («Останнє») or the evening Reminder's. */
export type NotificationSlot = 'word' | 'last' | 'reminder';

/**
 * The schedule of the notifications, «Сповіщення» on one screen (ADR 0243),
 * kept while notifications are off.
 */
export interface NotificationSchedule {
  /** How many Word notifications a day, 1 to `WORD_NOTIFICATIONS_A_DAY_AT_MOST`. */
  readonly count: number;
  /** The first Word time of a day, `HH:MM`. */
  readonly first: string;
  /** The last Word time of a day, taken while more than one come. */
  readonly last: string;
  /** The Word times of a day, in time order: `first`, the times between split evenly, `last`. */
  readonly times: readonly string[];
  /** The days of the week the Word notifications come on, Monday first; never none. */
  readonly days: readonly Weekday[];
  /** Where their Words come from, in the order of `WORD_SOURCES`; never none. */
  readonly sources: readonly WordSource[];
  /** The evening Reminder «Нагадати про серію», which comes every day: whether it is on, and its time. */
  readonly reminder: { readonly on: boolean; readonly time: string };
}

/** The Notification times and the sound as they stand. */
export interface NotificationsState {
  /** The first Word time and the Reminder's as ADR 0200 named them, or off. */
  readonly times: NotificationTimes;
  /** The whole schedule, also while off. */
  readonly schedule: NotificationSchedule;
  /** Whether notifications play their sound. */
  readonly sound: boolean;
  /**
   * Whether the device lets the app notify, as it was when the plan was last
   * made. Without a scheduler it stays not asked.
   */
  readonly permission: NotificationPermission;
}

/**
 * Why a Notification time is refused, for the UI to say in the Edition's
 * words: the Word's time is at or after the Reminder's, or the Reminder's at
 * or before the Word's.
 */
export type NotificationTimeRefusal = 'order';

/**
 * When the reader picked each time of the onboarding's step in the time
 * picker; nothing for a time left as it was offered.
 */
export interface TimesPickedAt {
  readonly word?: Date | undefined;
  readonly reminder?: Date | undefined;
}

/** Why a change of the days or the sources is refused: the last one on stays on. */
export type NotificationChoiceRefusal = 'last';

/**
 * Notifications: the reader's Notification times, whether notifications play
 * their sound, and the plan of which Word comes at which time. All
 * of it stays on this device. Read from the user state once, when it opens,
 * so open one per app session (the Core composition does). A change is made
 * in memory only once it is written, and the plan follows every change. A
 * time that is not a local time `HH:MM` is a mistake of the caller and is
 * thrown, not refused.
 */
export interface Notifications {
  /**
   * The times and the sound as they stand. A change never edits it: it makes
   * a new one and tells the subscribers, so it stays the same object until
   * something changes.
   */
  readonly state: NotificationsState;
  /**
   * Keeps the time the reader picked for the first Word, the last Word or
   * the Reminder; a time for the Reminder switches it on. A time picked in
   * its own minute still comes today, at once. Refused with
   * `order` when the first would not be before the last while more than one
   * Word come a day, or the Reminder not after the first Word. Resolves
   * to why it was refused, or nothing when it is kept. While notifications
   * are off it changes nothing.
   */
  keepTime(slot: NotificationSlot, time: string): Promise<NotificationTimeRefusal | undefined>;
  /**
   * Keeps how many Word notifications come a day, 1 to
   * `WORD_NOTIFICATIONS_A_DAY_AT_MOST`; refused with `order` for more than one
   * while the last time is not after the first. A count outside is a mistake
   * of the caller and is thrown. While off it changes nothing.
   */
  setCount(count: number): Promise<NotificationTimeRefusal | undefined>;
  /** Switches a day of the week on or off for the Word notifications; the last day on stays on. While off it changes nothing. */
  toggleDay(day: Weekday): Promise<NotificationChoiceRefusal | undefined>;
  /** Switches a Word source on or off; the last source on stays on. While off it changes nothing. */
  toggleSource(source: WordSource): Promise<NotificationChoiceRefusal | undefined>;
  /**
   * Switches the evening Reminder on, at the time it kept, or off. While off it
   * changes nothing. A kept time at or before the Word's moves to an hour after
   * it, at 23:59 the latest; a Word at 23:59 leaves no later time, so switching
   * on is refused with `order` and nothing changes.
   */
  setReminder(on: boolean): Promise<NotificationTimeRefusal | undefined>;
  /**
   * Switches notifications off, keeping their times, or on at the times the
   * last switch off kept, else at the Edition's default Word and Reminder
   * times. Switching on what is on keeps its times.
   */
  setOn(on: boolean): Promise<void>;
  /**
   * The reader's answer to the onboarding's «Коли нагадати?»: `time` becomes
   * the Word's and `reminder`, with the step's switch on, the Reminder's
   * (ADR 0243); with no `reminder`, the Reminder off until the reader
   * sets one. With nothing («Без нагадувань») notifications are off. A
   * Reminder at or before the Word is refused with `order`, and nothing changes.
   * Either answer is the ask, so the Feed's explainer never comes; a
   * time then asks for permission to notify, as `askPermission` does; a
   * device that fails to ask leaves the time kept and the ask unanswered.
   * A time in `pickedAt` whose minute had not passed as it was picked comes
   * on the day it was picked, at once if it passed less than an hour ago while the reader answered.
   */
  chooseOnboardingTime(
    time: string | undefined,
    reminder?: string,
    pickedAt?: TimesPickedAt,
  ): Promise<NotificationTimeRefusal | undefined>;
  /** Switches the notification sound on or off. */
  setSound(on: boolean): Promise<void>;
  /**
   * Asks the reader for permission to notify, when they haven't been asked
   * yet, plans again and reports the permission: from the onboarding's
   * notifications step, or later from the notification settings. Once the
   * reader answered it asks nothing, so a refusal stays until they allow
   * notifications in the device's settings. Without a scheduler there is
   * nobody to ask: it stays not asked.
   */
  askPermission(): Promise<NotificationPermission>;
  /**
   * The morning notification a plan made now would hold were notifications
   * allowed, in turn after every change before it, for the onboarding's
   * sample; nothing without a scheduler.
   */
  nextMorning(): Promise<MorningNotification | undefined>;
  /** Calls `listener` after each change of the state. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
}

const {
  notificationTimes: timesRecord,
  notificationSchedule: scheduleRecord,
  notificationSound: soundRecord,
  notificationKeptTimes: keptRecord,
  notificationAsk,
} = userStateRecords;

const earlier = (one: string, other: string) =>
  compareTimesOfDay(parseTimeOfDay(one), parseTimeOfDay(other)) < 0;

/** How far after the Word a Reminder switched on moves when its kept time is not later. */
const REMINDER_AFTER_WORD_MINUTES = 60;

/** The last minute of a day: no Reminder comes after it on the same day. */
const LAST_MINUTE = 23 * 60 + 59;

/** The Reminder's time an hour after `word`, at the day's last minute the latest; none after 23:59. */
function reminderAfter(word: string): string | undefined {
  const { hour, minute } = parseTimeOfDay(word);
  const at = hour * 60 + minute;
  if (at >= LAST_MINUTE) return undefined;
  return formatTimeOfDay(minutesToTime(Math.min(at + REMINDER_AFTER_WORD_MINUTES, LAST_MINUTE)));
}

const minutesToTime = (minutes: number) => ({
  hour: Math.floor(minutes / 60),
  minute: minutes % 60,
});

const sorted = (list: readonly string[]) =>
  [...list].sort((one, other) => (earlier(one, other) ? -1 : 1));

/** The schedule as stored, without the times it derives. */
type StoredSchedule = Omit<NotificationSchedule, 'times'>;

/** The schedule with its Word times of a day. */
const scheduleOf = (stored: StoredSchedule): NotificationSchedule => ({
  ...stored,
  times: evenTimes(stored.count, stored.first, stored.last),
});

/**
 * The schedule of a stored list of Notification times, as ADR 0200 reads
 * them: one Word a day at the first time and the Reminder at the last, or
 * the Word alone when the list holds one time; every day and new Words.
 * A list from before ADR 0200 may hold more; the ones between count
 * for nothing, as they never brought a notification.
 */
function scheduleOfList(
  list: readonly string[],
  fallback: { reminder: string; last: string },
): StoredSchedule {
  const [first = fallback.reminder, ...rest] = sorted(list);
  const reminder = rest.at(-1);
  return {
    count: 1,
    first,
    last: fallback.last,
    days: WEEKDAYS,
    sources: ['new'],
    reminder:
      reminder === undefined
        ? { on: false, time: fallback.reminder }
        : { on: true, time: reminder },
  };
}

/** The ADR 0200 view of a schedule: the first Word time and the Reminder's, or off. */
function timesOf(on: boolean, schedule: NotificationSchedule): NotificationTimes {
  if (!on) return { kind: 'off' };
  return {
    kind: 'on',
    word: schedule.first,
    reminder: schedule.reminder.on ? schedule.reminder.time : undefined,
  };
}

/** The list stored for the Notification times, in time order, as ADR 0200 reads it: empty while off. */
function listOf(times: NotificationTimes): string[] {
  if (times.kind === 'off') return [];
  return times.reminder === undefined ? [times.word] : [times.word, times.reminder];
}

/** What the plan follows of the state. */
function planScheduleOf({ times, schedule }: NotificationsState): PlanSchedule {
  if (times.kind === 'off') return NO_PLAN_SCHEDULE;
  return {
    wordTimes: schedule.times.map(parseTimeOfDay),
    days: schedule.days,
    sources: schedule.sources,
    reminder: schedule.reminder.on ? parseTimeOfDay(schedule.reminder.time) : undefined,
  };
}

/** The list with the item switched: added in the order of `all`, or taken out, unless it is the last. */
function switched<Item>(
  list: readonly Item[],
  item: Item,
  all: readonly Item[],
): Item[] | undefined {
  if (!list.includes(item)) return all.filter((one) => one === item || list.includes(one));
  return list.length === 1 ? undefined : list.filter((one) => one !== item);
}

/**
 * Opens Notifications over the user state, for the Core composition: the
 * stored times, or the Edition's default ones while the reader has never
 * changed them. It plans over the Cycle and the Word of the Day the
 * composition shares, and reads the permission and plans again on
 * `dayTurned`, `returned` and `eligibility`: when the app opens, a new local
 * day starts, the reader comes back or eligibility changes. Every plan first
 * calls `takeMorningWord`, the composition's day change, so a plan made on a
 * new day before the composition turned to it keeps the day's morning Word.
 * On `seen` it plans again when the Entry just Seen is a Reserved Word, so
 * its notification gets a new Word, and when the Own Words notifications may
 * show change. It publishes to `planned` after every
 * plan. Without `scheduling`, as in tools and in
 * tests of other features, nothing is planned and there is no next morning.
 */
export async function openNotifications({
  edition,
  userState,
  cycle,
  entries,
  ownWords,
  clock,
  random,
  wordOfTheDay,
  takeMorningWord,
  scheduling,
  eligibility,
  seen,
  dayStarted,
  dayTurned,
  dayTurnFailed,
  returned,
  planned,
  xpLog,
  activeDays,
  history,
  analytics,
  lists,
}: {
  edition: NotificationsEdition;
  userState: UserState;
  cycle: Pick<Cycle, 'order' | 'unseen'>;
  entries: Pick<Entries, 'get' | 'getMany'>;
  ownWords: Pick<OwnWords, 'shownIn' | 'subscribe'>;
  clock: Clock;
  random: Random;
  wordOfTheDay: Pick<WordOfTheDay, 'chosen'>;
  takeMorningWord: () => Promise<void>;
  scheduling: NotificationScheduling | undefined;
  eligibility: Pick<Subject<void>, 'subscribe'>;
  seen: Pick<Subject<string>, 'subscribe'>;
  dayStarted: Pick<Subject<LocalDate>, 'subscribe'>;
  dayTurned: Pick<Subject<LocalDate>, 'subscribe'>;
  dayTurnFailed: Pick<Subject<void>, 'subscribe'>;
  returned: Pick<Subject<void>, 'subscribe'>;
  planned: Pick<Subject<void>, 'publish'>;
  xpLog: Pick<XpLog, 'dayOf' | 'days' | 'subscribe'>;
  activeDays: Pick<ActiveDays, 'days' | 'subscribe'>;
  history: Pick<History, 'list' | 'cleared' | 'subscribe'>;
  analytics: Pick<Analytics, 'track'>;
  /** The reader's Favorites and the Entries they learn, which the sources «Улюблені» and «На повторення» take Words from. */
  lists?: PlanWordLists;
}): Promise<Notifications> {
  const [storedTimes, storedSchedule, storedSound, storedKept] = await Promise.all([
    userState.read(timesRecord),
    userState.read(scheduleRecord),
    userState.read(soundRecord),
    userState.read(keptRecord),
  ]);
  const defaultList = edition.userSettingDefaults.notificationTimes;
  const fallback = {
    reminder: sorted(defaultList).at(-1) ?? edition.onboardingNotificationTimes.evening,
    last: edition.onboardingNotificationTimes.evening,
  };
  const list = storedTimes ?? defaultList;
  // A reader with no schedule yet keeps the times they had: those on, else those the last switch off kept.
  const listKept =
    list.length > 0 ? list : (storedKept ?? []).length > 0 ? (storedKept ?? []) : defaultList;
  const schedule = scheduleOf(storedSchedule ?? scheduleOfList(listKept, fallback));
  let state: NotificationsState = {
    times: timesOf(list.length > 0, schedule),
    schedule,
    sound: storedSound ?? true,
    permission: 'not-asked',
  };
  const subscribers = createSubscribers();
  const planner =
    scheduling === undefined
      ? noNotificationPlanner
      : createNotificationPlanner({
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
          wordsToday: wordsSeenToday({ clock, history }),
          ...(lists === undefined ? {} : { lists }),
          scheduling,
        });

  /** The schedule as the plan takes it. */
  const planSchedule = () => planScheduleOf(state);
  /** What the evening notifications of the last plan say. */
  let eveningKey = '';
  /** Whether the device has answered for its permission; `not-asked` in the state may only mean it hasn't yet. */
  let permissionRead = false;
  /** Whether the composition is turning to a new local day, whose own plan is about to be made. */
  let dayTurning = false;
  const ownWordsNow = () =>
    JSON.stringify(
      ownWords
        .shownIn('notifications')
        .map(({ ownWordId, text, meaning }) => [ownWordId, text, meaning]),
    );
  /** The Own Words of the last plan, as it read them. */
  let ownWordsKey = ownWordsNow();

  /**
   * Reads the permission, telling the subscribers when it changed, and plans by it,
   * with the times `due` the reader just picked.
   */
  async function plan(due: readonly DueTime[] = []): Promise<void> {
    const permission = await planner.permission();
    permissionRead = true;
    if (permission !== state.permission) {
      state = { ...state, permission };
      subscribers.tell();
    }
    await takeMorningWord();
    eveningKey = await planner.eveningKey(planSchedule());
    ownWordsKey = ownWordsNow();
    await planner.plan({
      schedule: planSchedule(),
      sound: state.sound,
      permission: state.permission,
      due,
    });
    await planned.publish();
  }

  /**
   * Writes whether notifications are on, as the list of times (empty while
   * off), and the schedule, with the `also` piece, then makes the change in
   * memory and plans again.
   */
  async function write(
    on: boolean,
    next: StoredSchedule,
    { also, due }: { also?: StagedPiece; due?: readonly DueTime[] } = {},
  ): Promise<void> {
    const schedule = scheduleOf(next);
    const times = timesOf(on, schedule);
    // Only what is stored: a schedule spread from the state also carries its times.
    const stored = {
      count: next.count,
      first: next.first,
      last: next.last,
      days: [...next.days],
      sources: [...next.sources],
      reminder: { on: next.reminder.on, time: next.reminder.time },
    };
    await writeStaged(userState, [
      staged(timesRecord.change(listOf(times))),
      staged(scheduleRecord.change(stored), () => {
        state = { ...state, times, schedule };
        subscribers.tell();
      }),
      also,
    ]);
    await plan(due);
  }

  /** Writes a change of the schedule while notifications are on; while off, nothing. */
  const change = async (next: StoredSchedule, due: readonly DueTime[] = []) => {
    if (state.times.kind === 'on') await write(true, next, { due });
  };

  /** The time as due when its minute had not passed as the reader picked it at `pickedAt`. */
  function dueOf(slot: NotificationSlot, time: string, pickedAt: Date): readonly DueTime[] {
    const picked = parseTimeOfDay(time);
    if (compareTimesOfDay(picked, localTimeOf(pickedAt, clock)) < 0) return [];
    const date = localDateOf(pickedAt, clock);
    return [{ kind: slot === 'reminder' ? 'evening' : 'word', date, time: picked }];
  }

  async function keepTime(
    slot: NotificationSlot,
    time: string,
    pickedAt: Date,
  ): Promise<NotificationTimeRefusal | undefined> {
    TimeOfDaySchema.parse(time);
    const { times, schedule } = state;
    if (times.kind === 'off') return undefined;
    const next: StoredSchedule =
      slot === 'word'
        ? { ...schedule, first: time }
        : slot === 'last'
          ? { ...schedule, last: time }
          : { ...schedule, reminder: { on: true, time } };
    if (JSON.stringify(scheduleOf(next)) === JSON.stringify(schedule)) return undefined;
    // Each slot keeps the order only with the times it stands beside, so a schedule
    // stored out of order never locks a time that has no part in it.
    if (slot !== 'reminder' && next.count > 1 && !earlier(next.first, next.last)) return 'order';
    if (slot !== 'last' && next.reminder.on && !earlier(next.first, next.reminder.time))
      return 'order';
    await change(next, dueOf(slot, time, pickedAt));
    // The hour alone: the minutes tell no one.
    await analytics
      .track('settingChanged', {
        setting: `notificationTime.${slot}`,
        value: Number(time.slice(0, 2)),
      })
      .catch(() => undefined);
    return undefined;
  }

  async function setCount(count: number): Promise<NotificationTimeRefusal | undefined> {
    if (!Number.isInteger(count) || count < 1 || count > WORD_NOTIFICATIONS_A_DAY_AT_MOST) {
      throw new RangeError(`No such count of notifications a day: ${String(count)}`);
    }
    const { schedule } = state;
    if (state.times.kind === 'off' || schedule.count === count) return undefined;
    if (count > 1 && !earlier(schedule.first, schedule.last)) return 'order';
    await change({ ...schedule, count });
    return undefined;
  }

  async function toggleDay(day: Weekday): Promise<NotificationChoiceRefusal | undefined> {
    if (state.times.kind === 'off') return undefined;
    const days = switched(state.schedule.days, day, WEEKDAYS);
    if (days === undefined) return 'last';
    await change({ ...state.schedule, days });
    return undefined;
  }

  async function toggleSource(source: WordSource): Promise<NotificationChoiceRefusal | undefined> {
    if (state.times.kind === 'off') return undefined;
    const sources = switched(state.schedule.sources, source, WORD_SOURCES);
    if (sources === undefined) return 'last';
    await change({ ...state.schedule, sources });
    return undefined;
  }

  async function setReminder(on: boolean): Promise<NotificationTimeRefusal | undefined> {
    const { schedule } = state;
    if (state.times.kind === 'off' || schedule.reminder.on === on) return undefined;
    if (!on || earlier(schedule.first, schedule.reminder.time)) {
      await change({ ...schedule, reminder: { ...schedule.reminder, on } });
      return undefined;
    }
    const time = reminderAfter(schedule.first);
    if (time === undefined) return 'order';
    await change({ ...schedule, reminder: { on: true, time } });
    return undefined;
  }

  async function setOn(on: boolean): Promise<void> {
    if ((state.times.kind === 'on') === on) return;
    await write(on, state.schedule);
  }

  async function chooseOnboardingTime(
    time: string | undefined,
    reminder?: string,
    pickedAt: TimesPickedAt = {},
  ): Promise<NotificationTimeRefusal | undefined> {
    if (time !== undefined) TimeOfDaySchema.parse(time);
    if (reminder !== undefined) TimeOfDaySchema.parse(reminder);
    if (time !== undefined && reminder !== undefined && !earlier(time, reminder)) return 'order';
    const { schedule } = state;
    await write(
      time !== undefined,
      time === undefined
        ? schedule
        : {
            ...schedule,
            count: 1,
            first: time,
            reminder:
              reminder === undefined
                ? { ...schedule.reminder, on: false }
                : { on: true, time: reminder },
          },
      { also: staged(notificationAsk.change({ step: 'onboarding' })) },
    );
    // A device that fails to ask keeps the time and the reader going on.
    if (time === undefined) return undefined;
    // The plan after the answer alone brings the times just picked: one before it could bring them twice.
    const due = [
      ...(pickedAt.word === undefined ? [] : dueOf('word', time, pickedAt.word)),
      ...(reminder === undefined || pickedAt.reminder === undefined
        ? []
        : dueOf('reminder', reminder, pickedAt.reminder)),
    ];
    await askPermission(due).catch(() => undefined);
    return undefined;
  }

  async function setSound(on: boolean): Promise<void> {
    if (state.sound === on) return;
    await userState.write(soundRecord.change(on));
    state = { ...state, sound: on };
    subscribers.tell();
    await plan();
  }

  async function askPermission(due: readonly DueTime[] = []): Promise<NotificationPermission> {
    const reported = await planner.permission();
    const permission = reported === 'not-asked' ? await planner.askPermission() : reported;
    if (reported === 'not-asked' && permission !== 'not-asked')
      await analytics
        .track('notificationPermissionAnswered', { granted: permission === 'allowed' })
        .catch(() => undefined);
    await plan(due);
    return permission;
  }

  const inTurn = createInTurn();
  /**
   * What a listener runs: a plan that fails, as when the device refuses to
   * schedule, never leaves the module, so the day still turns and the app
   * opens; the next change, return or day makes the plan again.
   */
  const following = (work: () => Promise<void>) => inTurn(work).catch(() => undefined);
  const replan = () => following(plan);
  eligibility.subscribe(replan);
  dayStarted.subscribe(() => {
    dayTurning = true;
  });
  dayTurned.subscribe(() => {
    dayTurning = false;
    return replan();
  });
  returned.subscribe(replan);
  // The evening notifications follow the XP, the Streak and the Words Seen, here or on another device: a change of what they say plans again.
  // While a new day turns they wait for the day's own plan, so no second one is made beside it.
  const replanEvening = () => {
    if (dayTurning) return;
    void following(async () => {
      // Without the permission the plan is empty, whatever the evenings would say.
      if (permissionRead && state.permission !== 'allowed') return;
      if ((await planner.eveningKey(planSchedule())) !== eveningKey) await plan();
    });
  };
  // A turn that failed brings no plan of its own: the evenings follow again, from what the turn changed too.
  dayTurnFailed.subscribe(() => {
    dayTurning = false;
    replanEvening();
  });
  xpLog.subscribe(replanEvening);
  activeDays.subscribe(replanEvening);
  history.subscribe(replanEvening);
  // Turned off, changed or deleted, an Own Word leaves the notifications already scheduled; a mark alone changes none.
  ownWords.subscribe(
    () =>
      void following(async () => {
        if (ownWordsNow() !== ownWordsKey) await plan();
      }),
  );
  seen.subscribe((entryId) =>
    following(async () => {
      if (await planner.isReserved(entryId)) await plan();
    }),
  );

  return {
    get state() {
      return state;
    },
    keepTime: (slot, time) => {
      // The minute the reader picked in, not the one the change gets its turn in.
      const pickedAt = clock.now();
      return inTurn(() => keepTime(slot, time, pickedAt));
    },
    setCount: (count) => inTurn(() => setCount(count)),
    toggleDay: (day) => inTurn(() => toggleDay(day)),
    toggleSource: (source) => inTurn(() => toggleSource(source)),
    setReminder: (on) => inTurn(() => setReminder(on)),
    setOn: (on) => inTurn(() => setOn(on)),
    chooseOnboardingTime: (time, reminder, pickedAt) =>
      inTurn(() => chooseOnboardingTime(time, reminder, pickedAt)),
    setSound: (on) => inTurn(() => setSound(on)),
    askPermission: () => inTurn(() => askPermission()),
    nextMorning: () =>
      inTurn(async () => {
        // As a plan does, so a new day the composition hasn't turned to keeps its morning Word.
        await takeMorningWord();
        return planner.nextMorning(planSchedule());
      }),
    subscribe: subscribers.subscribe,
  };
}
