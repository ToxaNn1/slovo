import type { AppleSignInSheet } from '../ports';
import type { AccountParts } from './account-parts';
import { problemOf, type Account } from './account-state';

/**
 * Deleting the Account through the server: reads its sign-in methods, asks
 * Apple for a fresh authorization code when it has Sign in with Apple, and
 * sends the deletion with it.
 */
export function accountDeletion({
  api,
  retried,
  session,
  flight,
  appleSheet,
}: Pick<AccountParts, 'api' | 'retried' | 'session' | 'flight'> & {
  appleSheet: AppleSignInSheet;
}): Pick<Account, 'delete'> {
  /**
   * The fresh authorization code of Apple's sheet when the Account has Sign
   * in with Apple; none without it, or when the device has no Apple sheet or
   * it failed: the deletion goes on without a revocation. A cancelled sheet
   * cancels the deletion.
   */
  async function appleCodeFor(
    methods: readonly ('google' | 'apple')[],
  ): Promise<{ readonly cancelled: true } | { readonly cancelled: false; readonly code?: string }> {
    if (!methods.includes('apple')) return { cancelled: false };
    const shown = await appleSheet
      .authorize()
      .catch(() => ({ ok: false, reason: 'unexpected' }) as const);
    if (shown.ok) return { cancelled: false, code: shown.authorizationCode };
    return shown.reason === 'cancelled' ? { cancelled: true } : { cancelled: false };
  }

  return {
    async delete() {
      const current = session.token;
      const from = session.state;
      if (current === undefined || from.status !== 'signed-in') return;
      if (!flight.begin({ ...from, inFlight: 'delete', problem: undefined })) return;
      const cancelled = { ok: false, reason: 'cancelled' } as const;
      await flight.completeSteps(
        async () => {
          const read = await retried(() => api.me(current));
          if (!read.ok) return read;
          const apple = await appleCodeFor(read.signInMethods);
          if (apple.cancelled || session.token !== current) return cancelled;
          return retried(() => api.delete(current, apple.code));
        },
        (answer) => {
          if (answer.ok) return session.end({ revoke: true });
          if (answer.reason === 'cancelled') return from;
          return { ...from, problem: problemOf(answer.reason) };
        },
      );
    },
  };
}
