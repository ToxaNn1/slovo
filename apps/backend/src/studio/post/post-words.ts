import type { Gender, PartOfSpeech, Word } from '@slovo/contracts';
import type { PostWordDraft } from '@slovo/contracts/studio';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { contentWords, studioPosts } from '../../database/schema';
import { STUDIO_EDITION_ID } from '../library/words';

/** The UA Edition's names of the parts of speech (`wordCard.partsOfSpeech.*.full` in its strings). */
export const PART_OF_SPEECH: Record<PartOfSpeech, string> = {
  noun: 'іменник',
  verb: 'дієслово',
  adjective: 'прикметник',
  adverb: 'прислівник',
  pronoun: 'займенник',
  numeral: 'числівник',
  preposition: 'прийменник',
  conjunction: 'сполучник',
  particle: 'частка',
  interjection: 'вигук',
};

/** And of the genders (`wordCard.genders.*.full`). */
export const GENDER: Record<Gender, string> = {
  masculine: 'чоловічий рід',
  feminine: 'жіночий рід',
  neuter: 'середній рід',
  common: 'спільний рід',
  'plural-only': 'лише множина',
};

/** An example longer than this reads badly on a slide: a shorter one is taken first. */
const SHORT_EXAMPLE = 160;
const MEANING_CHARS = 400;
const EXAMPLE_CHARS = 398;

/** The example a slide shows: a short one with its author first, then a short one, then the first. */
function exampleOf(examples: Word['examples']) {
  const rank = (example: Word['examples'][number]) =>
    (example.text.length > SHORT_EXAMPLE ? 2 : 0) + (example.author === undefined ? 1 : 0);
  return examples.reduce<Word['examples'][number] | undefined>(
    (best, example) => (best === undefined || rank(example) < rank(best) ? example : best),
    undefined,
  );
}

/** A Word slide's texts from the Entry, as the owner starts editing them. */
export function draftOf(wordId: string, fields: Word): PostWordDraft {
  const example = exampleOf(fields.examples);
  // A line of dialogue starts with its dash; on a slide the quote marks carry it.
  const quote = example?.text.replace(/^[–—-]\s*/, '').slice(0, EXAMPLE_CHARS);
  return {
    wordId,
    rarity: fields.rarity,
    word: {
      word: fields.lemma,
      stress: fields.stress[0] ?? 0,
      pos: [
        PART_OF_SPEECH[fields.partOfSpeech],
        ...(fields.gender === undefined ? [] : [GENDER[fields.gender]]),
      ].join(', '),
      meaning: (fields.shortDefinition ?? fields.primaryDefinition).slice(0, MEANING_CHARS),
      example: quote === undefined ? '' : `«${quote}»`,
      author: example?.author ?? '',
    },
  };
}

const live = and(eq(contentWords.editionId, STUDIO_EDITION_ID), eq(contentWords.retired, false));

/** The drafts of live Words of the studio's Edition, in the order of the ids; unknown ids are left out. */
export async function draftsOf({ db }: Database, wordIds: readonly string[]) {
  if (wordIds.length === 0) return [];
  const rows = await db
    .select({ id: contentWords.id, fields: contentWords.fields })
    .from(contentWords)
    .where(and(live, inArray(contentWords.id, [...wordIds])));
  const byId = new Map(rows.map((row) => [row.id, row.fields]));
  return wordIds.flatMap((id) => {
    const fields = byId.get(id);
    return fields === undefined ? [] : [draftOf(id, fields)];
  });
}

/** One Word the writer may pick: what it needs to judge it, and no more. */
export interface Candidate {
  readonly wordId: string;
  readonly lemma: string;
  readonly rarity: number;
  readonly categoryId: string;
  readonly meaning: string;
}

/** The most Words the writer is shown: those of the theme first, then the rest of the base. */
export const CANDIDATES = 300;
const CANDIDATE_MEANING_CHARS = 90;

/**
 * The theme's stems: its words of three letters or more, a longer one cut by
 * its last two letters, so «тварини» finds «тварина» and «птахи» finds «птах».
 */
export function themeStems(theme: string): string[] {
  const words = theme.toLocaleLowerCase('uk').match(/[\p{L}ʼ'-]{3,}/gu) ?? [];
  return [
    ...new Set(words.map((word) => (Array.from(word).length > 4 ? word.slice(0, -2) : word))),
  ];
}

/**
 * The live Words of the studio's Edition the writer picks from: those whose
 * Lemma, Definitions or category hold a stem of the theme first (the most
 * stems first), then every other live Word, so a theme the definitions never
 * name («тварини» for a bird) still finds its Words. A Word an earlier «Пост»
 * showed is left out.
 */
export async function candidatesFor(database: Database, theme: string): Promise<Candidate[]> {
  const { db } = database;
  const text = sql`lower(concat_ws(' ', ${contentWords.fields}->>'lemma', ${contentWords.fields}->>'primaryDefinition', ${contentWords.fields}->>'shortDefinition', ${contentWords.fields}->>'categoryId'))`;
  const stems = themeStems(theme);
  const hits =
    stems.length === 0
      ? sql<number>`0`
      : sql<number>`(${sql.join(
          stems.map(
            (stem) =>
              sql`(case when ${text} like ${`%${stem.replace(/[\\%_]/g, (c) => `\\${c}`)}%`} then 1 else 0 end)`,
          ),
          sql` + `,
        )})`;
  const [rows, posted] = await Promise.all([
    db
      .select({ wordId: contentWords.id, fields: contentWords.fields, hits })
      .from(contentWords)
      .where(live)
      .orderBy(desc(hits), asc(sql`${contentWords.fields}->>'lemma'`)),
    db.select({ carousel: studioPosts.carousel }).from(studioPosts),
  ]);
  const shown = new Set(
    posted.flatMap(({ carousel }) =>
      carousel.words.map(({ word }) => word.toLocaleLowerCase('uk')),
    ),
  );
  return rows
    .filter(({ fields }) => !shown.has(fields.lemma.toLocaleLowerCase('uk')))
    .slice(0, CANDIDATES)
    .map(({ wordId, fields }) => ({
      wordId,
      lemma: fields.lemma,
      rarity: fields.rarity,
      categoryId: fields.categoryId,
      meaning: (fields.shortDefinition ?? fields.primaryDefinition).slice(
        0,
        CANDIDATE_MEANING_CHARS,
      ),
    }));
}
