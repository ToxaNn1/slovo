import type { CounterEvent } from '@slovo/contracts';
import type { AnalyticsPeriod, CounterStore } from '@slovo/server-core';
import {
  and,
  asc,
  between,
  desc,
  eq,
  exists,
  gt,
  inArray,
  min,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { Logger } from 'pino';

import { ENTRY_KINDS, TABLES } from '../content/content-records';
import { labelOf } from '../content/content-write';
import type { Database } from '../database/database';
import {
  communityCounterDays,
  communityCounters,
  contentWords,
  favoritesAdds,
  questionnaireAnswerDays,
  questionnaireCounters,
  searchNotFoundCounters,
  statisticsOffCounters,
} from '../database/schema';

/** The counts of use an event may add to, each never taken away. */
const USES = ['seen', 'listened', 'shared', 'gameRight', 'gameWrong'] as const;

/** The most an `integer` column holds: a count of use stops there, never failing its batch. */
const MAX_COUNT = 2147483647;

/** The event with each count of use it left out as zero. */
const usesOf = ({
  entryId,
  known,
  unknown,
  saved,
  seen = 0,
  listened = 0,
  shared = 0,
  gameRight = 0,
  gameWrong = 0,
}: CounterEvent) => ({
  entryId,
  known,
  unknown,
  saved,
  seen,
  listened,
  shared,
  gameRight,
  gameWrong,
});

/**
 * The Community Counters of every Edition and Entry, kept in the
 * `community_counters` table, and their Favorites adds of each ISO week, in
 * `favorites_adds`, and the count of each questionnaire answer, in
 * `questionnaire_counters`; the deltas and the answers of each Kyiv day too,
 * in `community_counter_days` and `questionnaire_answer_days`, which Аналітика
 * reads over a period. A day that fails to be written is logged and lost: it
 * never fails the request it counts. The top Words read their Lemma from
 * `content_words`.
 */
export function createCounterStore({ db }: Database, logger: Logger): CounterStore {
  /** Runs a write of a day's counts, logging and swallowing its failure. */
  async function daily(write: () => Promise<unknown>) {
    try {
      await write();
    } catch (error) {
      logger.warn({ err: error }, 'a day of the Counters was not written');
    }
  }

  /** Whether the id the column holds is a live Entry of the Edition, of any kind. */
  const liveEntry = (editionId: string, entryId: PgColumn | SQL): SQL =>
    or(
      ...ENTRY_KINDS.map((kind) => {
        const table = TABLES[kind];
        return exists(
          db
            .select({ one: sql`1` })
            .from(table)
            .where(
              and(eq(table.editionId, editionId), eq(table.id, entryId), eq(table.retired, false)),
            ),
        );
      }),
    ) ?? sql`false`;

  /** The ids that are live Entries of the Edition: a device counts nothing else. */
  async function liveIds(editionId: string, entryIds: readonly string[]) {
    const ids = sql.join(
      entryIds.map((id) => sql`(${id}::text)`),
      sql`, `,
    );
    const asked = sql`asked.id`;
    const rows = await db.execute<{ id: string }>(
      sql`select asked.id from (values ${ids}) as asked (id) where ${liveEntry(editionId, asked)}`,
    );
    return new Set(rows.rows.map(({ id }) => id));
  }

  /**
   * The text the content database keeps each Entry by, of any kind, in the
   * first of the Editions that holds it; an Entry none holds is not among them.
   */
  async function labelsOf(editionIds: readonly string[], entryIds: readonly string[]) {
    const labels = new Map<string, string>();
    if (entryIds.length === 0) return labels;
    for (const kind of ENTRY_KINDS) {
      const table = TABLES[kind];
      const rows = await db
        .select({ id: table.id, fields: table.fields })
        .from(table)
        .where(and(inArray(table.editionId, [...editionIds]), inArray(table.id, [...entryIds])));
      for (const { id, fields } of rows) {
        if (!labels.has(id)) labels.set(id, labelOf(kind, fields));
      }
    }
    return labels;
  }

  /** The rows of the Editions on the Kyiv days of the period. */
  const inPeriod = (editionIds: readonly string[], { from, to }: AnalyticsPeriod) =>
    and(
      inArray(communityCounterDays.editionId, [...editionIds]),
      between(communityCounterDays.day, from, to),
    );

  return {
    async add(editionId, given, { week, day, weekAdds }) {
      // An id that is no live Entry of the Edition counts nothing, so no one
      // can fill the tables or steer the Community Word with made-up ids.
      const live = await liveIds(
        editionId,
        given.map(({ entryId }) => entryId),
      );
      const events = given.filter(({ entryId }) => live.has(entryId));
      if (events.length === 0) return;
      // Every batch writes its Entries in the order of their ids, so two
      // batches with the same Entries never wait on each other in a circle.
      const sorted = [...events].sort((a, b) => (a.entryId < b.entryId ? -1 : 1));
      const counted = sorted.map(usesOf);
      const entryIds = sorted.map(({ entryId }) => entryId);
      const deltas = sql.join(
        counted.map(
          ({ entryId, known, unknown, saved, seen, listened, shared, gameRight, gameWrong }) =>
            sql`(${entryId}::text, ${known}::integer, ${unknown}::integer, ${saved}::integer,
              ${seen}::integer, ${listened}::integer, ${shared}::integer,
              ${gameRight}::integer, ${gameWrong}::integer)`,
        ),
        sql`, `,
      );
      const { known, unknown, saved } = communityCounters;
      /** `column = column + deltas.<column>` for each count of use, stopping at the most the column holds. */
      const usesAdded = sql.join(
        USES.map((use) => {
          const name = sql.identifier(communityCounters[use].name);
          return sql`${name} = least(${communityCounters[use]}::bigint + deltas.${name}, ${MAX_COUNT})`;
        }),
        sql`, `,
      );
      // An Entry is named once in a batch, so each saved +1 it names is one add.
      const named = new Set(weekAdds);
      const added = counted.filter(({ entryId, saved }) => saved === 1 && named.has(entryId));
      // One transaction, so a batch is counted whole or not at all: a row of
      // zeros for each Entry not counted yet, its rows locked in order, then
      // each delta added, no count going below zero, then the week's adds.
      await db.transaction(async (tx) => {
        await tx
          .insert(communityCounters)
          .values(entryIds.map((entryId) => ({ editionId, entryId })))
          .onConflictDoNothing();
        // An update takes its rows in an order of the plan's choosing, so the
        // rows are locked first, in the order of the ids ("C" compares code
        // points, as the sort above does for these ids).
        await tx
          .select({ entryId: communityCounters.entryId })
          .from(communityCounters)
          .where(
            and(
              eq(communityCounters.editionId, editionId),
              inArray(communityCounters.entryId, entryIds),
            ),
          )
          .orderBy(sql`${communityCounters.entryId} collate "C"`)
          .for('update');
        await tx.execute(sql`
          update ${communityCounters}
          set ${sql.identifier(known.name)} = greatest(0, ${known} + deltas.known),
              ${sql.identifier(unknown.name)} = greatest(0, ${unknown} + deltas.unknown),
              ${sql.identifier(saved.name)} = greatest(0, ${saved} + deltas.saved),
              ${usesAdded}
          from (values ${deltas}) as deltas (entry_id, known, unknown, saved,
            seen, listened, shared, game_right, game_wrong)
          where ${communityCounters.editionId} = ${editionId}
            and ${communityCounters.entryId} = deltas.entry_id`);
        if (added.length === 0) return;
        await tx
          .insert(favoritesAdds)
          .values(added.map(({ entryId }) => ({ editionId, week, entryId, adds: 1 })))
          .onConflictDoUpdate({
            target: [favoritesAdds.editionId, favoritesAdds.week, favoritesAdds.entryId],
            set: { adds: sql`${favoritesAdds.adds} + 1` },
          });
      });
      // In the order of the ids, as above, so two batches never wait in a circle.
      const days = communityCounterDays;
      await daily(() =>
        db
          .insert(days)
          .values(counted.map((counts) => ({ editionId, day, ...counts })))
          .onConflictDoUpdate({
            target: [days.editionId, days.day, days.entryId],
            set: {
              known: sql`${days.known} + excluded.known`,
              unknown: sql`${days.unknown} + excluded.unknown`,
              saved: sql`${days.saved} + excluded.saved`,
              seen: sql`least(${days.seen}::bigint + excluded.seen, ${MAX_COUNT})`,
              listened: sql`least(${days.listened}::bigint + excluded.listened, ${MAX_COUNT})`,
              shared: sql`least(${days.shared}::bigint + excluded.shared, ${MAX_COUNT})`,
              gameRight: sql`least(${days.gameRight}::bigint + excluded.game_right, ${MAX_COUNT})`,
              gameWrong: sql`least(${days.gameWrong}::bigint + excluded.game_wrong, ${MAX_COUNT})`,
            },
          }),
      );
    },

    async read(editionId, entryIds) {
      const { entryId, known, unknown, saved } = communityCounters;
      return db
        .select({ entryId, known, unknown, saved })
        .from(communityCounters)
        .where(and(eq(communityCounters.editionId, editionId), inArray(entryId, [...entryIds])));
    },

    async mostAdded(editionId, week) {
      const [mostAdded] = await db
        .select({ entryId: favoritesAdds.entryId, adds: favoritesAdds.adds })
        .from(favoritesAdds)
        .where(
          and(
            eq(favoritesAdds.editionId, editionId),
            eq(favoritesAdds.week, week),
            // An Entry retired since its adds is no Community Word.
            liveEntry(editionId, favoritesAdds.entryId),
          ),
        )
        // The "C" collation compares code points, whatever the database's locale.
        .orderBy(desc(favoritesAdds.adds), asc(sql`${favoritesAdds.entryId} collate "C"`))
        .limit(1);
      return mostAdded;
    },

    async totals(editionIds, period) {
      if (editionIds.length === 0) return { known: 0, unknown: 0, saved: 0 };
      // Each Entry's sum of the period, never below zero, then summed.
      const perEntry = db
        .select({
          known: sql<number>`greatest(0, sum(${communityCounterDays.known}))`.as('known'),
          unknown: sql<number>`greatest(0, sum(${communityCounterDays.unknown}))`.as('unknown'),
          saved: sql<number>`greatest(0, sum(${communityCounterDays.saved}))`.as('saved'),
        })
        .from(communityCounterDays)
        .where(inPeriod(editionIds, period))
        .groupBy(communityCounterDays.editionId, communityCounterDays.entryId)
        .as('per_entry');
      const [row] = await db
        .select({
          known: sql<number>`coalesce(sum(${perEntry.known}), 0)::integer`,
          unknown: sql<number>`coalesce(sum(${perEntry.unknown}), 0)::integer`,
          saved: sql<number>`coalesce(sum(${perEntry.saved}), 0)::integer`,
        })
        .from(perEntry);
      return row ?? { known: 0, unknown: 0, saved: 0 };
    },

    async topWords(editionIds, period, limit) {
      if (editionIds.length === 0) return { known: [], unknown: [], saved: [] };
      const lemma = sql<string>`${contentWords.fields}->>'lemma'`;
      const days = communityCounterDays;
      const topOf = async (mark: 'known' | 'unknown' | 'saved') => {
        const count = sql<number>`sum(${days[mark]})::integer`;
        return (
          db
            .select({ entryId: days.entryId, lemma, count })
            .from(days)
            // Only a Word has a row in content_words, so an Entry of another kind drops out.
            .innerJoin(
              contentWords,
              and(eq(contentWords.editionId, days.editionId), eq(contentWords.id, days.entryId)),
            )
            .where(inPeriod(editionIds, period))
            .groupBy(days.entryId, lemma)
            .having(gt(count, 0))
            // The "C" collation compares code points, whatever the database's locale.
            .orderBy(desc(count), asc(sql`${days.entryId} collate "C"`))
            .limit(limit)
        );
      };
      const [known, unknown, saved] = await Promise.all([
        topOf('known'),
        topOf('unknown'),
        topOf('saved'),
      ]);
      return { known, unknown, saved };
    },

    async topEntries(editionIds, period, limit) {
      if (editionIds.length === 0) return { seen: [], listened: [], shared: [] };
      const days = communityCounterDays;
      const topOf = async (use: 'seen' | 'listened' | 'shared') => {
        const count = sql<number>`sum(${days[use]})::integer`;
        const rows = await db
          .select({ entryId: days.entryId, count })
          .from(days)
          .where(inPeriod(editionIds, period))
          .groupBy(days.entryId)
          .having(gt(count, 0))
          // The "C" collation compares code points, whatever the database's locale.
          .orderBy(desc(count), asc(sql`${days.entryId} collate "C"`))
          .limit(limit);
        const labels = await labelsOf(
          editionIds,
          rows.map(({ entryId }) => entryId),
        );
        return rows.map(({ entryId, count }) => ({
          entryId,
          label: labels.get(entryId) ?? entryId,
          count,
        }));
      };
      const [seen, listened, shared] = await Promise.all([
        topOf('seen'),
        topOf('listened'),
        topOf('shared'),
      ]);
      return { seen, listened, shared };
    },

    async gameAnswers(editionIds, period, minAnswers, limit) {
      if (editionIds.length === 0) return [];
      const lemma = sql<string>`${contentWords.fields}->>'lemma'`;
      const days = communityCounterDays;
      const right = sql<number>`sum(${days.gameRight})::integer`;
      const wrong = sql<number>`sum(${days.gameWrong})::integer`;
      return (
        db
          .select({ entryId: days.entryId, lemma, right, wrong })
          .from(days)
          // Only a Word has a row in content_words, so an Entry of another kind drops out.
          .innerJoin(
            contentWords,
            and(eq(contentWords.editionId, days.editionId), eq(contentWords.id, days.entryId)),
          )
          .where(inPeriod(editionIds, period))
          .groupBy(days.entryId, lemma)
          .having(sql`${right} + ${wrong} >= ${minAnswers}`)
          // The "C" collation compares code points, whatever the database's locale.
          .orderBy(
            asc(sql`${right}::float / (${right} + ${wrong})`),
            desc(sql`${right} + ${wrong}`),
            asc(sql`${days.entryId} collate "C"`),
          )
          .limit(limit)
      );
    },

    async weeklyAdds(editionIds, fromWeek, toWeek, perWeek) {
      if (editionIds.length === 0) return [];
      const lemma = sql<string>`${contentWords.fields}->>'lemma'`;
      const adds = sql<number>`sum(${favoritesAdds.adds})::integer`;
      const summed = db
        .select({
          week: favoritesAdds.week,
          entryId: favoritesAdds.entryId,
          lemma: sql<string>`${lemma}`.as('lemma'),
          adds: sql<number>`${adds}`.as('adds'),
          // The "C" collation compares code points, whatever the database's locale.
          place: sql<number>`row_number() over (partition by ${favoritesAdds.week}
            order by ${adds} desc, ${favoritesAdds.entryId} collate "C")`.as('place'),
        })
        .from(favoritesAdds)
        // Only a Word has a row in content_words, so an Entry of another kind drops out.
        .innerJoin(
          contentWords,
          and(
            eq(contentWords.editionId, favoritesAdds.editionId),
            eq(contentWords.id, favoritesAdds.entryId),
          ),
        )
        .where(
          and(
            inArray(favoritesAdds.editionId, [...editionIds]),
            between(favoritesAdds.week, fromWeek, toWeek),
          ),
        )
        .groupBy(favoritesAdds.week, favoritesAdds.entryId, lemma)
        .as('summed');
      const rows = await db
        .select({
          week: summed.week,
          entryId: summed.entryId,
          lemma: summed.lemma,
          adds: summed.adds,
        })
        .from(summed)
        .where(sql`${summed.place} <= ${perWeek}`)
        .orderBy(desc(summed.week), asc(summed.place));
      const weeks = new Map<string, { entryId: string; lemma: string; adds: number }[]>();
      for (const { week, ...word } of rows) {
        const words = weeks.get(week) ?? [];
        words.push(word);
        weeks.set(week, words);
      }
      return [...weeks].map(([week, words]) => ({ week, words }));
    },

    async answers(editionIds, { from, to }) {
      if (editionIds.length === 0) return [];
      const { question, answer, count, editionId, day } = questionnaireAnswerDays;
      return db
        .select({ question, answer, count: sql<number>`sum(${count})::integer` })
        .from(questionnaireAnswerDays)
        .where(and(inArray(editionId, [...editionIds]), between(day, from, to)))
        .groupBy(question, answer)
        .orderBy(asc(question), asc(answer));
    },

    async countedFrom(editionIds, counted) {
      if (editionIds.length === 0) return undefined;
      const table = counted === 'counters' ? communityCounterDays : questionnaireAnswerDays;
      const [row] = await db
        .select({ first: min(table.day) })
        .from(table)
        .where(inArray(table.editionId, [...editionIds]));
      return row?.first ?? undefined;
    },

    async addAnswer(editionId, question, answer, day) {
      await db
        .insert(questionnaireCounters)
        .values({ editionId, question, answer, count: 1 })
        .onConflictDoUpdate({
          target: [
            questionnaireCounters.editionId,
            questionnaireCounters.question,
            questionnaireCounters.answer,
          ],
          set: { count: sql`${questionnaireCounters.count} + 1` },
        });
      const days = questionnaireAnswerDays;
      await daily(() =>
        db
          .insert(days)
          .values({ editionId, day, question, answer, count: 1 })
          .onConflictDoUpdate({
            target: [days.editionId, days.day, days.question, days.answer],
            set: { count: sql`${days.count} + 1` },
          }),
      );
    },

    async addStatisticsOff(editionId, day) {
      await db
        .insert(statisticsOffCounters)
        .values({ editionId, day, count: 1 })
        .onConflictDoUpdate({
          target: [statisticsOffCounters.editionId, statisticsOffCounters.day],
          set: { count: sql`${statisticsOffCounters.count} + 1` },
        });
    },

    async statisticsOffs(editionIds, { from, to }) {
      if (editionIds.length === 0) return 0;
      const { editionId, day, count } = statisticsOffCounters;
      const [row] = await db
        .select({ total: sql<number>`coalesce(sum(${count}), 0)::integer` })
        .from(statisticsOffCounters)
        .where(and(inArray(editionId, [...editionIds]), between(day, from, to)));
      return row?.total ?? 0;
    },

    async addSearchNotFound(editionId, word, day) {
      await db
        .insert(searchNotFoundCounters)
        .values({ editionId, day, word, count: 1 })
        .onConflictDoUpdate({
          target: [
            searchNotFoundCounters.editionId,
            searchNotFoundCounters.day,
            searchNotFoundCounters.word,
          ],
          set: { count: sql`${searchNotFoundCounters.count} + 1` },
        });
    },

    async searchNotFound(editionIds, { from, to }, limit) {
      if (editionIds.length === 0) return [];
      const { editionId, day, word, count } = searchNotFoundCounters;
      const total = sql<number>`sum(${count})::integer`;
      return db
        .select({ word, count: total })
        .from(searchNotFoundCounters)
        .where(and(inArray(editionId, [...editionIds]), between(day, from, to)))
        .groupBy(word)
        .orderBy(desc(total), word)
        .limit(limit);
    },
  };
}
