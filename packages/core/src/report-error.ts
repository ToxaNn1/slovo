/**
 * Leaves the error unhandled, as a rejection no one awaits, which the app's
 * crash reports take: where an error the Core goes on past goes when no
 * `reportError` is given.
 */
export function leaveUnhandled(error: unknown): void {
  void Promise.resolve().then(() => {
    throw error;
  });
}
