import { z } from 'zod';

import {
  DistractorsCheckedOnSchema,
  hasNoRepeats,
  SourceOutputSchema,
  SourceSchema,
  EntryTextSchema,
  OptionalEntryRaritySchema,
  WebAddressSchema,
  recordIdSchema,
} from './shared';

/**
 * A Correction id: opaque, assigned when the Correction is authored and never
 * reused. The `c_` prefix keeps it apart from the ids of other kinds of Entry.
 */
export const CorrectionIdSchema = recordIdSchema('correction', 'a Correction');

/**
 * Why a form is non-standard. A `wrongStress` Correction, a stress trap,
 * writes its Stress into its texts with the combining acute mark after the
 * stressed vowel. A `paronym` Correction swaps a word for its
 * look-alike, such as «ефективна сукня» for «ефектна сукня». The order is
 * the board's, the order of the Dashboard's Correction Types rail.
 */
export const CorrectionTypeSchema = z.enum([
  'surzhyk',
  'wrongStress',
  'calque',
  'officialese',
  'paronym',
  'russianism',
  'anglicism',
]);

export type CorrectionType = z.infer<typeof CorrectionTypeSchema>;

/** The mark around the form an example sentence is about: the standard form, or the non-standard one. */
const FORM_MARK = '**';

/**
 * A piece of a standard example sentence: plain text, or the standard form
 * the card shows bold, such as «беремо участь» in «Ми беремо участь у конкурсі.».
 */
export type ExampleSegment =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'standardForm'; readonly text: string };

/** A standard example sentence read for its marked standard form: its pieces in order, or why the marks are broken. */
export type ParsedStandardExample =
  | { readonly kind: 'marked'; readonly segments: readonly ExampleSegment[] }
  | { readonly kind: 'broken'; readonly problem: string };

/**
 * A piece of a non-standard example sentence: plain text, or the
 * non-standard form as the sentence holds it, such as «приймаємо участь».
 */
export type NonStandardSegment =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'nonStandardForm'; readonly text: string };

/**
 * A non-standard example sentence read for its marked non-standard form: its
 * pieces in order, no mark at all (content written before the marks), or why
 * the marks are broken.
 */
export type ParsedNonStandardExample =
  | { readonly kind: 'marked'; readonly segments: readonly NonStandardSegment[] }
  | { readonly kind: 'unmarked' }
  | { readonly kind: 'broken'; readonly problem: string };

/** The pieces of a sentence with marks, each marked or not, or why its marks are broken; nothing when it has no mark. */
function splitMarks(
  text: string,
  formName: string,
):
  | { readonly kind: 'marked'; readonly parts: readonly { marked: boolean; text: string }[] }
  | { readonly kind: 'broken'; readonly problem: string }
  | undefined {
  const parts = text.split(FORM_MARK);
  const broken = (problem: string) => ({ kind: 'broken' as const, problem });
  if (parts.length === 1) return undefined;
  if (parts.length % 2 === 0) return broken(`Close every ** mark around the ${formName}`);
  if (parts.some((part) => part.includes('*'))) return broken('Write * only in ** marks');
  const pieces: { marked: boolean; text: string }[] = [];
  for (const [index, part] of parts.entries()) {
    const marked = index % 2 === 1;
    if (marked && part.trim() === '') return broken(`Put the ${formName} between the ** marks`);
    if (marked && part.trim() !== part) return broken('Put no space just inside a ** mark');
    if (!marked && part === '' && index > 0 && index < parts.length - 1)
      return broken('Join two ** marks with nothing between them into one');
    if (part !== '') pieces.push({ marked, text: part });
  }
  return { kind: 'marked', parts: pieces };
}

/**
 * Reads the standard form out of a standard example sentence, where the
 * Edition's content marks it `**like this**`. A standard form
 * split by other words is marked in parts: «**Взяти** це **до уваги**».
 */
export function parseStandardExample(text: string): ParsedStandardExample {
  const split = splitMarks(text, 'standard form');
  if (split === undefined)
    return { kind: 'broken', problem: 'Mark the standard form with ** on both sides' };
  if (split.kind === 'broken') return split;
  return {
    kind: 'marked',
    segments: split.parts.map(({ marked, text: part }) =>
      marked ? { kind: 'standardForm', text: part } : { kind: 'text', text: part },
    ),
  };
}

/**
 * Reads the non-standard form out of a non-standard example sentence, where
 * the Edition's content marks it `**like this**` as the sentence holds it
 * («Я **понімаю**»), a preposition that agrees with it inside the mark. A
 * form split by other words is marked in parts. A sentence with no mark is
 * read as unmarked: content written before the marks.
 */
export function parseNonStandardExample(text: string): ParsedNonStandardExample {
  const split = splitMarks(text, 'non-standard form');
  if (split === undefined) return { kind: 'unmarked' };
  if (split.kind === 'broken') return split;
  return {
    kind: 'marked',
    segments: split.parts.map(({ marked, text: part }) =>
      marked ? { kind: 'nonStandardForm', text: part } : { kind: 'text', text: part },
    ),
  };
}

/**
 * The same sentence said the common, non-standard way and the standard way.
 * The standard sentence marks its standard form `**like this**`, the part the
 * card shows bold; the non-standard sentence marks its non-standard form the
 * same way, the part a Round highlights and replaces (a sentence with no mark
 * is still taken). The marks stay in the text wherever it is kept.
 */
const examplePairShape = {
  nonStandard: EntryTextSchema.superRefine((text, context) => {
    const parsed = parseNonStandardExample(text);
    if (parsed.kind === 'broken') context.addIssue({ code: 'custom', message: parsed.problem });
  }),
  standard: EntryTextSchema.superRefine((text, context) => {
    const parsed = parseStandardExample(text);
    if (parsed.kind === 'broken') context.addIssue({ code: 'custom', message: parsed.problem });
  }),
};

export const ExamplePairSchema = z.strictObject(examplePairShape);

const ExamplePairOutputSchema = z.object(examplePairShape);

export type ExamplePair = z.infer<typeof ExamplePairSchema>;

/**
 * A real use of a Correction's standard form in literature, quoted with its
 * author and work. Only public-domain texts: the build refuses one before
 * 1 January of the 71st year after the author's death.
 */
const literaryUseShape = {
  text: EntryTextSchema,
  author: EntryTextSchema,
  work: EntryTextSchema,
  /** The year the author died, from which the build counts the public domain. */
  authorDeathYear: z.int(),
  /** The year the work was written or first published. */
  workYear: z.int().optional(),
  /** Where the text can be read. */
  url: WebAddressSchema.optional(),
};

export const LiteraryUseSchema = z.strictObject(literaryUseShape);

const LiteraryUseOutputSchema = z.object(literaryUseShape);

export type LiteraryUse = z.infer<typeof LiteraryUseSchema>;

// The fields of a Correction, with its nested schemas strict for content and open for outputs.
const correctionShape = (
  examplePair: typeof ExamplePairSchema | typeof ExamplePairOutputSchema,
  literaryUse: typeof LiteraryUseSchema | typeof LiteraryUseOutputSchema,
  source: typeof SourceSchema | typeof SourceOutputSchema,
) => ({
  kind: z.literal('correction').default('correction'),
  id: CorrectionIdSchema,
  nonStandardForm: EntryTextSchema,
  correctionType: CorrectionTypeSchema,
  // The array names the field when it is empty; the tuple with a rest it
  // pipes into types the main equivalent as always there.
  standardEquivalents: z
    .array(EntryTextSchema)
    .min(1)
    .pipe(z.tuple([EntryTextSchema], EntryTextSchema))
    .refine(hasNoRepeats, 'Standard equivalents must not repeat'),
  explanation: EntryTextSchema,
  examplePair,
  /** One of the Edition's Categories of Corrections, a list apart from the Words'. */
  categoryId: z.string().min(1),
  sources: z.array(source).min(1),
  /** Real uses of the standard form in literature, in the order the card shows them. */
  literaryUses: z.array(literaryUse).max(3).default([]),
  /**
   * The Correction's own Distractors: three wrong options «Обери правильне»
   * offers beside its standard form, each in the grammatical form its
   * standard sentence needs and plausible there, though clearly wrong in it.
   * Left out, a Round takes other Corrections' standard forms (ADR 0228).
   */
  distractors: z
    .tuple([EntryTextSchema, EntryTextSchema, EntryTextSchema])
    .refine(hasNoRepeats, 'Distractors must not repeat')
    .optional(),
  /** The day the Correction's wrong options were last checked (ADR 0232). */
  distractorsCheckedOn: DistractorsCheckedOnSchema,
  rarity: OptionalEntryRaritySchema,
  retired: z.boolean().default(false),
});

/**
 * A Correction as authored in an Edition's content and as returned by the
 * Core: a non-standard form people commonly use, paired with its standard
 * equivalents (the main one first) and a short neutral explanation. Its
 * optional rarity says how sneaky the mistake is (ADR 0217).
 *
 * `kind` tells Entries apart. Authored files may leave it out, because the
 * folder already says what they hold. `retired` defaults to false; a Retired
 * Correction stays reachable by id but is left out like a Retired Word.
 */
export const CorrectionSchema = z.strictObject(
  correctionShape(ExamplePairSchema, LiteraryUseSchema, SourceSchema),
);

/** A Correction as an output carries it: open to fields a later backend adds (ADR 0031). */
export const CorrectionOutputSchema = z.object(
  correctionShape(ExamplePairOutputSchema, LiteraryUseOutputSchema, SourceOutputSchema),
);

/** A Correction with every default filled in, as the Core returns it. */
export type Correction = z.output<typeof CorrectionSchema>;

/** A Correction as authored, where defaulted fields may be left out. */
export type CorrectionInput = z.input<typeof CorrectionSchema>;
