import { ADMIN_SESSION_COOKIE } from '@slovo/contracts/admin-api';
import type { AdminSignIn, SignInRefused } from '@slovo/server-core';

import { personOf } from './admission';
import { adminImplementer } from './admin-procedures-parts';

/** The path the admin session cookie is sent on: the admin API's. */
const COOKIE_PATH = '/v1/admin';
/** The cookie's life: a session's longest; the backend ends it sooner when idle. */
const COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

const cookie = (value: string, maxAge: number) =>
  `${ADMIN_SESSION_COOKIE}=${value}; Path=${COOKIE_PATH}; Max-Age=${String(maxAge)}; HttpOnly; Secure; SameSite=Strict`;

/** Throws the refusal of a sign-in step the contract lists. */
function refused(
  refusal: SignInRefused,
  errors: {
    UNAUTHORIZED: (options: { data: { attemptsLeft: number } }) => Error;
    TOO_MANY_REQUESTS: (options: { data: { retryAfterSeconds: number } }) => Error;
    CONFLICT: () => Error;
  },
): never {
  switch (refusal.reason) {
    case 'wrong-code':
      throw errors.UNAUTHORIZED({ data: { attemptsLeft: refusal.attemptsLeft } });
    case 'totp-unreadable':
      throw errors.CONFLICT();
    default:
      throw errors.TOO_MANY_REQUESTS({ data: { retryAfterSeconds: refusal.retryAfterSeconds } });
  }
}

/** An Admin user's sign-in and sessions, and the session cookie they carry. */
export function signInProcedures({ signIn }: { readonly signIn: AdminSignIn }) {
  const os = adminImplementer();
  return {
    requestCode: os.requestCode.handler(async ({ context, input }) => {
      await signIn.requestCode(input.email, context.ip);
      return { sent: true as const };
    }),

    verifyCode: os.verifyCode.handler(async ({ context, input, errors }) => {
      const result = await signIn.verifyCode(input.email, input.code, context.ip);
      if (!result.ok) refused(result, errors);
      return result.next === 'totp'
        ? { next: 'totp' as const }
        : {
            next: 'enrol' as const,
            secret: result.secret,
            otpauthUrl: result.otpauthUrl,
            recoveryCodes: [...result.recoveryCodes],
          };
    }),

    signIn: os.signIn.handler(async ({ context, input, errors }) => {
      const result = await signIn.signIn(input.email, input.code, input.factor, context.ip);
      if (!result.ok) refused(result, errors);
      context.resHeaders?.append('set-cookie', cookie(result.token, COOKIE_MAX_AGE_SECONDS));
      return {
        email: result.email,
        role: result.role,
        ...(result.recoveryCodes === undefined ? {} : { recoveryCodes: [...result.recoveryCodes] }),
      };
    }),

    me: os.me.handler(({ context }) => {
      const { email, role } = personOf(context.caller);
      return { email, role };
    }),

    sessions: os.sessions.handler(async ({ context }) => {
      const caller = personOf(context.caller);
      const sessions = await signIn.sessionsOf(caller.token);
      return {
        sessions: sessions.map(({ createdAt, lastSeenAt, current }) => ({
          createdAt: createdAt.toISOString(),
          lastSeenAt: lastSeenAt.toISOString(),
          current,
        })),
      };
    }),

    signOut: os.signOut.handler(async ({ context }) => {
      const caller = personOf(context.caller);
      await signIn.signOut(caller.token);
      context.resHeaders?.append('set-cookie', cookie('', 0));
      return { signedOut: true as const };
    }),

    signOutEverywhere: os.signOutEverywhere.handler(async ({ context }) => {
      const caller = personOf(context.caller);
      await signIn.signOutEverywhere(caller.token);
      context.resHeaders?.append('set-cookie', cookie('', 0));
      return { signedOut: true as const };
    }),

    recoveryCodesSaved: os.recoveryCodesSaved.handler(async ({ context }) => {
      await signIn.recoveryCodesSaved(personOf(context.caller).token);
      return { saved: true as const };
    }),
  };
}
