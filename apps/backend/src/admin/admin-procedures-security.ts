import type {
  AccessResult,
  AdminAccess,
  AdminRole,
  AdminSignIn,
  LastOwner,
  Mailer,
} from '@slovo/server-core';

import { adminInviteEmail } from './admin-mail';
import { personOf, type Caller } from './admission';
import { adminImplementer, writeOf } from './admin-procedures-parts';

/** Throws the refusal by name of a Безпека write the contract lists. */
function done(
  result: AccessResult,
  errors: {
    CONFLICT: (options: {
      data: { refusal: Extract<AccessResult, { ok: false }>['reason'] };
    }) => Error;
  },
) {
  if (!result.ok) throw errors.CONFLICT({ data: { refusal: result.reason } });
}

/** As `done`, for a change of a person's role or access, which may leave no Власник. */
function changed(
  result: AccessResult | LastOwner,
  errors: Parameters<typeof done>[1] & { PRECONDITION_FAILED: () => Error },
) {
  if (!result.ok && result.reason === 'last-owner') throw errors.PRECONDITION_FAILED();
  done(result, errors);
}

/** Безпека: the Action log, the Admin users and their roles, and the Agent tokens. */
export function securityProcedures({
  admin,
  signIn,
  mailer,
}: {
  readonly admin: AdminAccess;
  readonly signIn: Pick<AdminSignIn, 'confirmTotp'>;
  readonly mailer: Mailer;
}) {
  const os = adminImplementer();

  /** Lets the role be given: Власник takes a fresh TOTP of the caller, as the Vault does. */
  async function mayGive(
    role: AdminRole,
    totp: string | undefined,
    caller: Caller,
    errors: {
      TOTP_REQUIRED: () => Error;
      WRONG_CODE: (options: { data: { attemptsLeft: number } }) => Error;
      TOO_MANY_REQUESTS: (options: { data: { retryAfterSeconds: number } }) => Error;
    },
  ) {
    if (role !== 'owner') return;
    if (totp === undefined) throw errors.TOTP_REQUIRED();
    const confirmed = await signIn.confirmTotp(personOf(caller).email, totp);
    if (confirmed.ok) return;
    throw confirmed.reason === 'wrong-code'
      ? errors.WRONG_CODE({ data: { attemptsLeft: confirmed.attemptsLeft } })
      : errors.TOO_MANY_REQUESTS({ data: { retryAfterSeconds: confirmed.retryAfterSeconds } });
  }

  return {
    actions: os.actions.handler(async ({ input }) => {
      const [{ actions, total }, perDay] = await Promise.all([
        admin.actionPage(input.editionId, input.page ?? 1),
        admin.actionsPerDay(input.editionId),
      ]);
      return {
        total,
        perDay: [...perDay],
        actions: actions.map(({ at, who, what, before, after, reason, editionId }) => ({
          at: at.toISOString(),
          who,
          what,
          before,
          after,
          reason,
          editionId,
        })),
      };
    }),

    people: os.people.handler(async () => {
      const people = await admin.people();
      return {
        people: people.map(({ email, role, totp }) => ({
          email,
          role,
          signedInYet: totp.state === 'on',
        })),
      };
    }),

    invite: os.invite.handler(async ({ context, input, errors }) => {
      await mayGive(input.role, input.totp, context.caller, errors);
      const write = writeOf(context.caller, input.reason);
      const announce = (to: string) => mailer.send({ to, ...adminInviteEmail(input.role) });
      done(await admin.invite(input.email, input.role, write, announce), errors);
      return { invited: true as const };
    }),

    setRole: os.setRole.handler(async ({ context, input, errors }) => {
      await mayGive(input.role, input.totp, context.caller, errors);
      const write = writeOf(context.caller, input.reason);
      changed(await admin.setRole(input.email, input.role, write), errors);
      return { changed: true as const };
    }),

    removePerson: os.removePerson.handler(async ({ context, input, errors }) => {
      const write = writeOf(context.caller, input.reason);
      changed(await admin.remove(input.email, write), errors);
      return { removed: true as const };
    }),

    agentTokens: os.agentTokens.handler(async () => {
      const tokens = await admin.agents();
      const names = tokens.map(({ name }) => name);
      const [actions, requests] = await Promise.all([
        admin.agentActionsPerDay(names),
        admin.agentRequestsPerDay(names),
      ]);
      return {
        tokens: tokens.map(({ name, createdAt, revokedAt }) => ({
          name,
          createdAt: createdAt.toISOString(),
          revokedAt: revokedAt?.toISOString() ?? null,
          actionsPerDay: [...(actions.get(name) ?? [])],
          requestsPerDay: [...(requests.get(name) ?? [])],
        })),
      };
    }),

    issueAgentToken: os.issueAgentToken.handler(async ({ context, input, errors }) => {
      const write = writeOf(context.caller, input.reason);
      const added = await admin.addAgent(input.name, write);
      if (!added.ok) throw errors.CONFLICT({ data: { refusal: 'name-taken' } });
      return { name: input.name, token: added.token };
    }),

    revokeAgentToken: os.revokeAgentToken.handler(async ({ context, input, errors }) => {
      const write = writeOf(context.caller, input.reason);
      if (!(await admin.revokeAgent(input.name, write))) {
        throw errors.CONFLICT({ data: { refusal: 'unknown' } });
      }
      return { revoked: true as const };
    }),
  };
}
