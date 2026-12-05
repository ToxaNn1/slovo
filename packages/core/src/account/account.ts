import { createAnalytics, type AnalyticsSink } from '../analytics/analytics';
import type { Edition } from '../edition/edition';
import type { StatisticsConsent } from '../statistics/statistics-consent';
import type {
  AppleSignInSheet,
  Backend,
  Clock,
  GoogleSignInSheet,
  Random,
  Schedule,
  SessionStore,
} from '../ports';
import { withRetries } from '../retry';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import { accountDeletion } from './account-deletion';
import type { Retried } from './account-api';
import type { AccountParts } from './account-parts';
import { accountRequests } from './account-requests';
import type { Account } from './account-state';
import { createDeviceSession } from './device-session';
import { createInFlightRequests } from './in-flight-request';
import { sessionCheck } from './session-check';
import { sheetSignIn } from './sheet-sign-in';
import { signInCode } from './sign-in-code';
import { signOut } from './sign-out';
import { openUntoldSignOuts } from './untold-sign-outs';

export type { Account, AccountProblem, AccountRequest, AccountState } from './account-state';

/**
 * Opens the Account from the Session the device keeps, apart from the Core
 * composition, since it needs no Language Pack. A fresh install
 * starts signed out: when the user state lacks the installed marker, a Session
 * kept is one an earlier install left in the Keychain, so it is forgotten, the
 * server is told in the background, and the marker is written.
 */
export async function openAccount({
  backend,
  edition,
  googleSheet,
  appleSheet,
  sessions,
  userState,
  clock,
  schedule,
  random,
  analytics: analyticsSink,
  consent,
}: {
  backend: Pick<Backend, 'account'>;
  /** The Edition, which the Sign-in code email and the Google sign-in name, and whose `analytics` switch gates the events. */
  edition: Pick<Edition, 'id' | 'isFeatureEnabled'>;
  googleSheet: GoogleSignInSheet;
  appleSheet: AppleSignInSheet;
  sessions: SessionStore;
  /** The user state, opened, which holds the installed marker. */
  userState: Pick<UserState, 'read' | 'write'>;
  clock: Clock;
  /** What failed requests wait by before they are tried again. */
  schedule: Schedule;
  /** What the waits between tries are jittered by. */
  random: Random;
  /** Where each sign-in is told (ADR 0068), while the reader shares anonymous statistics; nowhere without it. */
  analytics?: AnalyticsSink | undefined;
  /** The Statistics consent of this device (ADR 0210); without it, no one is asked. */
  consent?: StatisticsConsent | undefined;
}): Promise<Account> {
  const api = accountRequests(backend, edition.id);
  const kept = await sessions.read();
  // Signed in while this device holds a Session: read at each event, so it
  // follows a sign-in and a sign-out at once (ADR 0225).
  const analytics = createAnalytics({
    edition,
    userState,
    sink: analyticsSink,
    consent,
    signedIn: () => session.token !== undefined,
  });
  const retried: Retried = (call) => withRetries(call, { schedule, random });
  const signOuts = await openUntoldSignOuts({ sessions, api, retried });
  const session = createDeviceSession({ kept, sessions, googleSheet, clock, analytics, signOuts });
  const flight = createInFlightRequests(session, retried);
  const parts: AccountParts = { api, retried, session, signOuts, flight };

  if ((await userState.read(userStateRecords.installed)) === undefined) {
    const { token } = session;
    if (token !== undefined) {
      await signOuts.add(token);
      session.change(await session.end());
      void signOuts.tell().catch(() => undefined);
    }
    await userState.write(userStateRecords.installed.change(true));
  }

  return {
    get state() {
      return session.state;
    },
    subscribe: session.subscribe,
    ...signInCode({ ...parts, clock }),
    ...sheetSignIn({ ...parts, googleSheet, appleSheet }),
    ...signOut(parts),
    ...accountDeletion({ ...parts, appleSheet }),
    ...sessionCheck({ ...parts, clock }),
  };
}
