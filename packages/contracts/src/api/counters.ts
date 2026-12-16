import { z } from 'zod';

import { COUNTERS_BATCH_SIZE } from '../community-counters';
import {
  EditionIdSchema,
  QuestionnaireAnswerIdSchema,
  QuestionnaireQuestionSchema,
} from '../edition';
import { EntryIdSchema } from '../entry';
import { hasNoRepeats } from '../shared';
import { procedure } from './procedure';

/**
 * The questions an answer is counted for: the questionnaire's; the Daily Goal
 * chosen in the onboarding (`dailyGoal`), an Edition goal or `none` when
 * skipped; the Notification time chosen there (`notificationTime`), by its
 * bucket; and «Хто ви» (`who`), which builds before the level question still
 * send. The API only grows within `/v1` (ADR 0031), so `who` stays, and the
 * backend refuses it as an answer that is no option.
 */
export const CountedQuestionSchema = z.enum([
  ...QuestionnaireQuestionSchema.options,
  'who',
  'dailyGoal',
  'notificationTime',
]);

export type CountedQuestion = z.infer<typeof CountedQuestionSchema>;

/**
 * The bucket a Notification time chosen in the onboarding is counted in: one
 * of the three times «Коли нагадати?» offers, any other time, or none («Без
 * нагадувань», or the step skipped).
 */
export const NotificationTimeBucketSchema = z.enum([
  'morning',
  'midday',
  'evening',
  'other',
  'none',
]);

export type NotificationTimeBucket = z.infer<typeof NotificationTimeBucketSchema>;

/** The most characters of a query Search found nothing for that the backend counts. */
export const SEARCH_NOT_FOUND_MAX_LENGTH = 30;

/** A change of one count: one taken away, none or one added. */
const DeltaSchema = z.literal([-1, 0, 1]);

/** A change of a mark an event may leave out, read as none. */
const MarkDeltaSchema = DeltaSchema.optional().transform((delta) => delta ?? 0);

/** The most of one use an event counts, so no device can inflate an Entry's totals at once. */
export const MAX_USES_PER_EVENT = 1000;

/** How many times a reader used an Entry one way since the last batch. */
const UsesSchema = z.int().min(0).max(MAX_USES_PER_EVENT).optional();

/**
 * What one Entry's counts change by, as the device counted it: a
 * mark added or removed, a move Known ↔ Unknown, a Favorite added or
 * removed; and how many times it was seen, its Pronunciation listened to, it
 * was shared, and answered right and wrong in a Game. Each count of use is
 * optional, so an event of builds before them reads as before, and a mark
 * left out changes nothing, so an event of uses alone is taken (ADR 0031). An
 * Entry holds at most one mark, so known and unknown never change the same
 * way at once, and an event changes something.
 */
const CounterEventSchema = z
  .strictObject({
    entryId: EntryIdSchema,
    known: MarkDeltaSchema,
    unknown: MarkDeltaSchema,
    saved: MarkDeltaSchema,
    seen: UsesSchema,
    listened: UsesSchema,
    shared: UsesSchema,
    gameRight: UsesSchema,
    gameWrong: UsesSchema,
  })
  .refine((event) => Math.abs(event.known + event.unknown) <= 1, {
    error: 'An Entry holds at most one mark: known and unknown cannot change the same way',
  })
  .refine(
    (event) =>
      event.known !== 0 ||
      event.unknown !== 0 ||
      event.saved !== 0 ||
      [event.seen, event.listened, event.shared, event.gameRight, event.gameWrong].some(
        (uses) => uses !== undefined && uses > 0,
      ),
    { error: 'An event changes something' },
  );

/** What one Entry's counts change by, as one device counted it. */
export type CounterEvent = z.output<typeof CounterEventSchema>;

/** An Entry's Community Counters, each never below zero. */
const CountersSchema = z.object({
  entryId: EntryIdSchema,
  known: z.int().nonnegative(),
  unknown: z.int().nonnegative(),
  saved: z.int().nonnegative(),
});

/** A procedure of Community Counters, for one Edition. */
/** The answer of `counters.communityWord`: the Community Word of the last ISO week, or none. */
export const CommunityWordOutputSchema = z.object({
  communityWord: z.object({ entryId: EntryIdSchema, adds: z.int().positive() }).nullable(),
});

const ofCounters = procedure.errors({
  /** An Edition the backend doesn't serve, or one with Community Counters switched off. */
  NOT_FOUND: { message: 'Not found' },
});

/**
 * The Community Counters procedures. They need no Account, send no
 * Session and carry no device id: no input has a field for either.
 */
export const countersContract = {
  send: ofCounters
    .route({
      method: 'POST',
      path: '/counters/events',
      successStatus: 202,
      summary: 'Count the changes of marks and Favorites a device made',
      description:
        'Each event names an Entry once and changes its known, unknown and saved counts by −1, 0 or +1 (0 when left out), and may add how many times the Entry was seen, its Pronunciation listened to, it was shared, and answered right and wrong in a Game (`seen`, `listened`, `shared`, `gameRight`, `gameWrong`, each 0 to 1000, counted as at most 50 and never past the largest count the backend keeps; the read does not answer them); a saved +1 also adds to the Entry’s Favorites adds of the current ISO week (UTC), once a week per Entry from one IP address (one /64 network for IPv6), a further one counting as 0. A request names 1 to 100 Entries and is counted whole or not at all, except that an id that is no live Entry of the Edition counts nothing. The backend keeps the totals only: no Account, no device id, no IP address.',
      tags: ['counters'],
    })
    .errors({
      /**
       * Over the limit of 500 events from one IP address in a day, each event
       * of a batch counting; `Retry-After` says, in seconds, when to try again.
       */
      TOO_MANY_REQUESTS: { message: 'Too many requests' },
    })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        events: z
          .array(CounterEventSchema)
          .min(1)
          .max(COUNTERS_BATCH_SIZE)
          .refine(
            (events) => hasNoRepeats(events.map((event) => event.entryId)),
            'Expected each Entry at most once',
          ),
      }),
    )
    .output(z.void()),

  read: ofCounters
    .route({
      method: 'GET',
      path: '/counters',
      summary: 'The Community Counters of several Entries',
      description:
        'Known, unknown and saved for each Entry named in `entries`, comma-separated, 1 to 100 of them, each once; an Entry nobody counted answers zeros. The answer names the Entries in the order asked.',
      tags: ['counters'],
    })
    .input(
      z.strictObject({
        edition: EditionIdSchema,
        /** The Entry ids, comma-separated. */
        entries: z
          .string()
          .transform((entries) => entries.split(','))
          .pipe(
            z
              .array(EntryIdSchema)
              .max(COUNTERS_BATCH_SIZE)
              .refine(hasNoRepeats, 'Expected each Entry at most once'),
          ),
      }),
    )
    .output(z.object({ counters: z.array(CountersSchema) })),

  communityWord: ofCounters
    .route({
      method: 'GET',
      path: '/community/week',
      summary: 'The Community Word of the last ISO week',
      description:
        'The live Entry most added to Favorites in the last full ISO week (UTC), with its adds, the lower Entry id winning a tie; none when nobody added anything.',
      tags: ['counters'],
    })
    .input(z.strictObject({ edition: EditionIdSchema }))
    .output(CommunityWordOutputSchema),

  questionnaire: procedure
    .route({
      method: 'POST',
      path: '/counters/questionnaire',
      successStatus: 202,
      summary: 'Count one answer of the onboarding questionnaire',
      description:
        'Adds one to the count of the answer, an option of «Як добре ти знаєш мову?» (`level`) «Навіщо» (`why`) or «Звідки ви дізналися?» (`source`) of the Edition, the Daily Goal chosen (`dailyGoal`: an Edition goal or `none`), or the bucket of the Notification time chosen (`notificationTime`: `morning`, `midday`, `evening`, `other` or `none`). The backend keeps the totals per answer only: no Account, no device id, no IP address (ADR 0068).',
      tags: ['counters'],
    })
    .errors({
      /** An Edition the backend doesn't serve, one with the question's Feature Switch off (`questionnaire`, `dailyGoal` or `notificationTimeStep`), or an answer that is not an option of the question. */
      NOT_FOUND: { message: 'Not found' },
      /**
       * Over the limit of 100 answers from one IP address in a day;
       * `Retry-After` says, in seconds, when to try again.
       */
      TOO_MANY_REQUESTS: { message: 'Too many requests' },
    })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        question: CountedQuestionSchema,
        answer: QuestionnaireAnswerIdSchema,
      }),
    )
    .output(z.void()),

  statisticsOff: procedure
    .route({
      method: 'POST',
      path: '/counters/statistics-off',
      successStatus: 202,
      summary: 'Count one switch-off of anonymous statistics',
      description:
        'Adds one to the switch-offs of «Ділитися анонімною статистикою» of the Edition on the current Kyiv day, sent once when the reader turns it off. The backend keeps the count per Edition and day only: no Account, no device id, no IP address (ADR 0163).',
      tags: ['counters'],
    })
    .errors({
      /** An Edition the backend doesn't serve, or one with `statisticsOffCounter` off. */
      NOT_FOUND: { message: 'Not found' },
      /**
       * Over the limit of 20 switch-offs from one IP address in a day;
       * `Retry-After` says, in seconds, when to try again.
       */
      TOO_MANY_REQUESTS: { message: 'Too many requests' },
    })
    .input(z.strictObject({ editionId: EditionIdSchema }))
    .output(z.void()),

  searchNotFound: procedure
    .route({
      method: 'POST',
      path: '/counters/search-not-found',
      successStatus: 202,
      summary: 'Count one query Search found nothing for',
      description:
        "Adds one to the count of the query, lower-cased, of the Edition on the current Kyiv day. The query is one word of the Edition's letters, with an apostrophe or a hyphen only inside it, 1 to 30 characters; anything else answers `BAD_REQUEST` and counts nothing. Each apostrophe is kept as the Edition's first. The backend keeps the count per Edition, day and word only: no Account, no device id, no IP address.",
      tags: ['counters'],
    })
    .errors({
      /** An Edition the backend doesn't serve. */
      NOT_FOUND: { message: 'Not found' },
      /**
       * Over the limit of 100 queries from one IP address in a day;
       * `Retry-After` says, in seconds, when to try again.
       */
      TOO_MANY_REQUESTS: { message: 'Too many requests' },
    })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        /** The query Search found nothing for, as the reader typed it. */
        query: z.string().min(1).max(SEARCH_NOT_FOUND_MAX_LENGTH),
      }),
    )
    .output(z.void()),
};
