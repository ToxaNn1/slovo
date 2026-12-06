import type { AppleSignInSheet, GoogleSignInSheet, SignInSheet } from '../ports';
import type { AccountParts } from './account-parts';
import type { IdTokenSignIn } from './account-requests';
import { problemOf, type Account, type SheetSignIn } from './account-state';

/** Signing in through a provider's sheet, Google's or Apple's (ADR 0047). */
export function sheetSignIn({
  api,
  session,
  flight,
  googleSheet,
  appleSheet,
}: Pick<AccountParts, 'api' | 'session' | 'flight'> & {
  googleSheet: GoogleSignInSheet;
  appleSheet: AppleSignInSheet;
}): Pick<Account, 'signInWithGoogle' | 'signInWithApple'> {
  /**
   * Signs in through a provider's sheet as the request `name`, when signed
   * out: shows the sheet, which counts as the request in flight, and sends
   * the identity token it answers with `send`. A sheet the reader cancels
   * leaves the Account as it was, with no problem; a refused token is the
   * problem `refused`.
   */
  async function signInThrough(
    name: SheetSignIn,
    sheet: SignInSheet,
    send: (idToken: string) => Promise<IdTokenSignIn>,
  ): Promise<void> {
    const from = session.state;
    if (
      from.status !== 'signed-out' ||
      !flight.begin({ ...from, inFlight: name, problem: undefined, tryAgainAt: undefined })
    )
      return;
    let shown: Awaited<ReturnType<SignInSheet['signIn']>>;
    try {
      shown = await sheet.signIn();
    } catch (error) {
      session.change({ ...session.state, inFlight: undefined });
      throw error;
    }
    if (!shown.ok) {
      session.change({
        ...from,
        problem: shown.reason === 'cancelled' ? undefined : shown.reason,
        tryAgainAt: undefined,
      });
      return;
    }
    await flight.complete(
      () => send(shown.idToken),
      (answer) =>
        answer.ok
          ? session.start(
              { token: answer.token, email: answer.email },
              name === 'signInWithGoogle' ? 'google' : 'apple',
            )
          : { ...from, problem: problemOf(answer.reason), tryAgainAt: undefined },
    );
  }

  return {
    signInWithGoogle: () =>
      signInThrough('signInWithGoogle', googleSheet, (idToken) => api.signInWithGoogle(idToken)),
    signInWithApple: () =>
      signInThrough('signInWithApple', appleSheet, (idToken) => api.signInWithApple(idToken)),
  };
}
