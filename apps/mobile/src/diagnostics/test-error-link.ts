import { logError } from './log';

// Development tooling only: `+native-intent.tsx` imports this module inside a
// `__DEV__` branch, so a production bundle holds none of it.

/** `dev/sentry-test`, with or without the scheme and Expo Go's `/--/`, and `?unhandled`. */
const testErrorLink =
  /^(?:[a-z][a-z0-9+.-]*:\/\/(?:[^/?#]*\/+--(?=\/))?)?\/*(?:--\/+)?dev\/sentry-test\/?(\?unhandled)?$/i;

/**
 * Fires a test error at crash reports for `slovo://dev/sentry-test`: a handled
 * one through the app's log, or with `?unhandled` one that nothing catches,
 * thrown from a timer. Gives the path to open meanwhile, the Feed, or nothing
 * for any other link. Metro must run with `EXPO_PUBLIC_SENTRY_DSN` set; the
 * report lands in the `development` environment.
 */
export function openTestErrorLink(path: string): string | undefined {
  const match = testErrorLink.exec(path);
  if (match === null) return undefined;
  if (match[1] === undefined) {
    logError('Sentry test error', new Error('Sentry test error (handled)'));
  } else {
    setTimeout(() => {
      throw new Error('Sentry test error (unhandled)');
    }, 0);
  }
  return '/';
}
