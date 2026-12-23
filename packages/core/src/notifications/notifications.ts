import type { ReadsAgain } from '../read-again';
import type { Analytics } from '../analytics/analytics';
import { TimeOfDaySchema } from '@slovo/contracts';

import type { Cycle } from '../feed/cycle';
import type { UserSettingDefaults } from '../edition/edition';
import type { Entries } from '../entries/entries';
import { createInTurn, createSubscribers } from '../in-turn';
import { compareTimesOfDay, parseTimeOfDay, type LocalDate } from '../local-date';
import {
  createNotificationPlanner,
  noNotificationPlanner,
  type MorningNotification,
  type NotificationScheduling,
  type PlanEdition,
} from './notification-plan';
import type { Clock, NotificationPermission, Random } from '../ports';
import type { Subject } from '../subject';
import { staged, writeStaged, type StagedPiece } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import type { WordOfTheDay } from '../feed/word-of-the-day';
import type { ActiveDays } from '../progress/active-days';
import type { XpLog } from '../progress/xp-log';

/**
 * What the Notifications module needs to know of the Edition: its default
 * Notification times, and its notification sound, if it has one.
 */
export interface NotificationsEdition extends PlanEdition {
  readonly userSettingDefaults: Pick<UserSettingDefaults, 'notificationTimes'>;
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

/** Which of the two Notification times: the Word's or the Reminder's. */
export type NotificationSlot = 'word' | 'reminder';

/** The Notification times and the sound as they stand. */
export interface NotificationsState {
  readonly times: NotificationTimes;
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
   * Keeps the time the reader picked for the Word or the Reminder. Resolves
   * to why it was refused, or nothing when it is kept. While notifications
   * are off it changes nothing.
   */
  keepTime(slot: NotificationSlot, time: string): Promise<NotificationTimeRefusal | undefined>;
  /**
   * Switches notifications off, keeping their times, or on at the times the
   * last switch off kept, else at the Edition's default Word and Reminder
   * times. Switching on what is on keeps its times.
   */
  setOn(on: boolean): Promise<void>;
  /**
   * The reader's answer to the onboarding's «Коли нагадати?»: `time` becomes
   * the Word's alone, with no Reminder until the reader sets one (ADR 0200),
   * or with nothing («Без нагадувань»)
   * notifications are off. Either answer is the ask, so the Feed's explainer never comes; a
   * time then asks for permission to notify, as `askPermission` does; a
   * device that fails to ask leaves the time kept and the ask unanswered.
   */
  chooseOnboardingTime(time: string | undefined): Promise<void>;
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
  notificationSound: soundRecord,
  notificationKeptTimes: keptRecord,
  notificationAsk,
} = userStateRecords;

const earlier = (one: string, other: string) =>
  compareTimesOfDay(parseTimeOfDay(one), parseTimeOfDay(other)) < 0;

/**
 * The Notification times of a stored list: off with none, else the Word at
 * its first time and the Reminder at its last, as the plan takes them. A list from before ADR 0200 may hold more; the ones between count
 * for nothing.
 */
function timesOf(list: readonly string[]): NotificationTimes {
  const sorted = [...list].sort((one, other) => (earlier(one, other) ? -1 : 1));
  const [word] = sorted;
  if (word === undefined) return { kind: 'off' };
  const last = sorted.at(-1);
  return { kind: 'on', word, reminder: last === word ? undefined : last };
}

/** The list stored for the Notification times, in time order. */
function listOf(times: NotificationTimes): string[] {
  if (times.kind === 'off') return [];
  return times.reminder === undefined ? [times.word] : [times.word, times.reminder];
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
 * its notification gets a new Word. Without `scheduling`, as in tools and in
 * tests of other features, nothing is planned and there is no next morning.
 */
export async function openNotifications({
  edition,
  userState,
  cycle,
  entries,
  clock,
  random,
  wordOfTheDay,
  takeMorningWord,
  scheduling,
  eligibility,
  seen,
  dayTurned,
  returned,
  xpLog,
  activeDays,
  analytics,
}: {
  edition: NotificationsEdition;
  userState: UserState;
  cycle: Pick<Cycle, 'order' | 'unseen'>;
  entries: Pick<Entries, 'get' | 'getMany'>;
  clock: Clock;
  random: Random;
  wordOfTheDay: Pick<WordOfTheDay, 'chosen'>;
  takeMorningWord: () => Promise<void>;
  scheduling: NotificationScheduling | undefined;
  eligibility: Pick<Subject<void>, 'subscribe'>;
  seen: Pick<Subject<string>, 'subscribe'>;
  dayTurned: Pick<Subject<LocalDate>, 'subscribe'>;
  returned: Pick<Subject<void>, 'subscribe'>;
  xpLog: Pick<XpLog, 'dayOf' | 'days' | 'subscribe'>;
  activeDays: Pick<ActiveDays, 'days' | 'subscribe'>;
  analytics: Pick<Analytics, 'track'>;
}): Promise<Notifications & ReadsAgain> {
  const [storedTimes, storedSound, storedKept] = await Promise.all([
    userState.read(timesRecord),
    userState.read(soundRecord),
    userState.read(keptRecord),
  ]);
  const defaults = timesOf(edition.userSettingDefaults.notificationTimes);
  let state: NotificationsState = {
    times: storedTimes === undefined ? defaults : timesOf(storedTimes),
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
          userState,
          clock,
          random,
          edition,
          wordOfTheDay,
          xpLog,
          activeDays,
          scheduling,
        });

  /** The Notification times as the plan takes them. */
  const planTimes = () => listOf(state.times).map(parseTimeOfDay);
  /** What the evening notifications of the last plan say. */
  let eveningKey = '';

  /** Reads the permission, telling the subscribers when it changed, and plans by it. */
  async function plan(): Promise<void> {
    const permission = await planner.permission();
    if (permission !== state.permission) {
      state = { ...state, permission };
      subscribers.tell();
    }
    await takeMorningWord();
    eveningKey = await planner.eveningKey(planTimes());
    await planner.plan({ ...state, times: planTimes() });
  }

  /**
   * Writes the times, off as an empty list, with the `also` piece, then
   * makes the change in memory and plans again.
   */
  async function writeTimes(times: NotificationTimes, also?: StagedPiece): Promise<void> {
    await writeStaged(userState, [
      staged(timesRecord.change(listOf(times)), () => {
        state = { ...state, times };
        subscribers.tell();
      }),
      also,
    ]);
    await plan();
  }

  async function keepTime(
    slot: NotificationSlot,
    time: string,
  ): Promise<NotificationTimeRefusal | undefined> {
    TimeOfDaySchema.parse(time);
    const { times } = state;
    if (times.kind === 'off' || times[slot] === time) return undefined;
    const { word, reminder } =
      slot === 'word' ? { ...times, word: time } : { ...times, reminder: time };
    if (reminder !== undefined && !earlier(word, reminder)) return 'order';
    await writeTimes({ kind: 'on', word, reminder });
    // The hour alone: the minutes tell no one.
    await analytics
      .track('settingChanged', {
        setting: `notificationTime.${slot}`,
        value: Number(time.slice(0, 2)),
      })
      .catch(() => undefined);
    return undefined;
  }

  /** The times the last switch off kept, as switching on brings them back. */
  let kept = storedKept === undefined ? defaults : timesOf(storedKept);

  async function setOn(on: boolean): Promise<void> {
    const { times } = state;
    if ((times.kind === 'on') === on) return;
    if (on) {
      await writeTimes(kept.kind === 'on' ? kept : defaults);
      return;
    }
    await writeTimes(
      { kind: 'off' },
      staged(keptRecord.change(listOf(times)), () => {
        kept = times;
      }),
    );
  }

  async function chooseOnboardingTime(time: string | undefined): Promise<void> {
    if (time !== undefined) TimeOfDaySchema.parse(time);
    await writeTimes(
      time === undefined ? { kind: 'off' } : { kind: 'on', word: time, reminder: undefined },
      staged(notificationAsk.change({ step: 'onboarding' })),
    );
    // A device that fails to ask keeps the time and the reader going on.
    if (time !== undefined) await askPermission().catch(() => undefined);
  }

  async function setSound(on: boolean): Promise<void> {
    if (state.sound === on) return;
    await userState.write(soundRecord.change(on));
    state = { ...state, sound: on };
    subscribers.tell();
    await plan();
  }

  async function askPermission(): Promise<NotificationPermission> {
    const reported = await planner.permission();
    const permission = reported === 'not-asked' ? await planner.askPermission() : reported;
    if (reported === 'not-asked' && permission !== 'not-asked')
      await analytics
        .track('notificationPermissionAnswered', { granted: permission === 'allowed' })
        .catch(() => undefined);
    await plan();
    return permission;
  }

  /**
   * Reads the times, the sound and the times kept for switching on again
   * (ADR 0237); tells the subscribers and plans again when the times or the
   * sound changed, and answers whether they did.
   */
  async function readAgain(): Promise<boolean> {
    const [readTimes, readSound, readKept] = await Promise.all([
      userState.read(timesRecord),
      userState.read(soundRecord),
      userState.read(keptRecord),
    ]);
    kept = readKept === undefined ? defaults : timesOf(readKept);
    const times = readTimes === undefined ? defaults : timesOf(readTimes);
    const sound = readSound ?? true;
    if (JSON.stringify(times) === JSON.stringify(state.times) && sound === state.sound)
      return false;
    state = { ...state, times, sound };
    subscribers.tell();
    // A plan that fails, as when the device refuses to schedule, is the next change's.
    await plan().catch(() => undefined);
    return true;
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
  dayTurned.subscribe(replan);
  returned.subscribe(replan);
  // The evening notifications follow the XP and the Streak: a change of what they say plans again.
  const replanEvening = () =>
    following(async () => {
      if ((await planner.eveningKey(planTimes())) !== eveningKey) await plan();
    });
  xpLog.subscribe(() => void replanEvening());
  activeDays.subscribe(() => void replanEvening());
  seen.subscribe((entryId) =>
    following(async () => {
      if (await planner.isReserved(entryId)) await plan();
    }),
  );

  return {
    get state() {
      return state;
    },
    keepTime: (slot, time) => inTurn(() => keepTime(slot, time)),
    setOn: (on) => inTurn(() => setOn(on)),
    chooseOnboardingTime: (time) => inTurn(() => chooseOnboardingTime(time)),
    setSound: (on) => inTurn(() => setSound(on)),
    askPermission: () => inTurn(askPermission),
    readAgain: () => inTurn(readAgain),
    nextMorning: () =>
      inTurn(async () => {
        // As a plan does, so a new day the composition hasn't turned to keeps its morning Word.
        await takeMorningWord();
        return planner.nextMorning(planTimes());
      }),
    subscribe: subscribers.subscribe,
  };
}
