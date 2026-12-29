import { z } from 'zod';

import { TextSchema } from '../shared';
import { PluralLabelSchema, PluralSchema, pluralOf, templateOf } from './shared';

/** The texts of the Stats pill and the stats sheet it opens. */
export const StatsStringsSchema = z.strictObject({
  /** The sheet's name, for VoiceOver. */
  title: TextSchema,
  /** What VoiceOver reads for the sheet's close button, e.g. «Закрити». */
  close: TextSchema,
  /** What VoiceOver reads for the Stats pill, e.g. «Серія: 12 днів». Takes `{count}`, the Streak. */
  pillLabel: PluralSchema,
  /** What VoiceOver reads for the Stats pill while the reader hides the Streak, e.g. «Статистика». */
  pillLabelWithoutStreak: TextSchema,
  /**
   * What VoiceOver reads for the goal beside the Streak on the Stats pill (ADR 0244):
   * today's Daily Goal, e.g. «Сьогодні: 3 з 10 слів», and this week's Weekly
   * Goal, e.g. «Цього тижня: 12 з 50 слів». Each takes `{seen}`, the Words
   * Seen, and `{count}`, the goal; the `met` forms are read once it is reached.
   */
  goal: z.strictObject({
    day: pluralOf('seen'),
    week: pluralOf('seen'),
    dayMet: TextSchema,
    weekMet: TextSchema,
  }),
  /**
   * The sheet «Повернути серію?» (ADR 0244): its title, the line under the
   * broken Streak («було до вчора»), the text, the button that returns the
   * Streak, e.g. «Повернути 23 дні» (takes `{count}`), and «Почати нову».
   */
  streakReturn: z.strictObject({
    title: TextSchema,
    until: TextSchema,
    text: TextSchema,
    accept: PluralSchema,
    startNew: TextSchema,
  }),
  /** The word beside the big current Streak, e.g. «днів поспіль». */
  streak: PluralLabelSchema,
  /** The line under it: the Best Streak, e.g. «найкраща серія — 31». Takes `{count}`. */
  bestStreak: templateOf('count'),
  /** The word beside the count of Entries Seen today, e.g. «записів сьогодні». */
  seenToday: PluralLabelSchema,
  /** The label of the Favorites count. */
  favorites: TextSchema,
  /** The word beside the count of unique Entries in Collections, e.g. «запис у Колекціях». */
  inCollections: PluralLabelSchema,
  /** The name over the Best result of each Game Mode played, e.g. «Рекорди в Грі». */
  gameBests: TextSchema,
  /** A Best result out of the mode's Round limit, e.g. «12 з 15». Takes `{n}` and `{total}`. */
  gameBestOf: templateOf('n', 'total'),
  /** The button that closes the sheet and opens the Game tab, e.g. «Грати зараз». */
  playNow: TextSchema,
  /**
   * The row of the Known Entries, e.g. «знаю 120 слів · 12 виправлень · 8 фразеологізмів ·
   * 5 синонімічних рядів · 3 поради».
   * Takes `{counts}`: the Known count of each kind of Entry shown, joined by `knownJoiner`.
   */
  known: templateOf('counts'),
  /** What joins the Known counts in the row of the Known Entries, e.g. « · ». */
  knownJoiner: TextSchema,
  /**
   * The Entries of each kind marked Known, in the row of the Known Entries, e.g. «12 слів»,
   * «3 виправлення», «8 фразеологізмів» (Idioms with place names), «5 синонімічних рядів»,
   * «3 поради». Each takes `{count}`.
   */
  knownByKind: z.strictObject({
    word: PluralSchema,
    correction: PluralSchema,
    idiom: PluralSchema,
    synonymRow: PluralSchema,
    tip: PluralSchema,
  }),
  /**
   * The row of the days by Mood, e.g. «Настрої: ⚡ 3 дні · 🌿 1 день».
   * Takes `{counts}`: the days of each Mood chosen, joined by `knownJoiner`.
   */
  moods: templateOf('counts'),
  /** The days of one Mood in the row of the days by Mood, e.g. «3 дні». Takes `{count}`. */
  moodDays: PluralSchema,
  /** The row of the Entries due for Review today, e.g. «На повторення сьогодні: 4». Takes `{count}`. */
  dueToday: templateOf('count'),
  /** The Active Days calendar under the counts. */
  calendar: z.strictObject({
    /** What VoiceOver reads for the month control, e.g. «Активні дні». */
    label: TextSchema,
    /** The name of the month shown, e.g. «Жовтень 2026». Takes `{month}` and `{year}`. */
    title: templateOf('month', 'year'),
    /** The month names as the title takes them, January first. */
    months: z.array(TextSchema).length(12),
    /** The short weekday names over the grid, Monday first. */
    weekdays: z.array(TextSchema).length(7),
    /** What each look of a day means, under the Profile's calendar. */
    legend: z.strictObject({
      active: TextSchema,
      missed: TextSchema,
      frozen: TextSchema,
      break: TextSchema,
      today: TextSchema,
      future: TextSchema,
    }),
    /** What VoiceOver reads after the month control: how to change the month. */
    hint: TextSchema,
    /**
     * What VoiceOver reads for each day, e.g. «27 жовтня, активний день». Each takes `{day}`
     * and `{month}`: an Active Day, a day missed, today before and after it is an Active Day,
     * and a day still to come.
     */
    days: z.strictObject({
      active: templateOf('day', 'month'),
      missed: templateOf('day', 'month'),
      today: templateOf('day', 'month'),
      todayActive: templateOf('day', 'month'),
      future: templateOf('day', 'month'),
      /** A Break day. */
      break: templateOf('day', 'month'),
      /** A missed day a Streak freeze covered. */
      frozen: templateOf('day', 'month'),
    }),
    /**
     * The line a tap on a day shows: an Active Day, today once
     * active with the Word opened (`{word}`), a day missed and a day to come.
     */
    lines: z.strictObject({
      active: templateOf('day', 'month'),
      today: templateOf('word'),
      missed: templateOf('day', 'month'),
      future: TextSchema,
    }),
  }),
});
