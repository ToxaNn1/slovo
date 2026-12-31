import { z } from 'zod';

import { EditionIdSchema } from '../../edition';
import { ADMIN_ERRORS } from '../admin-errors';
import { procedure } from '../procedure';
import { ReasonSchema } from '../reason';
import {
  ACCESS_WRITE_ERRORS,
  AdminRoleSchema,
  AgentNameSchema,
  CodeSchema,
  EmailSchema,
  OWNER_GRANT_ERRORS,
  OWNER_WRITE_ERRORS,
  PersonRoleSchema,
  SIGN_IN_ERRORS,
  SignedInAdminSchema,
} from './access';
import { DayCountSchema } from './editions';

/** Signing in, the Admin users, the action log and the Агент tokens. */
export const accessContract = {
  requestCode: procedure
    .route({
      method: 'POST',
      path: '/admin/sign-in/code',
      summary: 'Emails a sign-in code to an Admin user',
      description:
        'The code lives 10 minutes. The answer is the same whether the email has an Admin user or not.',
      tags: ['admin'],
    })
    .errors({ NOT_FOUND: ADMIN_ERRORS.NOT_FOUND, FORBIDDEN: ADMIN_ERRORS.FORBIDDEN })
    .input(z.strictObject({ email: EmailSchema }))
    .output(z.object({ sent: z.literal(true) })),

  verifyCode: procedure
    .route({
      method: 'POST',
      path: '/admin/sign-in/code/verify',
      summary: 'Checks the emailed code and answers the next step',
      description:
        'The next step is the TOTP, or its set-up: the secret, its otpauth URL and ten recovery codes, shown this once. Three failed attempts on a code or a TOTP block the email for 15 minutes.',
      tags: ['admin'],
    })
    .errors(SIGN_IN_ERRORS)
    .input(z.strictObject({ email: EmailSchema, code: CodeSchema }))
    .output(
      z.discriminatedUnion('next', [
        z.object({ next: z.literal('totp') }),
        z.object({
          next: z.literal('enrol'),
          secret: z.string(),
          otpauthUrl: z.string(),
          recoveryCodes: z.array(z.string()),
        }),
      ]),
    ),

  signIn: procedure
    .route({
      method: 'POST',
      path: '/admin/sign-in',
      summary: 'Signs in with the emailed code and a TOTP or a recovery code',
      description:
        'Sets the admin session cookie. A recovery code signs in once, in place of the TOTP. An Admin user whose recovery codes were derived from the TOTP secret gets new random ones, answered at each sign-in until `recoveryCodesSaved`.',
      tags: ['admin'],
    })
    .errors(SIGN_IN_ERRORS)
    .input(
      z.strictObject({
        email: EmailSchema,
        code: CodeSchema,
        factor: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('totp'), totp: CodeSchema }),
          z.strictObject({ kind: z.literal('recovery'), recoveryCode: CodeSchema }),
        ]),
      }),
    )
    .output(
      SignedInAdminSchema.extend({
        /** New recovery codes in place of the ones derived from the TOTP secret, shown until saved. */
        recoveryCodes: z.array(z.string()).optional(),
      }),
    ),

  me: procedure
    .route({
      method: 'GET',
      path: '/admin/me',
      summary: 'The signed-in Admin user',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(SignedInAdminSchema),

  sessions: procedure
    .route({
      method: 'GET',
      path: '/admin/sessions',
      summary: '«Мої сесії»: the sessions of the signed-in Admin user',
      description: 'A session ends after 8 idle hours, and 30 days after it began.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(
      z.object({
        sessions: z.array(
          z.object({ createdAt: z.string(), lastSeenAt: z.string(), current: z.boolean() }),
        ),
      }),
    ),

  signOut: procedure
    .route({
      method: 'POST',
      path: '/admin/sign-out',
      summary: 'Ends this session',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ signedOut: z.literal(true) })),

  signOutEverywhere: procedure
    .route({
      method: 'POST',
      path: '/admin/sessions/sign-out',
      summary: '«Вийти всюди»: ends every session of the signed-in Admin user',
      description: "Another Admin user's sessions go on.",
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ signedOut: z.literal(true) })),

  recoveryCodesSaved: procedure
    .route({
      method: 'POST',
      path: '/admin/recovery-codes/saved',
      summary: '«Коди збережено»: the new recovery codes are no longer shown at sign-in',
      description: 'The codes stay in force; only the signed-in Admin user’s own are marked saved.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ saved: z.literal(true) })),

  actions: procedure
    .route({
      method: 'GET',
      path: '/admin/actions',
      summary: 'The Action log, newest first, of one Edition when one is named',
      description:
        'A Безпека procedure: a Власник only. Answers one page of `ACTION_PAGE_SIZE` rows, newest first, and the count of every row; under an Edition, only its rows.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        editionId: EditionIdSchema.optional(),
        /** The page from 1, of `ACTION_PAGE_SIZE` rows newest first; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
      }),
    )
    .output(
      z.object({
        /** The count of every row the filter matches, on every page. */
        total: z.number().int().nonnegative(),
        /** The rows the filter matches on each of the last 14 Kyiv days, oldest first, today last. */
        perDay: z.array(DayCountSchema),
        actions: z.array(
          z.object({
            at: z.string(),
            who: z.discriminatedUnion('kind', [
              z.object({ kind: z.literal('admin-user'), email: z.string() }),
              z.object({ kind: z.literal('agent'), name: z.string() }),
              z.object({ kind: z.literal('command'), command: z.string() }),
            ]),
            /** An `ActionKey` of the catalogue, or a key a row kept from before still holds. */
            what: z.string(),
            before: z.json(),
            after: z.json(),
            reason: z.string().nullable(),
            editionId: z.string().nullable(),
          }),
        ),
      }),
    ),

  people: procedure
    .route({
      method: 'GET',
      path: '/admin/people',
      summary: 'The active Admin users, by email',
      description: 'A Безпека procedure: a Власник only.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(
      z.object({
        people: z.array(
          z.object({ email: z.string(), role: AdminRoleSchema, signedInYet: z.boolean() }),
        ),
      }),
    ),

  invite: procedure
    .route({
      method: 'POST',
      path: '/admin/people',
      summary: 'Invites a person by email as a Власник or an Адмін',
      description:
        'Emails them a notice; they sign in with an emailed code and set up a TOTP. A removed person comes back afresh. Refused with `taken` for an active email. A Власник is invited with a fresh TOTP of the caller.',
      tags: ['admin'],
    })
    .errors({ ...ACCESS_WRITE_ERRORS, ...OWNER_GRANT_ERRORS })
    .input(PersonRoleSchema)
    .output(z.object({ invited: z.literal(true) })),

  setRole: procedure
    .route({
      method: 'PUT',
      path: '/admin/people/{email}/role',
      summary: "Changes a person's role",
      description:
        'Refused with `self` for the caller, `unknown` for an email with no access. The role Власник takes a fresh TOTP of the caller.',
      tags: ['admin'],
    })
    .errors({ ...OWNER_WRITE_ERRORS, ...OWNER_GRANT_ERRORS })
    .input(PersonRoleSchema)
    .output(z.object({ changed: z.literal(true) })),

  removePerson: procedure
    .route({
      method: 'POST',
      path: '/admin/people/{email}/remove',
      summary: "Removes a person's access and ends their sessions",
      description: 'Refused with `self` for the caller, `unknown` for an email with no access.',
      tags: ['admin'],
    })
    .errors(OWNER_WRITE_ERRORS)
    .input(z.strictObject({ email: EmailSchema, reason: ReasonSchema }))
    .output(z.object({ removed: z.literal(true) })),

  agentTokens: procedure
    .route({
      method: 'GET',
      path: '/admin/agent-tokens',
      summary: 'The Агент tokens by name, the revoked ones too',
      description: 'A Безпека procedure: a Власник only. A token itself is never answered again.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(
      z.object({
        tokens: z.array(
          z.object({
            name: z.string(),
            createdAt: z.string(),
            revokedAt: z.string().nullable(),
            /** The Action log rows the Агент wrote on each of the last 7 Kyiv days, oldest first. */
            actionsPerDay: z.array(DayCountSchema),
            /** The authenticated API requests the Агент made on each of the last 7 Kyiv days, oldest first. */
            requestsPerDay: z.array(DayCountSchema),
          }),
        ),
      }),
    ),

  issueAgentToken: procedure
    .route({
      method: 'POST',
      path: '/admin/agent-tokens',
      summary: 'Issues a named Агент token, answered this once',
      description: 'Refused with `name-taken` for a name issued before, revoked or not.',
      tags: ['admin'],
    })
    .errors(ACCESS_WRITE_ERRORS)
    .input(z.strictObject({ name: AgentNameSchema, reason: ReasonSchema }))
    .output(z.object({ name: z.string(), token: z.string() })),

  revokeAgentToken: procedure
    .route({
      method: 'POST',
      path: '/admin/agent-tokens/{name}/revoke',
      summary: "Revokes an Агент's token: it answers 401 from then on",
      description: 'Refused with `unknown` for a name with no token to revoke.',
      tags: ['admin'],
    })
    .errors(ACCESS_WRITE_ERRORS)
    .input(z.strictObject({ name: AgentNameSchema, reason: ReasonSchema }))
    .output(z.object({ revoked: z.literal(true) })),
};
