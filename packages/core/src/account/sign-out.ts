import type { AccountParts } from './account-parts';
import { problemOf, type Account } from './account-state';

/** Signing out: this device at once, even offline, or every Session of the Account through the server. */
export function signOut({
  api,
  session,
  signOuts,
  flight,
}: Pick<AccountParts, 'api' | 'session' | 'signOuts' | 'flight'>): Pick<
  Account,
  'signOut' | 'signOutEverywhere'
> {
  return {
    async signOut() {
      const { token } = session;
      if (token === undefined) return;
      await signOuts.add(token);
      session.change(await session.end());
      await signOuts.tell();
    },
    async signOutEverywhere() {
      const current = session.token;
      const from = session.state;
      if (current === undefined || from.status !== 'signed-in') return;
      await flight.request(
        { ...from, inFlight: 'signOutEverywhere', problem: undefined },
        () => api.signOutEverywhere(current),
        (answer) => (answer.ok ? session.end() : { ...from, problem: problemOf(answer.reason) }),
      );
    },
  };
}
