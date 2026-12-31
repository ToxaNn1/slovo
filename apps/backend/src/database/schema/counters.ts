import { date, integer, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';

/**
 * The Community Counters: one row per Edition and Entry with its
 * totals, each never below zero. A row holds no reader, IP address, device id
 * or Account, and there is no per-reader row, so nothing links two changes to
 * one reader.
 */
export const communityCounters = pgTable(
  'community_counters',
  {
    editionId: text('edition_id').notNull(),
    /** The id of the Entry counted, of any kind. */
    entryId: text('entry_id').notNull(),
    /** The readers who marked the Entry Known. */
    known: integer('known').notNull().default(0),
    /** The readers who marked the Entry Unknown. */
    unknown: integer('unknown').notNull().default(0),
    /** The readers who keep the Entry in their Favorites. */
    saved: integer('saved').notNull().default(0),
    /** The times the Entry was seen, of every reader. */
    seen: integer('seen').notNull().default(0),
    /** The times its Pronunciation was listened to. */
    listened: integer('listened').notNull().default(0),
    /** The times it was shared. */
    shared: integer('shared').notNull().default(0),
    /** The right answers about it in a Game. */
    gameRight: integer('game_right').notNull().default(0),
    /** The wrong answers about it in a Game. */
    gameWrong: integer('game_wrong').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.entryId] })],
);

/**
 * The Favorites adds of each Edition, Entry and ISO week (UTC), for the
 * Community Word: a week's adds only grow, since a Favorite removed
 * takes nothing from the week it was added in. Like the Community Counters, a
 * row holds no reader.
 */
export const favoritesAdds = pgTable(
  'favorites_adds',
  {
    editionId: text('edition_id').notNull(),
    /** The ISO week the adds arrived in, by its Monday (UTC). */
    week: date('week', { mode: 'string' }).notNull(),
    /** The id of the Entry added, of any kind. */
    entryId: text('entry_id').notNull(),
    /** The Favorites adds of the Entry in the week. */
    adds: integer('adds').notNull(),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.week, table.entryId] })],
);

/**
 * The count of each answer to the onboarding questionnaire of each Edition
 * (ADR 0068): totals only, with no row and no column that names a reader.
 */
export const questionnaireCounters = pgTable(
  'questionnaire_counters',
  {
    editionId: text('edition_id').notNull(),
    /** The question answered: `level`, `why` or `source` (the rows of `who`, its name before, are kept). */
    question: text('question').notNull(),
    /** The id of the option chosen. */
    answer: text('answer').notNull(),
    /** The readers who chose it. */
    count: integer('count').notNull(),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.question, table.answer] })],
);

/**
 * The Community Counters deltas of each Edition, Kyiv day and Entry, beside
 * the totals of all time in `community_counters`, so Аналітика reads them over
 * a period. A day's delta may be below zero: a mark taken off. Totals only,
 * with no row and no column that names a reader (ADR 0068, 0163).
 */
export const communityCounterDays = pgTable(
  'community_counter_days',
  {
    editionId: text('edition_id').notNull(),
    /** The Kyiv day the deltas arrived on. */
    day: date('day', { mode: 'string' }).notNull(),
    /** The id of the Entry counted, of any kind. */
    entryId: text('entry_id').notNull(),
    known: integer('known').notNull().default(0),
    unknown: integer('unknown').notNull().default(0),
    saved: integer('saved').notNull().default(0),
    seen: integer('seen').notNull().default(0),
    listened: integer('listened').notNull().default(0),
    shared: integer('shared').notNull().default(0),
    gameRight: integer('game_right').notNull().default(0),
    gameWrong: integer('game_wrong').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.day, table.entryId] })],
);

/**
 * The questionnaire answers of each Edition and Kyiv day, beside the totals
 * of all time in `questionnaire_counters`, so Аналітика reads them over a
 * period. Totals only, with no row and no column that names a reader (ADR 0068).
 */
export const questionnaireAnswerDays = pgTable(
  'questionnaire_answer_days',
  {
    editionId: text('edition_id').notNull(),
    /** The Kyiv day the answers arrived on. */
    day: date('day', { mode: 'string' }).notNull(),
    question: text('question').notNull(),
    /** The id of the option chosen. */
    answer: text('answer').notNull(),
    /** The readers who chose it on the day. */
    count: integer('count').notNull(),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.day, table.question, table.answer] })],
);

/**
 * The switch-offs of «Ділитися анонімною статистикою» of each Edition and day
 * (UTC), one for each unit the app sends when the reader turns it off (ADR
 * 0163): counts only, with no row and no column that names a reader.
 */
export const statisticsOffCounters = pgTable(
  'statistics_off_counters',
  {
    editionId: text('edition_id').notNull(),
    /** The Kyiv day the switch-offs arrived on. */
    day: date('day', { mode: 'string' }).notNull(),
    /** The switch-offs of the day. */
    count: integer('count').notNull(),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.day] })],
);

/**
 * The queries Search found nothing for, of each Edition, Kyiv day and word,
 * lower-cased: counts only, with no row and no column that names a reader.
 */
export const searchNotFoundCounters = pgTable(
  'search_not_found_counters',
  {
    editionId: text('edition_id').notNull(),
    /** The Kyiv day the queries arrived on. */
    day: date('day', { mode: 'string' }).notNull(),
    /** The query, one word of the Edition's letters, lower-cased. */
    word: text('word').notNull(),
    /** The queries of the day. */
    count: integer('count').notNull(),
  },
  (table) => [primaryKey({ columns: [table.editionId, table.day, table.word] })],
);
