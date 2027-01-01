import { z } from 'zod';

import { TextSchema } from '../shared';
import { templateOf } from './shared';

/**
 * The texts of the onboarding: the welcome, the first Word, «Як
 * добре ти знаєш мову?» and «Навіщо», and the Daily Goal.
 */
export const OnboardingStringsSchema = z.strictObject({
  /** Goes on to the next step without an answer; on the last step it ends the onboarding. */
  skip: TextSchema,
  /** The quiet exit beside «Пропустити» on the steps between the first and the last: ends the onboarding at once. */
  exit: TextSchema,
  /** The quiet «Пізніше» under a step's main button, which goes on without it. */
  later: TextSchema,
  /** What VoiceOver reads on a step's dots, e.g. «Крок 2 з 4». Takes `{step}` and `{total}`. */
  stepLabel: templateOf('step', 'total'),
  /** Step 1. */
  welcome: z.strictObject({
    /** The word the step shouts large on its red top. */
    shout: TextSchema,
    /** The Edition's promise. */
    title: TextSchema,
    subtitle: TextSchema,
    start: TextSchema,
    /** The one honest line for a reader not asked (ADR 0210): the anonymous statistics are on, and where to turn them off. */
    statistics: TextSchema,
  }),
  /** The Statistics consent of a reader to ask (ADR 0210): two equal choices, no going on without one. */
  statisticsConsent: z.strictObject({
    /** The word the step shouts large on its red top. */
    shout: TextSchema,
    title: TextSchema,
    subtitle: TextSchema,
    /** Turns «Ділитися анонімною статистикою» on. */
    allow: TextSchema,
    /** Leaves it off. */
    deny: TextSchema,
  }),
  /** Today's Word of the Day on its card, the reader's first Word. */
  firstWord: z.strictObject({
    /** The word the step shouts large on its red top. */
    shout: TextSchema,
    title: TextSchema,
    next: TextSchema,
  }),
  /** «ГОЛОС»: the Narrator Voices to pick from, each read on a tap; «ОБИРАЮ» goes on. */
  voiceStep: z.strictObject({
    /** The word the step shouts large on its red top. */
    shout: TextSchema,
    title: TextSchema,
    subtitle: TextSchema,
    next: TextSchema,
  }),
  /** «ГРАЙ!»: the Games in one screen; «Далі» goes on. */
  playStep: z.strictObject({
    /** The word the step shouts large on its red top. */
    shout: TextSchema,
    title: TextSchema,
    subtitle: TextSchema,
    next: TextSchema,
  }),
  /** «Як добре ти знаєш мову?»: its options are the Edition's questionnaire; «Пізніше» goes on without an answer. */
  level: z.strictObject({
    /** The word the step shouts large on its red top. */
    shout: TextSchema,
    title: TextSchema,
  }),
  /** «Навіщо»: its options are the Edition's questionnaire. */
  why: z.strictObject({
    /** The word the step shouts large on its red top. */
    shout: TextSchema,
    title: TextSchema,
  }),
  /** «Звідки ви дізналися?»: its options are the Edition's questionnaire. */
  source: z.strictObject({
    /** The word the step shouts large on its red top. */
    shout: TextSchema,
    title: TextSchema,
    /** The label of the questionnaire's `app-store` option on Android, whose store is Google Play. */
    googlePlay: TextSchema,
  }),
  /** The Daily Goal, picked from the goals in XP. */
  dailyGoal: z.strictObject({
    /** The word the step shouts large on its red top. */
    shout: TextSchema,
    title: TextSchema,
    subtitle: TextSchema,
    /** The unit under each goal's number. */
    unit: TextSchema,
    /** Sets the goal on screen and ends the onboarding. */
    done: TextSchema,
  }),
  /** «Коли нагадати?»: a chip per time the Core offers, «Інший час» and «Без нагадувань». */
  notificationTime: z.strictObject({
    /** The word the step shouts large on its red top. */
    shout: TextSchema,
    title: TextSchema,
    /** The row of the Word of the Day's time, e.g. «Слово дня». */
    word: TextSchema,
    /** The line under it, e.g. «Зранку, щоб почати день». */
    wordLine: TextSchema,
    /** The switch row of the Reminder, e.g. «Вечірнє нагадування». */
    reminder: TextSchema,
    /** The line under it, e.g. «Якщо за день не було слова». */
    reminderLine: TextSchema,
    /** The row of the Reminder's time while it is on, e.g. «Час увечері». */
    reminderTime: TextSchema,
    /** Keeps the times and goes on. */
    done: TextSchema,
    /** The line «Готово» shows for a Reminder at or before the Word, which keeps the step. */
    orderHint: TextSchema,
    /** Leaves no Notification time. */
    none: TextSchema,
  }),
  /**
   * «НА ВИДУ!», the last step where the platform has widgets: a widget drawn
   * with a Word of the Edition, «Показати, як», which opens the widget how-to,
   * and «Пізніше».
   */
  widgetStep: z.strictObject({
    shout: TextSchema,
    title: TextSchema,
    /** The line under the title, over the drawn widget. */
    line: TextSchema,
    /** Opens Settings › «Віджети» and finishes the onboarding. */
    show: TextSchema,
    /** The Word the drawn widget shows: a real Word of the Edition, its Lemma with the Stress and its Definition. */
    sample: z.strictObject({ lemma: TextSchema, definition: TextSchema }),
  }),
});
