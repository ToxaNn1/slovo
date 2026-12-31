import { z } from 'zod';

import { ENTRY_KINDS } from '../../record-kinds';
import { SupportCodeSchema } from '../../support-code';
import { RecordChangeSchema } from '../sync';
import { CountSchema } from './analytics';

/**
 * The sign-in limits of the public API whose refusals Безпека counts, in the
 * order a request meets them: a Sign-in code request, a check, Google, Apple.
 */
export const SIGN_IN_LIMITS = [
  'codeRequestsPerIp',
  'codesPerEmail',
  'codesPerEmailPerDay',
  'codeChecksPerIp',
  'codeChecksPerEmailPerDay',
  'googleSignInsPerIp',
  'appleSignInsPerIp',
] as const;

export const SignInLimitSchema = z.enum(SIGN_IN_LIMITS);

export type SignInLimit = z.infer<typeof SignInLimitSchema>;

/** The limits of the public API besides signing in whose refusals Безпека counts: the Words not found by Search. */
export const COUNTER_LIMITS = ['searchNotFoundPerIp'] as const;

export type CounterLimit = (typeof COUNTER_LIMITS)[number];

/** A limit whose refusals Безпека counts. */
export type CountedLimit = SignInLimit | CounterLimit;

/** One reader Account in the Безпека list. */
export const AccountRowSchema = z.object({
  id: z.string(),
  email: z.string(),
  createdAt: z.string(),
  /** The Google and Apple sign-in methods recorded for it; a Sign-in code reaches every Account. */
  signInMethods: z.array(z.enum(['google', 'apple'])),
});

export type AccountRow = z.infer<typeof AccountRowSchema>;

/** An Entry as the content database keeps it now: its kind, its fields and whether it is retired. */
export const KeptEntrySchema = z.object({
  kind: z.enum(ENTRY_KINDS),
  fields: z.record(z.string(), z.unknown()),
  retired: z.boolean(),
});

/**
 * One reader Account on its own page in Безпека: its row and, for
 * every Edition it syncs, the records Sync keeps of it, as a pull answers
 * them, in the order they were kept, a tombstone left out, and the Entries
 * its Favorites, Collections, Hidden Entries and «Знаю» / «Не знаю» marks
 * name, as the content database keeps them now; an id the Edition has no
 * record of has none. Its Sessions, newest first, are when each began and
 * was last used, with no id, token, IP address or user agent.
 */
export const AccountDetailSchema = AccountRowSchema.extend({
  sessions: z.array(z.object({ startedAt: z.string(), lastUsedAt: z.string() })),
  editions: z.array(
    z.object({
      editionId: z.string(),
      records: z.array(RecordChangeSchema),
      entries: z.array(KeptEntrySchema.extend({ id: z.string() })),
    }),
  ),
});

export type AccountDetail = z.infer<typeof AccountDetailSchema>;

/** How many Accounts Безпека lists on one page. */
export const ACCOUNTS_PAGE_SIZE = 50;

/** How many anonymous readers Безпека lists on one page. */
export const ANONYMOUS_READERS_PAGE_SIZE = 50;

/**
 * One reader as PostHog keeps them, by the Install id alone: never an
 * Account id, an email or a Session, and nothing that leads to an Account.
 */
export const AnonymousReaderSchema = z.object({
  installId: z.string(),
  /** The reader's Support code, derived from the Install id as the app shows it (ADR 0245). */
  supportCode: SupportCodeSchema,
  /** The Editions the reader's Analytics events came from, in order. */
  editionIds: z.array(z.string()),
  firstSeenAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  /** The Відвідини the reader began. */
  visits: z.number().int().nonnegative(),
  /** Every Analytics event of the reader. */
  events: z.number().int().nonnegative(),
});

export type AnonymousReader = z.infer<typeof AnonymousReaderSchema>;

/** How many Visits one anonymous reader's page lists at a time. */
export const ANONYMOUS_READER_VISITS_PAGE_SIZE = 20;

/**
 * One anonymous reader's own page in Безпека, by the Install id alone: the
 * head of `AnonymousReaderSchema`, then a card each of the reader's path.
 * Never an Account id, an email or a Session, and nothing that leads to an
 * Account.
 */
export const AnonymousReaderDetailSchema = AnonymousReaderSchema.extend({
  /** The page of the reader's Відвідини asked, newest first, with how many there are. */
  visitPage: z.object({
    visits: z.array(
      z.object({
        beganAt: z.iso.datetime(),
        /** How long the Visit lasted. */
        seconds: CountSchema,
      }),
    ),
    total: CountSchema,
  }),
  /** The screens the reader opened (key: the screen's route), the most first. */
  screens: z.array(z.object({ screen: z.string(), count: CountSchema })),
  /** The reader's taps of each named control on each screen, the most first. */
  taps: z.array(z.object({ screen: z.string(), control: z.string(), count: CountSchema })),
  /** The reader's Games by Game Mode. */
  games: z.array(
    z.object({
      mode: z.string(),
      started: CountSchema,
      finished: CountSchema,
      won: CountSchema,
    }),
  ),
  /** The reader's events of each name on each Kyiv day, the newest day first. */
  eventsByDay: z.array(z.object({ day: z.iso.date(), event: z.string(), count: CountSchema })),
  /** The device facts of the reader's newest event; none without one. Each fact is null when the event lacked it. */
  device: z
    .object({
      device: z.string().nullable(),
      osVersion: z.string().nullable(),
      appVersion: z.string().nullable(),
      language: z.string().nullable(),
      timeZone: z.string().nullable(),
      screenSize: z.string().nullable(),
    })
    .nullable(),
  /** The Variant the reader is in of each A/B Feature Switch, by feature. */
  variants: z.array(z.object({ feature: z.string(), variant: z.string() })),
});

export type AnonymousReaderDetail = z.infer<typeof AnonymousReaderDetailSchema>;
