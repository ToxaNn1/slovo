import { z } from 'zod';

import {
  hasNoRepeats,
  SourceOutputSchema,
  SourceSchema,
  EntryTextSchema,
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

/** The mark around the marked form in an example sentence. */
const FORM_MARK = '**';

/**
 * A piece of a standard example sentence: plain text, or the standard form
 * the card shows bold, such as «беремо участь» in «Ми беремо участь у конкурсі.».
 */
export type ExampleSegment =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'standardForm'; readonly text: string };

/** A piece of a non-standard example sentence: plain text, or the non-standard form, such as «приймаємо участь». */
export type NonStandardExampleSegment =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'nonStandardForm'; readonly text: string };

/** A standard example sentence read for its marked standard form: its pieces in order, or why the marks are broken. */
export type ParsedStandardExample =
  | { readonly kind: 'marked'; readonly segments: readonly ExampleSegment[] }
  | { readonly kind: 'broken'; readonly problem: string };

/**
 * A non-standard example sentence read for its marked non-standard form:
 * its pieces in order, `unmarked` when it marks nothing, or why the marks are broken.
 */
export type ParsedNonStandardExample =
  | { readonly kind: 'marked'; readonly segments: readonly NonStandardExampleSegment[] }
  | { readonly kind: 'unmarked' }
  | { readonly kind: 'broken'; readonly problem: string };

type Parsed<Kind extends string> =
  | {
      readonly kind: 'marked';
      readonly segments: readonly { readonly kind: 'text' | Kind; readonly text: string }[];
    }
  | { readonly kind: 'broken'; readonly problem: string };

/** Reads the form an example sentence marks `**like this**`, in parts when it is split, naming the form in its problems. */
function parseMarked<Kind extends string>(text: string, form: Kind, name: string): Parsed<Kind> {
  const parts = text.split(FORM_MARK);
  const broken = (problem: string): Parsed<Kind> => ({ kind: 'broken', problem });
  if (parts.length === 1) return broken(`Mark the ${name} with ** on both sides`);
  if (parts.length % 2 === 0) return broken(`Close every ** mark around the ${name}`);
  if (parts.some((part) => part.includes('*'))) return broken('Write * only in ** marks');
  const segments: { readonly kind: 'text' | Kind; readonly text: string }[] = [];
  for (const [index, part] of parts.entries()) {
    const marked = index % 2 === 1;
    if (marked && part.trim() === '') return broken(`Put the ${name} between the ** marks`);
    if (marked && part.trim() !== part) return broken('Put no space just inside a ** mark');
    if (!marked && part === '' && index > 0 && index < parts.length - 1)
      return broken('Join two ** marks with nothing between them into one');
    if (part !== '') segments.push({ kind: marked ? form : 'text', text: part });
  }
  return { kind: 'marked', segments };
}

/**
 * Reads the standard form out of a standard example sentence, where the
 * Edition's content marks it `**like this**`. A standard form
 * split by other words is marked in parts: «**Взяти** це **до уваги**».
 */
export const parseStandardExample = (text: string): ParsedStandardExample =>
  parseMarked(text, 'standardForm', 'standard form');

/**
 * Reads the non-standard form out of a non-standard example sentence, which
 * may mark it `**like this**` by the rules of a standard one, in parts when it
 * is split: «Просимо **прийняти** це **до уваги**». A sentence that marks
 * nothing is `unmarked`, and a Round searches it for the non-standard form.
 */
export function parseNonStandardExample(text: string): ParsedNonStandardExample {
  if (!text.includes('*')) return { kind: 'unmarked' };
  return parseMarked(text, 'nonStandardForm', 'non-standard form');
}

/** What stands between the parts of a split form in sentence form. */
const FORM_PART_GAP = ' … ';

/**
 * A form in sentence form: the parts a sentence marks, joined with «…» when
 * it splits the form («взяти … до уваги»), as a Correction's Distractors write theirs.
 */
export const formInSentence = (parts: readonly string[]): string => parts.join(FORM_PART_GAP);

/** The parts of a form in sentence form, the inverse of `formInSentence`: one part when it is not split. */
export const formPartsOf = (text: string): readonly string[] => text.split(FORM_PART_GAP);

/**
 * The same sentence said the common, non-standard way and the standard way.
 * The standard sentence marks its standard form `**like this**`, the part the
 * card shows bold; the non-standard one may mark its non-standard form the
 * same way, which a Round highlights. The marks stay in the text wherever it is kept.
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
  /**
   * The Correction's own Distractors for «Обери правильне», three texts in
   * sentence form: each what would stand in the place of the marked standard
   * form of the standard sentence, its parts joined with «…» (`formInSentence`).
   * The content rules keep them apart by Comparison Key from each other and
   * from the Correction's forms. Optional until every Correction has them.
   */
  distractors: z
    .tuple([EntryTextSchema, EntryTextSchema, EntryTextSchema])
    .refine(hasNoRepeats, 'Distractors must not repeat')
    .optional(),
  /** One of the Edition's Categories of Corrections, a list apart from the Words'. */
  categoryId: z.string().min(1),
  sources: z.array(source).min(1),
  /** Real uses of the standard form in literature, in the order the card shows them. */
  literaryUses: z.array(literaryUse).max(3).default([]),
  retired: z.boolean().default(false),
});

/**
 * A Correction as authored in an Edition's content and as returned by the
 * Core: a non-standard form people commonly use, paired with its standard
 * equivalents (the main one first) and a short neutral explanation.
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
