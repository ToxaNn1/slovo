import { z } from 'zod';

import { ADMIN_ERRORS } from '../admin-errors';
import { procedure } from '../procedure';
import { ReasonSchema } from '../reason';
import { ACCESS_WRITE_ERRORS, EmailSchema } from './access';
import { ANALYTICS_ERRORS, FetchedAtSchema } from './analytics';
import { AdminPeriodSchema, DayCountSchema } from './editions';
import {
  AccountDetailSchema,
  AccountRowSchema,
  AnonymousReaderDetailSchema,
  AnonymousReaderSchema,
  SignInLimitSchema,
} from './readers';

/** The readers' Accounts, the anonymous readers and the sign-in counts. */
export const readersContract = {
  listAccounts: procedure
    .route({
      method: 'GET',
      path: '/admin/accounts',
      summary:
        "Every reader's Account, newest first, a page of 50 at a time with the count of every match",
      description:
        'A Безпека procedure: a Власник only, and never logged. A `search` keeps the Accounts whose email holds it, in any case.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        search: z.string().max(200).optional(),
        /** The page from 1, of `ACCOUNTS_PAGE_SIZE` Accounts newest first; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
      }),
    )
    .output(
      z.object({
        accounts: z.array(AccountRowSchema),
        /** How many Accounts match, on every page. */
        total: z.number().int().nonnegative(),
        /** The Accounts made on each of the last 7 Kyiv days, oldest first, the search aside. */
        signupsPerDay: z.array(DayCountSchema),
        /**
         * The Accounts of each Sign-in method, the search aside: a Sign-in code
         * reaches every Account; Apple and Google count those with one recorded.
         */
        signInMethodCounts: z.object({
          code: z.number().int().nonnegative(),
          apple: z.number().int().nonnegative(),
          google: z.number().int().nonnegative(),
        }),
      }),
    ),

  anonymousReaders: procedure
    .route({
      method: 'GET',
      path: '/admin/anonymous-readers',
      summary:
        'The readers PostHog keeps by their Install id, newest last seen first, a page of 50 at a time with the count of all',
      description:
        'A Безпека procedure: a Власник only, and never logged. Over every Edition and all the time PostHog keeps, cached for 10 minutes; no Account id, email or Session.',
      tags: ['admin'],
    })
    .errors(ANALYTICS_ERRORS)
    .input(
      z.strictObject({
        /** The page from 1, of `ANONYMOUS_READERS_PAGE_SIZE` readers; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
        /** Lists only the reader of this Support code (ADR 0245), as typed: none, or one. */
        supportCode: z.string().max(32).optional(),
      }),
    )
    .output(
      z.object({
        readers: z.array(AnonymousReaderSchema),
        /** How many readers there are, on every page. */
        total: z.number().int().nonnegative(),
        fetchedAt: FetchedAtSchema,
      }),
    ),

  anonymousReader: procedure
    .route({
      method: 'GET',
      path: '/admin/anonymous-readers/{installId}',
      summary:
        "One anonymous reader's page by the Install id: Visits a page of 20 at a time, screens, taps, Games, events by day, device facts and A/B Variants; null for an id PostHog has no event of",
      description:
        'A Безпека procedure: a Власник only, and never logged. Over every Edition and all the time PostHog keeps, cached for 10 minutes; no Account id, email or Session.',
      tags: ['admin'],
    })
    .errors(ANALYTICS_ERRORS)
    .input(
      z.strictObject({
        installId: z.string().min(1).max(128),
        /** The page of the Visits from 1, of `ANONYMOUS_READER_VISITS_PAGE_SIZE`; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
      }),
    )
    .output(
      z.object({
        reader: AnonymousReaderDetailSchema.nullable(),
        fetchedAt: FetchedAtSchema,
      }),
    ),

  getAccount: procedure
    .route({
      method: 'GET',
      path: '/admin/accounts/{accountId}',
      summary: "One reader's Account with its Sync records in every Edition, read only",
      description:
        'A Безпека procedure: a Власник only, and never logged. Answers the email, the date, the Google and Apple sign-in methods, when each Session began and was last used and, per Edition, the records Sync keeps, without tombstones; `null` for an id with no Account.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ accountId: z.uuid() }))
    .output(z.object({ account: AccountDetailSchema.nullable() })),

  deleteAccount: procedure
    .route({
      method: 'POST',
      path: '/admin/accounts/{email}/delete',
      summary: "Deletes a reader's Account for good, as the app's own deletion does",
      description:
        'A Власник only. Its Sessions, sign-in methods and Sync records go with it. Refused with `unknown` for an email with no Account.',
      tags: ['admin'],
    })
    .errors(ACCESS_WRITE_ERRORS)
    .input(z.strictObject({ email: EmailSchema, reason: ReasonSchema }))
    .output(z.object({ deleted: z.literal(true) })),

  signInCounts: procedure
    .route({
      method: 'GET',
      path: '/admin/sign-in-counts',
      summary:
        'The Sign-in codes sent and the refusals of each sign-in limit, by Kyiv day over a period',
      description:
        'A Безпека procedure: a Власник only, and never logged. Totals only: no email, address, key or Account.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ period: AdminPeriodSchema }))
    .output(
      z.object({
        /** The Sign-in codes sent on each Kyiv day of the period, oldest first, today last. */
        codesSent: z.array(DayCountSchema),
        /** Each sign-in limit, in `SIGN_IN_LIMITS` order, with its refusals on each Kyiv day of the period. */
        refusals: z.array(z.object({ limit: SignInLimitSchema, perDay: z.array(DayCountSchema) })),
        /** The refusals of each limit of `COUNTER_LIMITS` on each Kyiv day of the period. */
        counterRefusals: z.strictObject({ searchNotFoundPerIp: z.array(DayCountSchema) }),
      }),
    ),
};
