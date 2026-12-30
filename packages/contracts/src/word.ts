import { z } from 'zod';

import { CorrectionIdSchema } from './correction';
import { OriginLanguageSchema } from './origin-language';
import {
  distractorIdsSchema,
  DistractorsCheckedOnSchema,
  KebabCaseIdSchema,
  OutOfGameSchema,
  hasNoRepeats,
  refuseOwnDistractor,
  RaritySchema,
  SourceOutputSchema,
  SourceSchema,
  EntryTextSchema,
  WordIdSchema,
} from './shared';

/**
 * Language-agnostic part-of-speech codes. Editions supply the display labels.
 */
export const PartOfSpeechSchema = z.enum([
  'noun',
  'verb',
  'adjective',
  'adverb',
  'pronoun',
  'numeral',
  'preposition',
  'conjunction',
  'particle',
  'interjection',
]);

export type PartOfSpeech = z.infer<typeof PartOfSpeechSchema>;

/**
 * Language-agnostic grammatical gender codes, carried by nouns only.
 * `plural-only` marks pluralia tantum: nouns with only a plural form, and so
 * no gender of their own.
 */
export const GenderSchema = z.enum(['masculine', 'feminine', 'neuter', 'common', 'plural-only']);

export type Gender = z.infer<typeof GenderSchema>;

/**
 * Language-agnostic verb aspect codes, carried by verbs only: `both` marks a
 * verb of both aspects. Editions without verb aspect leave it out.
 */
export const AspectSchema = z.enum(['perfective', 'imperfective', 'both']);

export type Aspect = z.infer<typeof AspectSchema>;

/** Register labels a dictionary puts on a Word. */
export const RegisterSchema = z.enum(['archaic', 'dialectal', 'bookish', 'colloquial']);

export type Register = z.infer<typeof RegisterSchema>;

export { WordIdSchema };

/** A sentence showing the Word in use, with its author when the source names one. */
const exampleShape = {
  text: EntryTextSchema,
  author: EntryTextSchema.optional(),
};

export const ExampleSchema = z.strictObject(exampleShape);

/** An Example as an output carries it, open to later fields (ADR 0031). */
export const ExampleOutputSchema = z.object(exampleShape);

export type Example = z.infer<typeof ExampleSchema>;

/**
 * The most characters a Short Definition holds, and the length of a primary
 * Definition above which a Word may carry one (ADR 0211).
 */
export const SHORT_DEFINITION_MAX_LENGTH = 80;

// The rarities live with the shared schemas, so the Edition's default Mix can name them.
export { RARITIES, RaritySchema, type Rarity } from './shared';

// The fields of a Word, with its nested schemas strict for content and open for outputs.
const wordShape = (
  example: typeof ExampleSchema | typeof ExampleOutputSchema,
  source: typeof SourceSchema | typeof SourceOutputSchema,
) => ({
  kind: z.literal('word').default('word'),
  id: WordIdSchema,
  lemma: EntryTextSchema.refine(
    (lemma) => lemma === lemma.normalize('NFC'),
    'Expected the Lemma in Unicode NFC, with every letter composed',
  ),
  stress: z
    .array(z.int().nonnegative())
    .refine(
      (positions) => positions.every((position, i) => position > (positions[i - 1] ?? -1)),
      'Expected Stress positions in ascending order without repeats',
    )
    .default([]),
  partOfSpeech: PartOfSpeechSchema,
  gender: GenderSchema.optional(),
  aspect: AspectSchema.optional(),
  primaryDefinition: EntryTextSchema,
  shortDefinition: EntryTextSchema.optional(),
  extraDefinitions: z.array(EntryTextSchema).default([]),
  examples: z.array(example).default([]),
  synonyms: z.array(EntryTextSchema).default([]),
  antonyms: z.array(EntryTextSchema).default([]),
  etymology: EntryTextSchema.optional(),
  registers: z
    .array(RegisterSchema)
    .refine(hasNoRepeats, 'Register labels must not repeat')
    .default([]),
  region: EntryTextSchema.optional(),
  history: EntryTextSchema.optional(),
  origin: OriginLanguageSchema.shape.code.optional(),
  illustration: z
    .string()
    .regex(/^[^./\\][^/\\]*$/, 'Expected a file name in the illustrations, not a path')
    .optional(),
  categoryId: z.string().min(1),
  /**
   * The Word's Subcategory within its Category (ADR 0239), one of the
   * Category's `subcategories` in the Edition config; none leaves the Word
   * in its Category alone. The content rule `subcategory` checks it.
   */
  subcategoryId: KebabCaseIdSchema.optional(),
  rarity: RaritySchema,
  sources: z.array(source).min(1),
  correctionIds: z
    .array(CorrectionIdSchema)
    .refine(hasNoRepeats, 'Linked Correction ids must not repeat')
    .default([]),
  distractorIds: distractorIdsSchema(WordIdSchema),
  distractorsCheckedOn: DistractorsCheckedOnSchema,
  outOfGame: OutOfGameSchema,
  retired: z.boolean().default(false),
  replacedBy: WordIdSchema.optional(),
});

const wordRules = (
  word: z.output<z.ZodObject<ReturnType<typeof wordShape>>>,
  context: z.RefinementCtx,
) => {
  if (word.partOfSpeech === 'noun' && word.gender === undefined) {
    context.addIssue({ code: 'custom', path: ['gender'], message: 'Required for a noun' });
  }
  if (word.partOfSpeech !== 'noun' && word.gender !== undefined) {
    context.addIssue({ code: 'custom', path: ['gender'], message: 'Only nouns carry a gender' });
  }
  if (word.partOfSpeech !== 'verb' && word.aspect !== undefined) {
    context.addIssue({ code: 'custom', path: ['aspect'], message: 'Only verbs carry an aspect' });
  }
  if (word.region !== undefined && !word.registers.includes('dialectal')) {
    context.addIssue({
      code: 'custom',
      path: ['region'],
      message: 'Only a dialect Word, with the dialectal register label, carries a region',
    });
  }
  if (word.replacedBy !== undefined && !word.retired) {
    context.addIssue({
      code: 'custom',
      path: ['replacedBy'],
      message: 'Only a Retired Word names the Word that replaces it',
    });
  }
  refuseOwnDistractor(word, context);
  if (word.replacedBy === word.id) {
    context.addIssue({
      code: 'custom',
      path: ['replacedBy'],
      message: 'A Word is not replaced by itself',
    });
  }
};

/**
 * A Word as authored in an Edition's content and as returned by the Core.
 *
 * The Lemma is in Unicode NFC; which letters it may hold depends on the
 * Edition, so the Language Pack build checks them.
 *
 * Stress lists the zero-based positions of the stressed vowels within the
 * Lemma's characters, in ascending order; a Lemma may have more than one
 * valid Stress. It stays empty in Editions that don't mark Stress.
 *
 * `shortDefinition` is the Word's Short Definition, a second wording of its
 * primary Definition for screens where several Definitions share the screen;
 * the content rules hold its length and what it may say (ADR 0211).
 *
 * `region` names where a dialect Word is said, a short text in the Edition's
 * language; only a Word with the dialectal register label carries one.
 *
 * `history` tells how the Word left the language or changed its meaning, a
 * text in the Edition's language beside the etymology, which tells where the
 * Word comes from. The Edition names the Categories whose Words must carry
 * one; the Language Pack build checks them.
 *
 * `origin` names the language the Word comes from, a code from the Edition's
 * `originLanguages` list, which the Language Pack build checks.
 *
 * `illustration` names the Word's Illustration, a PNG file in the Edition's
 * illustrations bundled in the app, not in the Language Pack. It
 * is a bare file name, never a path, so it can't point outside that folder.
 *
 * `correctionIds` links the Corrections the Word is the standard form for.
 *
 * `distractorIds` is the Word's Distractor pool: 3 to 10 other Words that
 * pick Rounds draw their wrong options from (ADR 0232). `distractorsCheckedOn`
 * is the day they were last checked; a Word checked without a pool has none.
 * `outOfGame` keeps the Word out of every game and quiz, asked or offered.
 *
 * `replacedBy` names the Word that replaces a Retired Word, another Word of
 * the Edition, so the reader's records move to it (ADR 0214); only a Retired
 * Word carries one.
 *
 * List fields default to empty and `retired` to false, so authored content
 * only spells out what the sources provide. `kind` tells Entries apart;
 * authored files may leave it out, because the folder already says what they
 * hold.
 */
export const WordSchema = z
  .strictObject(wordShape(ExampleSchema, SourceSchema))
  .superRefine(wordRules);

/** A Word as an output carries it: open to fields a later backend adds (ADR 0031). */
export const WordOutputSchema = z
  .object(wordShape(ExampleOutputSchema, SourceOutputSchema))
  .superRefine(wordRules);

/** A Word with every default filled in, as the Core returns it. */
export type Word = z.output<typeof WordSchema>;

/** A Word as authored, where defaulted fields may be left out. */
export type WordInput = z.input<typeof WordSchema>;

/** The combining acute accent, drawn over the character it follows: the Stress mark. */
export const STRESS_MARK = '́';

/**
 * The Lemma as it is shown to the reader: a combining acute accent follows each
 * stressed vowel. Stress positions count the Lemma's characters from zero.
 */
export function renderStress({ lemma, stress }: Pick<Word, 'lemma' | 'stress'>): string {
  const stressed = new Set(stress);
  return Array.from(lemma, (character, position) =>
    stressed.has(position) ? `${character}${STRESS_MARK}` : character,
  ).join('');
}
