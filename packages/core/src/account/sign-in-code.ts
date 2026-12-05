import { AccountEmailSchema, SignInCodeSchema } from '@slovo/contracts';

import type { Clock } from '../ports';
import type { AccountParts } from './account-parts';
import { problemOf, signedOut, type Account, type AccountState } from './account-state';

/** How long after a Sign-in code was sent another can be sent, in milliseconds. */
const RESEND_AFTER = 60_000;

/** Signing in by a Sign-in code: sending it, sending it again, changing the email and checking the code. */
export function signInCode({
  api,
  session,
  flight,
  clock,
}: Pick<AccountParts, 'api' | 'session' | 'flight'> & { clock: Clock }): Pick<
  Account,
  'requestCode' | 'resendCode' | 'changeEmail' | 'verifyCode'
> {
  /** Sends a Sign-in code to `email` as the request `begun` shows in flight. */
  function sendCode(
    begun: Extract<AccountState, { status: 'signed-out' | 'code-sent' }>,
    email: string,
  ): Promise<void> {
    return flight.request(
      begun,
      () => api.requestCode(email),
      (answer): AccountState =>
        answer.ok
          ? {
              status: 'code-sent',
              email,
              resendAt: new Date(clock.now().getTime() + RESEND_AFTER),
              triesLeft: undefined,
              inFlight: undefined,
              problem: undefined,
            }
          : { ...begun, problem: problemOf(answer.reason) },
    );
  }

  return {
    async requestCode(typed) {
      const { state } = session;
      if (state.status !== 'signed-out' || state.inFlight !== undefined) return;
      if (typed.trim() === '') {
        session.change({ ...state, problem: 'no-email' });
        return;
      }
      const email = AccountEmailSchema.safeParse(typed);
      if (!email.success) {
        session.change({ ...state, problem: 'invalid-email' });
        return;
      }
      await sendCode({ ...state, inFlight: 'requestCode', problem: undefined }, email.data);
    },
    async resendCode() {
      const { state } = session;
      if (state.status !== 'code-sent' || clock.now() < state.resendAt) return;
      await sendCode({ ...state, inFlight: 'resendCode', problem: undefined }, state.email);
    },
    changeEmail() {
      const { state } = session;
      if (state.status === 'code-sent' && state.inFlight === undefined) session.change(signedOut);
    },
    async verifyCode(typed) {
      const sent = session.state;
      if (sent.status !== 'code-sent' || sent.inFlight !== undefined) return;
      const code = typed.trim();
      if (!SignInCodeSchema.safeParse(code).success) return;
      await flight.request(
        { ...sent, inFlight: 'verifyCode', problem: undefined },
        () => api.verifyCode(sent.email, code),
        async (answer) => {
          if (answer.ok) {
            return session.start({ token: answer.token, email: answer.email }, 'signInCode');
          }
          if (answer.reason === 'wrong-code') {
            return { ...sent, triesLeft: answer.triesLeft, problem: 'wrong-code' };
          }
          return { ...sent, problem: problemOf(answer.reason) };
        },
      );
    },
  };
}
