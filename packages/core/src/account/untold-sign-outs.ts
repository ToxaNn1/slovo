import type { SessionStore } from '../ports';
import type { AccountApi, Retried } from './account-api';

/**
 * The Sessions signed out on this device that the server has not heard of
 * yet, kept in the Session store too, so a launch after the app was killed
 * still tells them.
 */
export interface UntoldSignOuts {
  /** Whether a sign-out is still to tell. */
  readonly pending: boolean;
  /** Notes a Session ended on this device for the server to be told of, once. */
  add(ended: string): Promise<void>;
  /** Tells the server of each sign-out it has not heard of, until one finds no server. */
  tell(): Promise<void>;
}

/** Opens the sign-outs still to tell from the Session store; a store that fails to read them has none. */
export async function openUntoldSignOuts({
  sessions,
  api,
  retried,
}: {
  sessions: SessionStore;
  api: Pick<AccountApi, 'signOut'>;
  retried: Retried;
}): Promise<UntoldSignOuts> {
  const untold: string[] = [...(await sessions.untold().catch(() => []))];
  let telling: Promise<void> | undefined;

  /** Keeps the sign-outs still to tell on the device; one that fails to be kept is told by this run alone. */
  const keepUntold = () => sessions.keepUntold(untold).catch(() => undefined);

  return {
    get pending() {
      return untold.length > 0;
    },
    async add(ended) {
      if (!untold.includes(ended)) untold.push(ended);
      await keepUntold();
    },
    tell() {
      telling ??= (async () => {
        let next = untold[0];
        while (next !== undefined) {
          const signedOutToken = next;
          const answer = await retried(() => api.signOut(signedOutToken));
          // A Session the server has ended already needs no telling, and one it
          // answers unexpectedly no telling changes.
          if (!answer.ok && answer.reason !== 'unauthorized' && answer.reason !== 'unexpected')
            return;
          untold.shift();
          await keepUntold();
          next = untold[0];
        }
      })().finally(() => {
        telling = undefined;
      });
      return telling;
    },
  };
}
