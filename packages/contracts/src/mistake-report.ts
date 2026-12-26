import { z } from 'zod';

import { EditionIdSchema } from './edition';
import { EntryIdSchema } from './entry';
import { PackMetadataSchema } from './language-pack';

/** How many characters a Mistake Report's comment has at most, trimmed. */
export const REPORT_COMMENT_LENGTH = 500;

/** What a Mistake Report about an Entry's card says is wrong. */
export const EntryMistakeTypeSchema = z.enum(['typo', 'stress', 'definition', 'other']);

export type EntryMistakeType = z.output<typeof EntryMistakeTypeSchema>;

/**
 * What a Mistake Report says is wrong: one of the Entry's card, or
 * `options`, the options of a pick Round the reader answered (ticket #2697).
 */
export const MistakeTypeSchema = z.enum([...EntryMistakeTypeSchema.options, 'options']);

export type MistakeType = z.output<typeof MistakeTypeSchema>;

/** The most options a reported Round may name, the longest key and Game Mode id, and the longest option text. */
const ROUND_OPTIONS_MAX = 8;
const KEY_LENGTH = 64;
const OPTION_TEXT_LENGTH = 1000;

const RoundKeySchema = z.string().min(1).max(KEY_LENGTH);

/**
 * The pick Round a report of type `options` is about, as the reader saw it
 * (ticket #2697): the Game Mode's id; each option in the order shown, its key
 * (the id of the Entry it comes from, `own-1` to `own-3` for the asked
 * Entry's own Distractors, or an origin language's code) and its text as
 * shown; and the keys of the right option and of the one chosen.
 */
export const ReportedRoundSchema = z
  .strictObject({
    mode: RoundKeySchema,
    options: z
      .array(
        z.strictObject({ key: RoundKeySchema, text: z.string().min(1).max(OPTION_TEXT_LENGTH) }),
      )
      .min(2)
      .max(ROUND_OPTIONS_MAX),
    right: RoundKeySchema,
    chosen: RoundKeySchema,
  })
  .refine((round) => new Set(round.options.map(({ key }) => key)).size === round.options.length, {
    error: 'Two options have the same key',
    path: ['options'],
  })
  .refine((round) => round.options.some(({ key }) => key === round.right), {
    error: 'The right option is not among the options',
    path: ['right'],
  })
  .refine((round) => round.options.some(({ key }) => key === round.chosen), {
    error: 'The chosen option is not among the options',
    path: ['chosen'],
  });

export type ReportedRound = z.output<typeof ReportedRoundSchema>;

/** The app version a report or a Feedback comes from, the release it belongs to (ADR 0044). */
export const ReportedAppVersionSchema = z
  .string()
  .regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/, 'Expected a version such as 0.8.14');

/** What every Mistake Report carries, whatever it is about. */
const reportFields = {
  editionId: EditionIdSchema,
  /** The id of the Entry reported, of any of the five kinds: for a Round, the Entry it asked about. */
  entryId: EntryIdSchema,
  /** The reader's comment, trimmed; empty when there is none. */
  comment: z.string().trim().max(REPORT_COMMENT_LENGTH),
  /** The app version, the release it belongs to (ADR 0044). */
  appVersion: ReportedAppVersionSchema,
  /** The content version of the Language Pack open when the reader reported. */
  contentVersion: PackMetadataSchema.shape.contentVersion,
};

/** A Mistake Report about an Entry's card, sent from its «⋯» menu. */
const EntryReportSchema = z
  .strictObject({ ...reportFields, type: EntryMistakeTypeSchema })
  .refine((report) => report.type !== 'other' || report.comment !== '', {
    error: 'A report of type other needs a comment',
    path: ['comment'],
  });

/** A Mistake Report about the options of a pick Round, sent from the Round. */
const RoundReportSchema = z.strictObject({
  ...reportFields,
  type: z.literal('options'),
  round: ReportedRoundSchema,
});

/**
 * A Mistake Report as the app sends it: about an Entry's card, or of type
 * `options` about a pick Round, which only that type carries. Its body names
 * no Account and no device id; a signed-in device sends its Session beside it.
 */
export const MistakeReportSchema = z.discriminatedUnion('type', [
  EntryReportSchema,
  RoundReportSchema,
]);

export type MistakeReport = z.output<typeof MistakeReportSchema>;
