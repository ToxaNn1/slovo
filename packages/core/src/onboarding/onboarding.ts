import {
  ONBOARDING_STEPS as STEPS,
  type CountedQuestion,
  type DailyGoal,
  type FeatureSwitch,
  type NotificationTimeBucket,
  type OnboardingStepKind,
  type QuestionnaireQuestion,
} from '@slovo/contracts';

import type { Analytics } from '../analytics/analytics';
import type { Edition } from '../edition/edition';
import type { Entries } from '../entries/entries';
import type { Mix } from '../entries/mix';
import type { Notifications, TimesPickedAt } from '../notifications/notifications';
import { buildWordCard, type WordCardModel } from '../entries/word-card';
import type { Feed } from '../feed/feed';
import type { WordOfTheDay } from '../feed/word-of-the-day';
import { createSubscribers } from '../in-turn';
import { todayKey } from '../local-date';
import type { Backend, Clock, UserStateChanges } from '../ports';
import type { XpLog } from '../progress/xp-log';
import {
  sharesStatistics,
  statisticsConsentPending,
  statisticsGoverned,
  type StatisticsConsent,
} from '../statistics/statistics-consent';
import {
  applyAnswer,
  dailyGoalAsked,
  type QuestionnaireOption,
} from '../questionnaire/questionnaire';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

/** The Feature Switch each step is shown under; a step not named here is shown under none. */
const STEP_SWITCH: Partial<Record<OnboardingStepKind, FeatureSwitch>> = {
  voiceStep: 'voiceStep',
  playStep: 'playStep',
  level: 'questionnaire',
  why: 'questionnaire',
  source: 'questionnaire',
  dailyGoal: 'dailyGoal',
  notificationTime: 'notificationTimeStep',
  widgetStep: 'widgetStep',
};

/** The buckets of the times «Коли нагадати?» offers, in time order. */
const OFFERED = ['morning', 'midday', 'evening'] as const;

/** Where a step stands among the steps, for the progress the UI draws. */
interface StepPlace {
  /** The step's number, from 1. */
  readonly number: number;
  /** How many steps the onboarding has. */
  readonly total: number;
}

/**
 * The step on screen, with what it shows. The Edition's other strings and
 * the look stay with the UI: the step gives data only.
 */
export type OnboardingStep =
  | (StepPlace & {
      readonly kind: 'welcome';
      /**
       * Whether the welcome says in one line that the anonymous statistics are
       * on and where to turn them off (ADR 0210): for a reader not asked while
       * the `statisticsConsent` Feature Switch is on, as long as they share.
       */
      readonly statisticsLine: boolean;
    })
  /**
   * The Statistics consent (ADR 0210): two equal choices, to allow the
   * anonymous statistics or not. Only a reader to ask who has not chosen gets it.
   */
  | (StepPlace & { readonly kind: 'statisticsConsent' })
  /** Today's Word of the Day, the reader's first Word, with its Pronunciation on the card. */
  | (StepPlace & { readonly kind: 'firstWord'; readonly word: WordCardModel })
  /** «ГОЛОС», where the shell lets the reader choose the Narrator Voice; going on keeps it as it is. */
  | (StepPlace & { readonly kind: 'voiceStep' })
  /** «ГРАЙ!», which shows the Games; it asks nothing. */
  | (StepPlace & { readonly kind: 'playStep' })
  /** «Рівень», «Навіщо» or «Звідки?», with the Edition's options; going on without an answer keeps the defaults. */
  | (StepPlace & {
      readonly kind: QuestionnaireQuestion;
      readonly options: readonly QuestionnaireOption[];
    })
  /** The Daily Goal, with the goals to pick from and the one highlighted. */
  | (StepPlace & {
      readonly kind: 'dailyGoal';
      readonly goals: readonly DailyGoal[];
      readonly highlighted: DailyGoal;
    })
  /**
   * «Коли нагадати?», with the times it offers, the first the Word's, and the
   * Reminder's it offers while its switch is on: the Edition's evening time.
   */
  | (StepPlace & {
      readonly kind: 'notificationTime';
      readonly times: readonly string[];
      readonly reminder: string;
    })
  /**
   * «НА ВИДУ!», the widget drawn, on a device with home-screen widgets; going
   * on from it, for «Показати, як» too, finishes the onboarding.
   */
  | (StepPlace & { readonly kind: 'widgetStep' })
  /**
   * The Rarity Test, opened by «Не знаю» on «Рівень» and numbered as that
   * step; going on from it goes to the step after «Рівень».
   */
  | (StepPlace & { readonly kind: 'rarityTest' });

/**
 * Where the onboarding stands: open on the step on screen, or finished as of
 * when the reader finished or skipped it, after which it never opens again.
 */
export type OnboardingState =
  | { readonly status: 'open'; readonly step: OnboardingStep }
  | { readonly status: 'finished'; readonly finishedAt: Date };

/**
 * The onboarding: the welcome, the Statistics consent for a reader to ask, the first Word, «ГОЛОС», «ГРАЙ!», «Рівень» (whose
 * «Не знаю» opens the Rarity Test), «Навіщо» and «Звідки?» while the Edition
 * asks it, the Daily Goal, «Коли
 * нагадати?», then the Feed; and whether the reader finished
 * it, which is also when they skipped it. It opens on launch until then, at
 * the welcome, and never again after, so a reader who finished the old
 * onboarding sees none. The step on screen is not kept: closing the app
 * halfway starts over at the welcome. Read from the user state once, when it
 * opens, so open one per app session (the Core composition does). Each step
 * is counted in Analytics once per time it comes on screen: a reopen of the
 * composition on the step last viewed counts nothing.
 *
 * One tap ends a step: from the moment a call starts to end the step until
 * the next step is on screen, every other call does nothing, so a second tap
 * never skips a step. After a call that fails, the step takes a tap again.
 */
export interface Onboarding {
  /**
   * Where the onboarding stands. A change never edits it: it makes a new one
   * and tells the subscribers, so it stays the same object until something
   * changes.
   */
  readonly state: OnboardingState;
  /**
   * Goes on to the next step without an answer, for «Пропустити» too, so a
   * question skipped keeps the defaults and the Daily Goal stays as it is.
   * Past the last step it finishes. Going on from the first Word («Беру!» or
   * «Пропустити») makes that Word Seen then, whether or not the onboarding is
   * finished later; leaving with «До слів» on that step does not.
   */
  next(): Promise<void>;
  /**
   * Answers the question on screen with the option `answerId` and goes on:
   * «Рівень» sets nothing, or with «Не знаю» opens the Rarity Test,
   * «Навіщо» sets the Mix kind weights by the Edition's mapping, «Звідки?» sets nothing. The answer is counted by the backend with no reader id
   * while the reader shares their anonymous statistics; a count that fails is
   * lost. An id that is no option, or another step on screen, does nothing.
   */
  answer(answerId: string): Promise<void>;
  /**
   * Sets the Daily Goal the reader picked on its step and goes on. The goal is
   * counted as `answer` is, and a goal step left unanswered as `none`. Another
   * step on screen does nothing.
   */
  chooseDailyGoal(goal: DailyGoal): Promise<void>;
  /**
   * Answers «Коли нагадати?» with the reader's time, or with nothing for «Без
   * нагадувань», through Notifications, and goes on once the device answered
   * the permission, a refusal too. With `reminder`, the step's switch on, it
   * sets the Reminder's time too; one at or before the Word is answered
   * `order` and the step stays. The time is counted as `answer` is, by its
   * bucket (`morning`, `midday`, `evening` for the times offered, `other`, or
   * `none` for nothing or the step left unanswered). Another step on screen
   * does nothing. `pickedAt` says when each time was picked, for one picked in
   * its own minute to come today.
   */
  chooseNotificationTime(
    time: string | undefined,
    reminder?: string,
    pickedAt?: TimesPickedAt,
  ): Promise<'order' | undefined>;
  /**
   * Answers the Statistics consent and goes on: sets «Ділитися анонімною
   * статистикою» to the reader's choice, on or off, which «Конфіденційність»
   * changes later. Nothing is sent before it, and not allowing sends nothing,
   * the switch-off unit neither (ADR 0163, 0210). Going on or finishing
   * without it keeps the switch off and never asks again. Another step on
   * screen does nothing.
   */
  chooseStatistics(share: boolean): Promise<void>;
  /**
   * Finishes the onboarding as of now, for «До слів»: what is
   * not answered keeps its default. Closing the app before this leaves the
   * onboarding unfinished.
   */
  finish(): Promise<void>;
  /**
   * Shows the step before the one on screen, for Android's Back: the Rarity
   * Test goes back to «Рівень». What the reader answered stays as it is, and
   * the step shown takes a new answer. An answer given again is counted
   * again: the questionnaire counter, `track` and the Daily Goal's XP record
   * see both (accepted, the volumes are small). The first step, a finished
   * onboarding or a call while another ends the step does nothing.
   */
  back(): Promise<void>;
  /** Calls `listener` after each change of the state. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
}

const {
  onboardingFinished,
  onboardingStepViewed,
  firstWeekFrom,
  shareCounters,
  statisticsConsentDue,
} = userStateRecords;

/**
 * Settles once the Statistics consent of a reader who finished the onboarding
 * before ADR 0210 with no choice kept: one this device would ask
 * keeps «Ділитися анонімною статистикою» off until they turn it on in
 * «Конфіденційність»; any other keeps the switch on, as before. The mark goes
 * either way, so a later trip changes nothing.
 */
async function settleStatisticsConsent(
  userState: UserState,
  consent: StatisticsConsent | undefined,
): Promise<void> {
  if ((await userState.read(statisticsConsentDue)) !== true) return;
  const keptOff = consent?.asks() === true && (await userState.read(shareCounters)) === undefined;
  await userState.write(
    new Map([
      ...statisticsConsentDue.change(undefined),
      ...(keptOff ? shareCounters.change(false) : []),
    ]),
  );
}

/**
 * Opens the onboarding over the user state, for the Core composition, once
 * today's Word of the Day is chosen. The answers change the composition's
 * Mix, the Daily Goal its XP log; `backend` counts the answers, none without it.
 */
export async function openOnboarding({
  edition,
  userState,
  clock,
  entries,
  wordOfTheDay,
  feed,
  mix,
  xpLog,
  analytics,
  backend,
  notifications,
  consent,
  reportError,
  homeScreenWidgets = false,
}: {
  edition: Pick<
    Edition,
    'id' | 'isFeatureEnabled' | 'questionnaire' | 'dailyGoals' | 'onboardingNotificationTimes'
  >;
  userState: UserState;
  clock: Clock;
  entries: Pick<
    Entries,
    'get' | 'getMany' | 'linkedCorrections' | 'categories' | 'linkingSynonymRow'
  >;
  wordOfTheDay: Pick<WordOfTheDay, 'chosen'>;
  /** Makes the first Word Seen as «Розкрий слово» does, when the reader goes on from its step. */
  feed: Pick<Feed, 'seeWordOfTheDay'>;
  mix: Pick<Mix, 'setKindWeight'>;
  xpLog: Pick<XpLog, 'setDailyGoal'>;
  analytics: Pick<Analytics, 'track'>;
  backend: Pick<Backend, 'counters'> | undefined;
  notifications: Pick<Notifications, 'chooseOnboardingTime'>;
  /** The Statistics consent of this device (ADR 0210); without it, no one is asked. */
  consent?: StatisticsConsent | undefined;
  /** Where the error of a step viewed that failed to be kept goes. */
  reportError: (error: unknown) => void;
  /** Whether the device has home-screen widgets, which «НА ВИДУ!» shows; none, it is left out. */
  homeScreenWidgets?: boolean | undefined;
}): Promise<Onboarding> {
  const subscribers = createSubscribers();
  const finished = await userState.read(onboardingFinished);
  await settleStatisticsConsent(userState, consent);
  const { questionnaire, onboardingNotificationTimes } = edition;
  const offeredTimes = OFFERED.map((bucket) => onboardingNotificationTimes[bucket]);
  /** The bucket a time chosen on «Коли нагадати?» is counted in; nothing is `none`. */
  const bucketOf = (time: string | undefined): NotificationTimeBucket =>
    time === undefined
      ? 'none'
      : (OFFERED.find((bucket) => onboardingNotificationTimes[bucket] === time) ?? 'other');
  // Read only while the onboarding is open: a launch after it shows no step.
  const wordId = finished === undefined ? wordOfTheDay.chosen()?.wordId : undefined;
  const word = wordId === undefined ? undefined : await entries.get(wordId);
  const firstWord =
    word?.kind === 'word'
      ? await buildWordCard({
          word,
          // The step's card opens no Word, so the launch reads no Lemmas to link its Synonyms.
          entries: { ...entries, wordIdOfLemma: () => Promise.resolve(undefined) },
        })
      : undefined;
  // The same answer as the switch on «Конфіденційність»: with nothing it governs, no one is asked or told.
  const governed = statisticsGoverned(edition);
  const asksConsent = governed && (await statisticsConsentPending(userState, consent));
  const statisticsLine =
    governed &&
    !asksConsent &&
    edition.isFeatureEnabled('statisticsConsent') &&
    (await sharesStatistics(userState, consent));
  const steps = STEPS.filter((kind) => {
    const feature = STEP_SWITCH[kind];
    return (
      (kind !== 'statisticsConsent' || asksConsent) &&
      (kind !== 'firstWord' || firstWord !== undefined) &&
      (kind !== 'source' || questionnaire.source !== undefined) &&
      (kind !== 'widgetStep' || homeScreenWidgets) &&
      (feature === undefined || edition.isFeatureEnabled(feature))
    );
  });

  function stepAt(index: number): OnboardingStep | undefined {
    const place = { number: index + 1, total: steps.length };
    const kind = steps[index];
    if (kind === undefined) return undefined;
    if (kind === 'welcome') return { kind, ...place, statisticsLine };
    if (
      kind === 'statisticsConsent' ||
      kind === 'voiceStep' ||
      kind === 'playStep' ||
      kind === 'widgetStep'
    )
      return { kind, ...place };
    if (kind === 'firstWord' && firstWord !== undefined) return { kind, ...place, word: firstWord };
    if (kind === 'dailyGoal') {
      return {
        kind,
        ...place,
        goals: edition.dailyGoals.options,
        highlighted: edition.dailyGoals.highlighted,
      };
    }
    if (kind === 'notificationTime') {
      return { kind, ...place, times: offeredTimes, reminder: onboardingNotificationTimes.evening };
    }
    if (kind === 'level') {
      const options = questionnaire.level.filter(
        (option) => !('rarityTest' in option) || edition.isFeatureEnabled('rarityTest'),
      );
      return { kind, ...place, options: options.map(({ id, label }) => ({ id, label })) };
    }
    if (kind === 'why' || kind === 'source') {
      return {
        kind,
        ...place,
        options: (questionnaire[kind] ?? []).map(({ id, label }) => ({ id, label })),
      };
    }
    return undefined;
  }

  /**
   * Counts `step` as viewed, once per time it comes on screen: a reopen of the
   * composition on the step last viewed sends nothing. A failure is never thrown:
   * one to send is lost, one to keep the step is reported.
   */
  async function viewed(step: OnboardingStep): Promise<void> {
    analytics.track('onboardingStepViewed', { step: step.kind }).catch(() => undefined);
    await userState.write(onboardingStepViewed.change(step.kind)).catch(reportError);
  }

  // The welcome is always the first step: no switch leaves it out.
  let state: OnboardingState =
    finished === undefined
      ? {
          status: 'open',
          step: { kind: 'welcome', number: 1, total: steps.length, statisticsLine },
        }
      : { status: 'finished', finishedAt: new Date(finished) };
  if (state.status === 'open' && (await userState.read(onboardingStepViewed)) !== state.step.kind)
    await viewed(state.step);

  function change(changed: OnboardingState): void {
    state = changed;
    subscribers.tell();
  }

  /** Whether a call is ending the step on screen, so every other call does nothing. */
  let ending = false;
  /** Ends the step on screen with `end`, unless another call is ending it or it is finished. */
  async function endStep(end: (step: OnboardingStep) => Promise<void>): Promise<void> {
    if (ending || state.status === 'finished') return;
    ending = true;
    try {
      await end(state.step);
    } finally {
      ending = false;
    }
  }

  async function keepFinished(skipped: boolean): Promise<void> {
    const finishedAt = clock.now();
    // The first week counts from this day.
    await userState.write(
      new Map([
        ...onboardingFinished.change(finishedAt.toISOString()),
        ...firstWeekFrom.change(todayKey(clock)),
        ...onboardingStepViewed.change(undefined),
        // A reader asked the Daily Goal here gets no later Feed Notice for it.
        ...(steps.includes('dailyGoal') ? await dailyGoalAsked(userState) : []),
        ...(await keptOff()),
      ]),
    );
    change({ status: 'finished', finishedAt });
    analytics.track('onboardingFinished', { skipped }).catch(() => undefined);
  }

  /**
   * The switch kept off for a reader asked the Statistics consent who has made
   * no choice, so a later change of the Feature Switch or the region does not
   * turn it on (ADR 0210).
   */
  async function keptOff(): Promise<UserStateChanges> {
    return asksConsent && (await userState.read(shareCounters)) === undefined
      ? shareCounters.change(false)
      : new Map();
  }

  /**
   * Puts `step` on screen, where it takes a tap at once: the record that it
   * was viewed is written behind it, as a device's write can wait seconds
   * (a fresh install's first launch) and a tap held until then was lost.
   */
  function show(step: OnboardingStep): void {
    change({ status: 'open', step });
    void viewed(step);
  }

  /** Goes on from the step of `kind` to the next one, or finishes past the last; the Rarity Test goes on as «Рівень». */
  async function goOn(kind: OnboardingStep['kind']): Promise<void> {
    const step = stepAt(steps.indexOf(kind === 'rarityTest' ? 'level' : kind) + 1);
    if (step === undefined) {
      await keepFinished(false);
      return;
    }
    show(step);
  }

  /** Whether `answerId` is the «Рівень» option that opens the Rarity Test, while the test is on. */
  const opensRarityTest = (answerId: string): boolean =>
    edition.isFeatureEnabled('rarityTest') &&
    questionnaire.level.some((option) => option.id === answerId && 'rarityTest' in option);

  /** Counts the answer on the backend with no reader id while the reader shares; a failure is lost. */
  async function count(question: CountedQuestion, answer: string): Promise<void> {
    if (backend === undefined || !(await sharesStatistics(userState, consent))) return;
    void backend.counters
      .questionnaire({ editionId: edition.id, question, answer })
      .catch(() => undefined);
  }

  /** Counts `none` for the Daily Goal or «Коли нагадати?» when the reader leaves it unanswered. */
  async function countSkipped(kind: OnboardingStep['kind']): Promise<void> {
    if (kind === 'dailyGoal' || kind === 'notificationTime') await count(kind, 'none');
  }

  return {
    get state() {
      return state;
    },
    next: async () => {
      let taken: Promise<void> | undefined;
      await endStep(async ({ kind }) => {
        // «Беру!» takes the first Word, so it is Seen: XP, History and the Daily Goal count it.
        // The step goes on at once, as that write can wait seconds on a fresh install.
        if (kind === 'firstWord') taken = feed.seeWordOfTheDay();
        if (kind === 'statisticsConsent') await userState.write(await keptOff());
        await countSkipped(kind);
        await goOn(kind);
      });
      await taken;
    },
    answer: (answerId) =>
      endStep(async ({ kind, number, total }) => {
        if (kind !== 'level' && kind !== 'why' && kind !== 'source') return;
        const rarityTest = kind === 'level' && opensRarityTest(answerId);
        if (!rarityTest && !(await applyAnswer({ edition, userState, mix }, kind, answerId)))
          return;
        await count(kind, answerId);
        analytics
          .track('questionnaireAnswered', { question: kind, answer: answerId })
          .catch(() => undefined);
        if (rarityTest) show({ kind: 'rarityTest', number, total });
        else await goOn(kind);
      }),
    chooseDailyGoal: (goal) =>
      endStep(async ({ kind }) => {
        if (kind !== 'dailyGoal') return;
        await xpLog.setDailyGoal(goal);
        await count(kind, String(goal));
        await goOn(kind);
      }),
    async chooseNotificationTime(time, reminder, pickedAt) {
      let refused: 'order' | undefined;
      await endStep(async ({ kind }) => {
        if (kind !== 'notificationTime') return;
        refused = await notifications.chooseOnboardingTime(time, reminder, pickedAt);
        if (refused !== undefined) return;
        await count(kind, bucketOf(time));
        await goOn(kind);
      });
      return refused;
    },
    chooseStatistics: (share) =>
      endStep(async ({ kind }) => {
        if (kind !== 'statisticsConsent') return;
        await userState.write(shareCounters.change(share));
        await goOn(kind);
      }),
    finish: () =>
      endStep(async ({ kind }) => {
        await countSkipped(kind);
        await keepFinished(true);
      }),
    back: () =>
      endStep(({ kind }) => {
        const index = steps.indexOf(kind === 'rarityTest' ? 'level' : kind);
        const step = stepAt(kind === 'rarityTest' ? index : index - 1);
        if (step !== undefined) show(step);
        return Promise.resolve();
      }),
    subscribe: subscribers.subscribe,
  };
}
