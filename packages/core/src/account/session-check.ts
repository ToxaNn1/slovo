import type { Clock } from '../ports';
import type { AccountParts } from './account-parts';
import type { Account } from './account-state';
import { inSession } from './in-flight-request';

/** How long a check of the Session with the server holds, in milliseconds: an hour. */
const CHECK_HOLDS = 60 * 60_000;

/**
 * The Session in the background: the check of it with the server, at most
 * once an hour, and the requests of other modules made with it.
 */
export function sessionCheck({
  api,
  retried,
  session,
  signOuts,
  clock,
}: Pick<AccountParts, 'api' | 'retried' | 'session' | 'signOuts'> & { clock: Clock }): Pick<
  Account,
  'refresh' | 'withSession'
> {
  /** The check of the Session with the server in flight, if any. */
  let checking: Promise<void> | undefined;

  return {
    async refresh() {
      if (signOuts.pending) await signOuts.tell();
      const current = session.token;
      if (current === undefined) return;
      const { checkedAt } = session;
      if (checkedAt !== undefined && clock.now().getTime() - checkedAt < CHECK_HOLDS) return;
      checking ??= (async () => {
        const ended = session.endedSessions;
        const answer = await retried(() => api.me(current));
        if (ended !== session.endedSessions) return;
        if (answer.ok) session.vouch();
        else if (!inSession(answer)) session.change(await session.end());
      })().finally(() => {
        checking = undefined;
      });
      await checking;
    },
    async withSession(lent) {
      const current = session.token;
      if (current === undefined) return undefined;
      const ended = session.endedSessions;
      const answer = await lent(current);
      if (!inSession(answer) && ended === session.endedSessions)
        session.change(await session.end());
      return answer;
    },
  };
}
