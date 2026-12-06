import { fill, type EditionStrings, type Plural } from '@slovo/contracts';
import { localTimeOf, type AccountState, type Clock } from '@slovo/core';

type AccountStrings = EditionStrings['account'];

/** What the Account row of Settings says: its line and the value beside its chevron. */
export interface AccountRowSummary {
  readonly subtitle: string | undefined;
  readonly value: string | undefined;
}

/**
 * The Account row of Settings (board 11, screen 83): «Без входу» while signed
 * out; «Слова синхронізуються» and the email once signed in; nothing while
 * the Account opens.
 */
export function accountSummary(
  state: AccountState | undefined,
  strings: EditionStrings['settings']['rowSubtitles'],
): AccountRowSummary {
  if (state === undefined) return { subtitle: undefined, value: undefined };
  return state.status === 'signed-in'
    ? { subtitle: strings.signedIn, value: state.email }
    : { subtitle: strings.signedOut, value: undefined };
}

const MINUTE = 60_000;
const twoDigits = (value: number) => String(value).padStart(2, '0');

/**
 * The line under the field of the SLOVO ID screen for the last request's
 * problem, if any, which stays until the next request: no connection too.
 * Too many requests says the time the backend takes them again, when it
 * said, to the minute after it so that a try at that time goes through.
 */
export function accountProblemLine({
  state,
  strings,
  count,
  clock,
}: {
  state: AccountState;
  strings: AccountStrings;
  count: (forms: Plural, count: number) => string;
  clock: Clock;
}): string | undefined {
  if (state.problem === undefined) return undefined;
  // A wrong code always comes with its tries left.
  if (state.problem === 'wrong-code') {
    return count(strings.problems['wrong-code'], state.triesLeft ?? 0);
  }
  if (state.problem === 'too-many-requests' && state.status !== 'signed-in') {
    const { tryAgainAt } = state;
    if (tryAgainAt !== undefined) {
      const minute = new Date(Math.ceil(tryAgainAt.getTime() / MINUTE) * MINUTE);
      const { hour, minute: past } = localTimeOf(minute, clock);
      return fill(strings.tooManyRequestsUntil, { time: `${twoDigits(hour)}:${twoDigits(past)}` });
    }
  }
  return strings.problems[state.problem];
}
