import type { Analytics, SignInMethod } from '../analytics/analytics';
import { createSubscribers } from '../in-turn';
import type { Clock, GoogleSignInSheet, KeptSession, SessionStore } from '../ports';
import { signedIn, signedOut, type AccountState } from './account-state';
import type { UntoldSignOuts } from './untold-sign-outs';

/**
 * This device's Session and the Account state it shows: the one place that
 * starts and ends the Session and tells the subscribers of each change.
 */
export interface DeviceSession {
  /** The Account as it stands. */
  readonly state: AccountState;
  /** The token of this device's Session, while signed in. */
  readonly token: string | undefined;
  /** When the server last vouched for the Session, in milliseconds; never for a Session kept from before. */
  readonly checkedAt: number | undefined;
  /** How many Sessions this device has ended: an answer that comes after one ended is outdated. */
  readonly endedSessions: number;
  /** Calls `listener` after each change of the state. Returns the call that stops it. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Changes the state to `next` and tells the subscribers. */
  change(next: AccountState): void;
  /** Notes that the server vouched for the Session now. */
  vouch(): void;
  /**
   * Forgets this device's Session, so the answers in flight with it are
   * outdated, and the Google sign-in with it, revoked when the Account is
   * deleted; answers signed out. A Session or a Google sign-in that fails to
   * be forgotten changes nothing: the Session the device still keeps is
   * checked with the server, and forgotten again, after the next launch.
   */
  end(options?: { revoke?: boolean }): Promise<AccountState>;
  /**
   * Keeps the Session a sign-in by `method` started, tells it to Analytics,
   * and answers signed in. A Session the device fails to keep is signed out
   * on the server, so none is left there that no device holds.
   */
  start(session: { token: string; email: string }, method: SignInMethod): Promise<AccountState>;
}

export function createDeviceSession({
  kept,
  sessions,
  googleSheet,
  clock,
  analytics,
  signOuts,
}: {
  /** The Session the device kept, if any. */
  kept: KeptSession | undefined;
  sessions: SessionStore;
  googleSheet: GoogleSignInSheet;
  clock: Clock;
  analytics: Pick<Analytics, 'track'>;
  signOuts: UntoldSignOuts;
}): DeviceSession {
  const subscribers = createSubscribers();
  let state: AccountState = kept === undefined ? signedOut : signedIn(kept.email);
  let token = kept?.token;
  let checkedAt: number | undefined;
  let endedSessions = 0;

  return {
    get state() {
      return state;
    },
    get token() {
      return token;
    },
    get checkedAt() {
      return checkedAt;
    },
    get endedSessions() {
      return endedSessions;
    },
    subscribe: subscribers.subscribe,
    change(next) {
      state = next;
      subscribers.tell();
    },
    vouch() {
      checkedAt = clock.now().getTime();
    },
    async end({ revoke = false } = {}) {
      endedSessions += 1;
      token = undefined;
      checkedAt = undefined;
      await sessions.forget().catch(() => undefined);
      await googleSheet.forget({ revoke }).catch(() => undefined);
      return signedOut;
    },
    async start(session, method) {
      try {
        await sessions.keep(session);
      } catch (error) {
        await signOuts.add(session.token);
        await signOuts.tell().catch(() => undefined);
        throw error;
      }
      token = session.token;
      checkedAt = clock.now().getTime();
      // Told once the Session is held, so the event says the reader is signed in.
      await analytics.track('signedIn', { method }).catch(() => undefined);
      return signedIn(session.email);
    },
  };
}
