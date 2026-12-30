import { z } from 'zod';

import { TextSchema } from '../shared';
import { byMixPlaceOf, pluralOf, templateOf } from './shared';

/** A first-week card of days 1 to 6: what the app offers that day. */
const FirstWeekCardSchema = z.strictObject({ title: TextSchema, text: TextSchema });

/** The Feed Notices: Feed cards that are not Entries. */
export const FeedNoticesStringsSchema = z.strictObject({
  /** The Weekly Recap card: its title, dates and «Готово», and the labels of its numbers, which its Share Card takes too. */
  weeklyRecap: z.strictObject({
    title: TextSchema,
    /** The week's dates beside the title, «26.10–1.11»: each day and its month as a number. */
    dates: templateOf('fromDay', 'fromMonth', 'toDay', 'toMonth'),
    /** The label of the Entries Seen in the week. */
    seen: TextSchema,
    /** The label of the Favorites added in the week. */
    saved: TextSchema,
    /** The label of the Known marks set in the week. */
    known: TextSchema,
    /** The label of the Streak. */
    streak: TextSchema,
    /** The label of the XP earned in the week. */
    xp: TextSchema,
    /** The label of the days of the week that met their Daily Goal. */
    goalDays: TextSchema,
    /** «Готово», which folds the card away for its week. */
    done: TextSchema,
    /** The toast once the card is folded away. */
    folded: TextSchema,
    /** The toast's button that brings the folded card back. */
    restore: TextSchema,
    /**
     * What VoiceOver reads for each number, in every plural form the
     * Edition's language has. Takes `{count}`. The Share Card of the recap
     * reads the same.
     */
    spoken: z.strictObject({
      seen: pluralOf(),
      saved: pluralOf(),
      known: pluralOf(),
      streak: pluralOf(),
      xp: pluralOf(),
      goalDays: pluralOf(),
    }),
  }),
  /** Asks about yesterday's Word of the Day: which of three meanings is its own. */
  yesterday: z.strictObject({
    /** «Памʼятаєш учорашнє слово?» */
    title: TextSchema,
    /** Under the options once the right meaning is picked, e.g. «Влучно!». */
    right: TextSchema,
    /** Under the options once a wrong meaning is picked, e.g. «Майже. Наступне вийде.». */
    wrong: TextSchema,
  }),
  /** «Може, на сьогодні досить?», after 50 distinct Seen Entries on a local day. */
  enoughForToday: z.strictObject({
    message: TextSchema,
    /** Under the question. Takes `{n}`, the 50 cards Seen that brought it. */
    body: templateOf('n'),
    /** Hides the card until tomorrow. */
    keepGoing: TextSchema,
  }),
  /** «Ціль дня виконано!», once the reader meets the day's Daily Goal. */
  goalReached: z.strictObject({
    /** Over the card, beside the plate. */
    label: TextSchema,
    /** The slanted plate: the Words Seen of the goal, «{count} / {count} слів». */
    plate: pluralOf(),
    title: TextSchema,
    message: TextSchema,
    /** Over the Words Seen today. */
    collected: TextSchema,
    /** The plate after the first two Words of a goal over three: «+ ще {count} слів». */
    more: pluralOf(),
    /** Under the Streak's number: «дні поспіль», in the form the number takes. */
    streak: z.strictObject({
      one: TextSchema.optional(),
      few: TextSchema.optional(),
      many: TextSchema.optional(),
      other: TextSchema,
    }),
    /** Turns to the next card. */
    next: TextSchema,
  }),
  /** The pre-permission explainer, after the first met Daily Goal and by day 3; «Так» asks the device. */
  notificationExplainer: z.strictObject({
    title: TextSchema,
    message: TextSchema,
    yes: TextSchema,
    /** Turns to the next card without asking, as a swipe past it does. */
    later: TextSchema,
  }),
  /** The one re-ask, 7 days after the explainer was refused. */
  notificationReask: z.strictObject({
    title: TextSchema,
    message: TextSchema,
    yes: TextSchema,
    /** Turns to the next card without asking, as a swipe past it does. */
    later: TextSchema,
  }),
  /** The intro cards of the first week. */
  firstWeek: z.strictObject({
    /** Closes a card for good. */
    close: TextSchema,
    /** The title of the seventh day's card, beside the Streak. */
    lastDayTitle: TextSchema,
    /** The cards of days 1 to 6, in order: Знаю / Не знаю, Гра, Збережене і Колекції, Мікс, Віджет, Перевір себе. */
    days: z.tuple([
      FirstWeekCardSchema,
      FirstWeekCardSchema,
      FirstWeekCardSchema,
      /** Day 4 names where the Mix is. */
      z.strictObject({ title: TextSchema, text: byMixPlaceOf(TextSchema) }),
      /** Day 5 offers the widget where the phone has it, and else what stands in for it. */
      z.strictObject({
        title: TextSchema,
        text: z.strictObject({ widget: TextSchema, noWidget: TextSchema }),
      }),
      FirstWeekCardSchema,
    ]),
    /** The text of the seventh day's card. Takes `{count}`, the Streak. */
    lastDayText: pluralOf(),
    /** The seventh day's text for a reader who hides the Streak, so it names no Streak. */
    lastDayTextNoStreak: TextSchema,
  }),
  /** The level-milestone card at Levels 5, 10 and 20, which suggests and forces nothing (ADR 0066). */
  levelMilestone: z.strictObject({
    /** Its title. Takes `{level}` and `{name}`, the Edition's name for the Level. */
    title: templateOf('level', 'name'),
    /** What it suggests: a wider rarity or a new Category, and where the Mix is. */
    message: byMixPlaceOf(TextSchema),
  }),
  /**
   * The later questions of the questionnaire, each a Feed Notice
   * offered once: the Daily Goal, the interests, the self-rating, the Rarity
   * Test offer and the Mix review. The goals, the Categories and the
   * self-rating options come from the Edition.
   */
  laterQuestions: z.strictObject({
    /** Puts the question off and keeps what it sets as it is. */
    later: TextSchema,
    /** Opens the Rarity Test or the Mix. */
    open: TextSchema,
    /** Sets the Daily Goal or the interests picked. */
    done: TextSchema,
    wordGoalChoice: z.strictObject({ title: TextSchema, text: TextSchema }),
    /** The Word Categories not picked become Hidden Categories; its text says where the Mix brings them back. */
    interests: z.strictObject({ title: TextSchema, text: byMixPlaceOf(TextSchema) }),
    selfRating: z.strictObject({ title: TextSchema }),
    rarityTest: z.strictObject({ title: TextSchema, text: TextSchema }),
    mixReview: z.strictObject({ title: TextSchema, text: TextSchema }),
  }),
  /** The offer to save progress to a reader with no Account, at most twice (spec #1358 story 70). */
  saveProgress: z.strictObject({
    title: TextSchema,
    message: TextSchema,
    /** Opens the Account screen. */
    save: TextSchema,
  }),
  /** The Community Word card. */
  communityWord: z.strictObject({
    title: TextSchema,
    /** How many readers added the Entry to Favorites last week, `{count}`. */
    added: pluralOf(),
    /** In its place while too few readers did to tell their number, e.g. «Вибір читачів». */
    chosen: TextSchema,
    /** The button that opens the Entry: of a Word, and of any other Entry. */
    openWord: TextSchema,
    openEntry: TextSchema,
  }),
});
