import { z } from 'zod';

/** Non-empty text in the Edition's language. */
export const TextSchema = z.string().min(1);

/**
 * Text of an Entry: never blank, never padded with spaces at either end.
 * Refused rather than trimmed, so the authored file says what the card shows.
 * Edition strings keep `TextSchema`: their separators are padded by design.
 */
export const EntryTextSchema = TextSchema.refine(
  (text) => text === text.trim(),
  'Expected text with no space at either end',
);

/** A colour as six hex digits, e.g. `#F5EEE2`. */
export const HexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Expected a six-digit hex colour such as #F5EEE2');

/** `#RRGGBB`, or `rgba(r, g, b, a)` for a colour drawn over others. */
export const ColorSchema = z.union(
  [
    HexColorSchema,
    z.string().regex(/^rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)$/),
  ],
  'Expected #RRGGBB or rgba(r, g, b, a)',
);

/** A web address, `http` or `https`. */
export const WebAddressSchema = z.url({ protocol: /^https?$/ });

/**
 * Where content was taken from: a citation, its web address and an archived
 * copy. `shortName` names the source in the card's «Джерело:» line; a card
 * names a source without one by its `title`.
 */
const sourceShape = {
  title: EntryTextSchema,
  shortName: EntryTextSchema.optional(),
  url: WebAddressSchema.optional(),
  archivedUrl: WebAddressSchema.optional(),
};

export const SourceSchema = z.strictObject(sourceShape);

/**
 * A Source as an output carries it: open to fields a later backend adds,
 * which the app strips (ADR 0031). Every record schema has such a twin.
 */
export const SourceOutputSchema = z.object(sourceShape);

export type Source = z.infer<typeof SourceSchema>;

export const hasNoRepeats = (items: readonly unknown[]) => new Set(items).size === items.length;

/**
 * A Word's or an Idiom's Distractor pool: 3 to 10 ids of other Entries of its
 * own kind, which pick Rounds draw three from (ADR 0232); fewer than 6 only
 * when the check found no more good ones. The Entry's own id
 * is refused by the Entry's rules.
 */
export function distractorIdsSchema(idSchema: z.ZodString) {
  return z
    .array(idSchema)
    .min(3)
    .max(10)
    .refine(hasNoRepeats, 'Distractor ids must not repeat')
    .optional();
}

/**
 * Whether the editor keeps a Word or an Idiom out of every game and quiz:
 * never asked and never offered as a Distractor, for one no Distractor pool
 * fits (ADR 0232). The Feed, the widget, the cards and the lists show it as
 * any other.
 */
export const OutOfGameSchema = z.boolean().default(false);

/**
 * The day a Word's, an Idiom's or a Correction's wrong options were last
 * checked by a writer and a blind solver, an ISO date (ADR 0232). With a
 * Distractor pool, or a Correction's own Distractors, the check kept them;
 * without, it found none good enough. Left out, the Entry is not checked;
 * a write that changes what the check read drops it.
 */
export const DistractorsCheckedOnSchema = z.iso.date().optional();

/** Refuses a Distractor pool that names its own Entry. */
export function refuseOwnDistractor(
  entry: { id: string; distractorIds?: readonly string[] | undefined },
  context: z.RefinementCtx,
) {
  if (entry.distractorIds?.includes(entry.id)) {
    context.addIssue({
      code: 'custom',
      path: ['distractorIds'],
      message: 'An Entry is not its own Distractor',
    });
  }
}

/** The rarities of Words, the commonest first: 1 ("heard it, never use it") to 5 ("almost nobody knows it"). */
export const RARITIES = [1, 2, 3, 4, 5] as const;

/** A rarity of an Entry, from 1 ("heard it, never use it") to 5 ("almost nobody knows it"). */
export const RaritySchema = z.literal(RARITIES, { error: 'Expected a whole number from 1 to 5' });

export type Rarity = z.infer<typeof RaritySchema>;

/**
 * The rarity of a Correction, an Idiom, a Synonym Row or a Tip (ADR 0217): how
 * sneaky the mistake, how well known the expression, how rare the members,
 * how hard the rule, 1 to 5 by the editor's judgement. Left out until the
 * editor writes it; an Entry without one stays in every Rarity Range.
 */
export const OptionalEntryRaritySchema = RaritySchema.optional();

/**
 * The Rarity Range (ADR 0156, 0217): the rarities of Entries a reader sees, «від
 * `from` до `to`», both ends in; `from` equal to `to` is a single rarity,
 * «лише 3».
 */
export const RarityRangeSchema = z
  .strictObject({ from: RaritySchema, to: RaritySchema })
  .refine(({ from, to }) => from <= to, { error: 'Expected from to be at most to' });

export type RarityRange = z.infer<typeof RarityRangeSchema>;

/** The id prefix of each kind of authored record but a Crossword day, whose id is its date (ADR 0010). */
export const ID_PREFIX = {
  word: 'w_',
  correction: 'c_',
  idiom: 'i_',
  synonymRow: 'r_',
  tip: 't_',
  curatedCollection: 'cc_',
} as const;

/** The most characters of a record's id, its prefix included; the ids we assign have 8 to 18. */
export const RECORD_ID_LENGTH = 64;

/**
 * The id of a kind of record: its prefix followed by lowercase letters and
 * digits, at most `RECORD_ID_LENGTH` characters.
 */
export function recordIdSchema(kind: keyof typeof ID_PREFIX, name: string) {
  const prefix = ID_PREFIX[kind];
  return z
    .string()
    .regex(
      new RegExp(`^${prefix}[a-z0-9]+$`),
      `Expected ${name} id: ${prefix} followed by lowercase letters and digits`,
    )
    .refine(
      (id) => id.length <= RECORD_ID_LENGTH,
      `Expected ${name} id of at most ${String(RECORD_ID_LENGTH)} characters`,
    );
}

/**
 * A Word id: opaque, assigned when the Word is authored and never reused.
 * The `w_` prefix keeps it apart from the ids of other kinds of Entry.
 */
export const WordIdSchema = recordIdSchema('word', 'a Word');

/** A lowercase kebab-case id, e.g. `proto-slavic`. */
export const KebabCaseIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Expected a lowercase kebab-case id');

/**
 * The value a table holds under a key that came from outside, such as an
 * event's property: none for a key the table doesn't list itself, one every
 * object inherits (`constructor`) included.
 */
export const ownValue = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;
