import { afterEach, describe, expect, it, vi } from 'vitest';

import { reportLoggedErrorsTo, type LoggedErrorReporter } from './log';
import { openTestErrorLink } from './test-error-link';

afterEach(() => {
  reportLoggedErrorsTo(undefined);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the test error link', () => {
  it('sends a handled test error to crash reports and opens the Feed', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reported = vi.fn<LoggedErrorReporter>();
    reportLoggedErrorsTo(reported);

    expect(openTestErrorLink('slovo://dev/sentry-test')).toBe('/');
    expect(openTestErrorLink('exp://127.0.0.1:8197/--/dev/sentry-test/')).toBe('/');

    expect(reported).toHaveBeenCalledTimes(2);
    const [what, error] = reported.mock.calls[0] ?? [];
    expect(what).toBe('Sentry test error');
    expect(error).toBeInstanceOf(Error);
  });

  it('throws an unhandled test error with ?unhandled, so the crash path is tried too', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reported = vi.fn();
    reportLoggedErrorsTo(reported);

    expect(openTestErrorLink('slovo://dev/sentry-test?unhandled')).toBe('/');

    expect(reported).not.toHaveBeenCalled();
    expect(() => vi.runAllTimers()).toThrow('Sentry test error (unhandled)');
  });

  it('leaves any other link alone', () => {
    expect(openTestErrorLink('slovo://dev/state/fresh')).toBeUndefined();
    expect(openTestErrorLink('slovo://entry/w_one')).toBeUndefined();
    expect(openTestErrorLink('https://slovo.app/dev/sentry-testing')).toBeUndefined();
  });
});
