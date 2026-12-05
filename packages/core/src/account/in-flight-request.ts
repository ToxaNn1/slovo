import type { Answer } from '../retry';
import type { Retried } from './account-api';
import type { AccountApiFailure } from './account-requests';
import type { AccountState } from './account-state';
import type { DeviceSession } from './device-session';

type Unauthorized = Extract<AccountApiFailure, { readonly reason: 'unauthorized' }>;

/** Whether the server answered within the Session, not that the Session has ended. */
export const inSession = <A extends Answer>(answer: A): answer is Exclude<A, Unauthorized> =>
  answer.ok || answer.reason !== 'unauthorized';

/** The state an answer within the Session settles the action in flight in. */
type Settle<A extends Answer> = (
  answer: Exclude<A, Unauthorized>,
) => AccountState | Promise<AccountState>;

/**
 * The rule of the reader's requests: while one is in flight no other starts;
 * a request is tried again by the rule; a 401 signs out with no problem; an
 * answer outdated by a sign-out on the way changes nothing.
 */
export interface InFlightRequests {
  /**
   * Changes to the state `begun`, which shows an action in flight and no
   * problem, when no action is in flight.
   */
  begin(begun: AccountState): boolean;
  /**
   * Makes the request of the action `begun` shows in flight, none while
   * another is: it clears the last problem, shows the action in flight, tries the request
   * again by the rule, and changes to the state `settle` makes of its answer,
   * or to signed out on a 401. An answer outdated by a sign-out on the way
   * changes nothing.
   */
  request<A extends Answer>(
    begun: AccountState,
    call: () => Promise<A>,
    settle: Settle<A>,
  ): Promise<void>;
  /** The request of the action in flight, from its call, tried again by the rule, to the state it settles in. */
  complete<A extends Answer>(call: () => Promise<A>, settle: Settle<A>): Promise<void>;
  /**
   * The steps of the action in flight, each of which tries its own requests
   * again, from the first to the state their answer settles in; an answer
   * outdated by a sign-out on the way changes nothing.
   */
  completeSteps<A extends Answer>(steps: () => Promise<A>, settle: Settle<A>): Promise<void>;
}

export function createInFlightRequests(session: DeviceSession, retried: Retried): InFlightRequests {
  function begin(begun: AccountState): boolean {
    if (session.state.inFlight !== undefined) return false;
    session.change(begun);
    return true;
  }

  async function completeSteps<A extends Answer>(
    steps: () => Promise<A>,
    settle: Settle<A>,
  ): Promise<void> {
    const ended = session.endedSessions;
    let next: AccountState;
    try {
      const answer = await steps();
      if (ended !== session.endedSessions) return;
      next = inSession(answer) ? await settle(answer) : await session.end();
    } catch (error) {
      if (ended === session.endedSessions)
        session.change({ ...session.state, inFlight: undefined });
      throw error;
    }
    session.change({ ...next, inFlight: undefined });
  }

  function complete<A extends Answer>(call: () => Promise<A>, settle: Settle<A>): Promise<void> {
    return completeSteps(() => retried(call), settle);
  }

  return {
    begin,
    complete,
    completeSteps,
    async request(begun, call, settle) {
      if (begin(begun)) await complete(call, settle);
    },
  };
}
