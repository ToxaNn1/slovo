import { z } from 'zod';

import { CorrectionIdSchema } from './correction';
import { DailyGoalSchema } from './edition';
import { IdiomIdSchema } from './idiom';
import { hasNoRepeats, TextSchema } from './shared';
import { SynonymRowIdSchema } from './synonym-row';
import { TipIdSchema } from './tip';
import { WordIdSchema } from './word';

/** The format of the Widget Snapshot; a change the widget can't read takes the next number. */
export const WIDGET_SNAPSHOT_FORMAT = 1;

/** The text an Entry shows on the widget, decided by the Core so the widget only lays it out. */
const WidgetEntryText = {
  /**
   * What the widget leads with: a Word's Lemma with each valid Stress as the
   * combining acute mark, a Correction's main standard equivalent, an
   * Idiom's expression, a Synonym Row's dominant with its Stress, or a Tip's
   * title.
   */
  headline: TextSchema,
  /**
   * The line under it: a Word's or an Idiom's primary Definition, the
   * non-standard form a Correction replaces, a Synonym Row's first 3 members
   * with their Stress and the ellipsis, or a Tip's standard form in the
   * Edition's words («Так: …»).
   */
  secondLine: TextSchema,
  /**
   * The headline, then the second line, as VoiceOver reads them: whole words,
   * with no Stress mark. The widget puts the Widget Mode's name before it.
   */
  voiceOver: TextSchema,
};

/**
 * An Entry any Widget Mode may show, ready to draw. The widget never reads
 * `kind`, so a new kind keeps the format.
 */
export const WidgetEntrySchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('word'),
    id: WordIdSchema,
    ...WidgetEntryText,
    /**
     * The Word's first example, which the large widget shows under the second
     * line; none for a Word without one. Optional, so the format stays.
     */
    example: TextSchema.optional(),
  }),
  z.strictObject({ kind: z.literal('correction'), id: CorrectionIdSchema, ...WidgetEntryText }),
  z.strictObject({ kind: z.literal('idiom'), id: IdiomIdSchema, ...WidgetEntryText }),
  z.strictObject({ kind: z.literal('synonymRow'), id: SynonymRowIdSchema, ...WidgetEntryText }),
  z.strictObject({ kind: z.literal('tip'), id: TipIdSchema, ...WidgetEntryText }),
  /** The reader's Own Word, as they wrote it over its meaning: no Entry, but drawn the same. */
  z.strictObject({
    kind: z.literal('ownWord'),
    id: z.string().startsWith('own-'),
    ...WidgetEntryText,
  }),
]);

const EntryIdsSchema = z
  .array(z.string().min(1))
  .refine(hasNoRepeats, 'Expected each Entry id at most once');

/** A Collection as its Widget Mode shows it. */
const WidgetCollectionSchema = z.strictObject({
  id: z.string().min(1),
  /** The name the user gave it, so the widget labels it and its picker lists it. */
  name: TextSchema,
  /** Its Eligible Entries, newest first, as the Collection's screen lists them; may be empty. */
  entryIds: EntryIdsSchema,
});

/**
 * The Widget Snapshot: everything each Widget Mode may show,
 * already decided by the Core, which the app writes into the App Group and
 * the widget only reads. Every id in a mode is one of `entries`.
 */
export const WidgetSnapshotSchema = z
  .strictObject({
    format: z.literal(WIDGET_SNAPSHOT_FORMAT),
    editionId: z.string().min(1),
    /** The instant it was written, from the Core's clock, in ISO 8601. */
    writtenAt: z.iso.datetime(),
    /** Whether the reader finished the onboarding; until then the widget invites them to open the app. */
    onboardingFinished: z.boolean(),
    /** Each Entry any mode shows, once. */
    entries: z.array(WidgetEntrySchema),
    /**
     * Усі слова: every Eligible Entry, or a random draw of them when they are
     * too many for the widget's memory, then the reader's Own Words while
     * «Де показувати» has them on the widget.
     */
    allEntries: EntryIdsSchema,
    /** Улюблене: the Favorites that are Eligible Entries, newest first. */
    favorites: EntryIdsSchema,
    /** The Collections, newest first, empty ones included. */
    collections: z.array(WidgetCollectionSchema),
    /**
     * The key the widget's links to an Entry carry as `key=`, so the app
     * opens only those as the widget's: a link another app or a web page
     * opens can't know it. The app adds it to the Core's snapshot and keeps
     * it from one snapshot to the next; the Edition's example has none.
     */
    linkKey: z.string().min(1).optional(),
    /**
     * The local date, in ISO 8601, on which the reader last Saw a Word of
     * the Day, so the medium widget's Mascot sleeps while that date is today;
     * none before the first, and none while the Edition has no Word of the
     * Day. Optional, so a snapshot without it keeps the format.
     */
    wordOfTheDaySeenOn: z.iso.date().optional(),
    /**
     * The Streak the widget draws as the flame and its number: the local date
     * it was derived on, its days then, and `tomorrow`, the Streak the next
     * local day keeps, since a missed day breaks it only once that day ends
     * (ADR 0066). The widget draws `days` while `on` is today, `tomorrow` on
     * the next local day, and no flame after that. None while the widget's
     * Streak or statistics are off, or «Без лічильників» hides the counters.
     * Optional, so the format stays.
     */
    streak: z
      .strictObject({
        on: z.iso.date(),
        days: z.int().nonnegative(),
        tomorrow: z.int().nonnegative(),
      })
      .optional(),
    /**
     * Today's Daily Goal, which the round lock-screen widget draws as a ring:
     * the local date it was derived on, the Words Seen then and the goal in
     * Words. The widget draws `seen` while `on` is today and none Seen on a
     * later day, as the goal in force carries over. None before the reader
     * set a goal, with «Без цілі», and as with `streak` while the widget's
     * Streak or statistics are off or «Без лічильників» hides the counters.
     * Optional, so the format stays.
     */
    dailyGoal: z
      .strictObject({
        on: z.iso.date(),
        seen: z.int().nonnegative(),
        goal: DailyGoalSchema,
      })
      .optional(),
    /** Present while the lock-screen widget is on; without it the lock-screen widget invites the reader to open the app. */
    lockScreenWidget: z.literal(true).optional(),
  })
  .superRefine((snapshot, context) => {
    const ids = snapshot.entries.map(({ id }) => id);
    if (!hasNoRepeats(ids)) {
      context.addIssue({ code: 'custom', path: ['entries'], message: 'Expected each Entry once' });
    }
    const known = new Set(ids);
    const modes: [path: (string | number)[], ids: readonly string[]][] = [
      [['allEntries'], snapshot.allEntries],
      [['favorites'], snapshot.favorites],
      ...snapshot.collections.map(
        ({ entryIds }, index): [(string | number)[], readonly string[]] => [
          ['collections', index, 'entryIds'],
          entryIds,
        ],
      ),
    ];
    for (const [path, modeIds] of modes) {
      modeIds.forEach((id, index) => {
        if (!known.has(id)) {
          context.addIssue({
            code: 'custom',
            path: [...path, index],
            message: `Expected ${id} among the entries`,
          });
        }
      });
    }
  });

export type WidgetSnapshot = z.output<typeof WidgetSnapshotSchema>;

export type WidgetEntry = WidgetSnapshot['entries'][number];

/**
 * The Widget Snapshot as the file the app writes: checked against the
 * contract first, so the widget never reads a snapshot it can't decode.
 */
export function serializeWidgetSnapshot(snapshot: WidgetSnapshot): string {
  return JSON.stringify(WidgetSnapshotSchema.parse(snapshot));
}
