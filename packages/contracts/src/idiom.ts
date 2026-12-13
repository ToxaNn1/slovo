import { z } from 'zod';

import {
  SourceOutputSchema,
  SourceSchema,
  EntryTextSchema,
  OptionalEntryRaritySchema,
  DistractorsCheckedOnSchema,
  OutOfGameSchema,
  distractorIdsSchema,
  recordIdSchema,
  refuseOwnDistractor,
} from './shared';
import { ExampleOutputSchema, ExampleSchema } from './word';

/**
 * An Idiom id: opaque, assigned when the Idiom is authored and never reused.
 * The `i_` prefix keeps it apart from the ids of other kinds of Entry.
 */
export const IdiomIdSchema = recordIdSchema('idiom', 'an Idiom');

/**
 * What kind of fixed expression an Idiom is: an idiom proper («фразеологізм»),
 * a place name («топонім»), whose story is its etymology, or a proverb
 * («прислівʼя»). The Edition strings name each type.
 */
export const IdiomTypeSchema = z.enum(['idiom', 'placeName', 'proverb']);

export type IdiomType = z.infer<typeof IdiomTypeSchema>;

// The fields of an Idiom, with its nested schemas strict for content and open for outputs.
const idiomShape = (
  example: typeof ExampleSchema | typeof ExampleOutputSchema,
  source: typeof SourceSchema | typeof SourceOutputSchema,
) => ({
  kind: z.literal('idiom').default('idiom'),
  id: IdiomIdSchema,
  expression: EntryTextSchema.refine(
    (expression) => expression === expression.normalize('NFC'),
    'Expected the expression in Unicode NFC, with every letter composed',
  ),
  idiomType: IdiomTypeSchema,
  primaryDefinition: EntryTextSchema,
  extraDefinitions: z.array(EntryTextSchema).default([]),
  examples: z.array(example).default([]),
  etymology: EntryTextSchema.optional(),
  sources: z.array(source).min(1),
  rarity: OptionalEntryRaritySchema,
  /** The Idiom's Distractor pool: 3 to 10 other Idioms Idiom Meaning draws from (ADR 0232). */
  distractorIds: distractorIdsSchema(IdiomIdSchema),
  /** The day the Idiom's wrong options were last checked (ADR 0232). */
  distractorsCheckedOn: DistractorsCheckedOnSchema,
  /** Whether the Idiom is kept out of every game and quiz, asked or offered (ADR 0232). */
  outOfGame: OutOfGameSchema,
  retired: z.boolean().default(false),
});

const idiomRules = (
  idiom: z.output<z.ZodObject<ReturnType<typeof idiomShape>>>,
  context: z.RefinementCtx,
) => {
  refuseOwnDistractor(idiom, context);
  if (idiom.idiomType === 'placeName' && idiom.etymology === undefined) {
    context.addIssue({
      code: 'custom',
      path: ['etymology'],
      message: 'Required for a place name: its etymology tells the story of its name',
    });
  }
};

/**
 * An Idiom as authored in an Edition's content and as returned by the Core:
 * a fixed expression whose meaning is not the sum of its words, with its
 * Definitions, Examples and, where known, its origin. It has no Lemma,
 * Stress, part of speech, Category or Pronunciation; its optional rarity says
 * how well known the expression is (ADR 0217).
 *
 * The expression is in Unicode NFC; which letters it may hold depends on the
 * Edition, so the Language Pack build checks them. A place name requires its
 * etymology.
 *
 * `kind` tells Entries apart. Authored files may leave it out, because the
 * folder already says what they hold. List fields default to empty and
 * `retired` to false; a Retired Idiom stays reachable by id but is left out
 * like a Retired Word.
 */
export const IdiomSchema = z
  .strictObject(idiomShape(ExampleSchema, SourceSchema))
  .superRefine(idiomRules);

/** An Idiom as an output carries it: open to fields a later backend adds (ADR 0031). */
export const IdiomOutputSchema = z
  .object(idiomShape(ExampleOutputSchema, SourceOutputSchema))
  .superRefine(idiomRules);

/** An Idiom with every default filled in, as the Core returns it. */
export type Idiom = z.output<typeof IdiomSchema>;

/** An Idiom as authored, where defaulted fields may be left out. */
export type IdiomInput = z.input<typeof IdiomSchema>;
