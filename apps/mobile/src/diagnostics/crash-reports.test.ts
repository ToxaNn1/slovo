import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ErrorEvent, TransactionEvent } from '@sentry/react-native';

import {
  APP_START_SAMPLE_RATE,
  MAX_LOGGED_ERRORS_PER_LAUNCH,
  startCrashReports,
  type CrashReportsSdk,
} from './crash-reports';
import { logError, logWarning } from './log';

const EMAIL = 'reader@example.com';
const IP = '203.0.113.7';
const ACCOUNT_ID = 'acc_7f3c9a1e2b4d4c0f9e8a6b5c4d3e2f1a';

/** Stands in for Sentry's SDK: it keeps the options it was started with. */
function fakeSentry() {
  const init = vi.fn<CrashReportsSdk['init']>();
  const appLoaded = vi.fn<CrashReportsSdk['appLoaded']>();
  const appStartIntegration = vi.fn<CrashReportsSdk['appStartIntegration']>((options) => ({
    name: 'AppStart',
    standalone: options?.standalone,
  }));
  const captureException = vi.fn<CrashReportsSdk['captureException']>(() => 'event-id');
  const load = vi.fn(() => ({ init, appLoaded, appStartIntegration, captureException }));
  const options = () => init.mock.calls[0]?.[0];
  return {
    load,
    init,
    appLoaded,
    captureException,
    /** The integrations the SDK would run, given its defaults' names. */
    integrations(defaults: readonly string[]) {
      const chosen = options()?.integrations;
      const given = defaults.map((name) => ({ name }));
      return typeof chosen === 'function' ? chosen(given) : given;
    },
    /** What the SDK would send for the transaction, or null when it sends nothing. */
    sentTransaction(event: TransactionEvent) {
      const beforeSendTransaction = options()?.beforeSendTransaction;
      if (beforeSendTransaction === undefined) return event;
      return beforeSendTransaction(event, {}) as TransactionEvent | null;
    },
    /** What the SDK would send for `event`, or null when it sends nothing. */
    sent(event: ErrorEvent) {
      const [options] = init.mock.calls[0] ?? [];
      const beforeSend = options?.beforeSend;
      if (beforeSend === undefined) return event;
      return beforeSend(event, {}) as ErrorEvent | null;
    },
    breadcrumbKept() {
      const [options] = init.mock.calls[0] ?? [];
      return options?.beforeBreadcrumb?.({ message: EMAIL }) ?? null;
    },
  };
}

/** A crash as the SDK would gather it, full of what must not leave the phone. */
const crash: ErrorEvent = {
  type: undefined,
  message: `Could not sign in ${EMAIL}`,
  exception: {
    values: [
      {
        type: 'Error',
        value: `Account ${ACCOUNT_ID} refused for ${EMAIL} from ${IP}`,
        stacktrace: { frames: [{ filename: 'app:///main.jsbundle', function: 'signIn' }] },
      },
    ],
  },
  user: { id: ACCOUNT_ID, email: EMAIL, ip_address: IP },
  request: { url: 'https://api.example.com/auth', headers: { authorization: 'Bearer x' } },
  breadcrumbs: [{ message: `typed ${EMAIL}` }],
  server_name: "Reader's iPhone",
  contexts: { device: { name: "Reader's iPhone", model: 'iPhone17,3' } },
};

describe('crash reports', () => {
  it('starts nothing without a DSN', () => {
    const sentry = fakeSentry();

    startCrashReports(undefined, 'production', 'ios', undefined, sentry.load);
    startCrashReports('', 'production', 'ios', undefined, sentry.load);

    expect(sentry.load).not.toHaveBeenCalled();
  });

  it('starts Sentry with the DSN as Sentry reads it when the build gives it with spaces or quotes', () => {
    const sentry = fakeSentry();

    startCrashReports(
      ' "https://key@o1.ingest.de.sentry.io/42"\n',
      'beta',
      'ios',
      undefined,
      sentry.load,
    );

    expect(sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({ dsn: 'https://key@o1.ingest.de.sentry.io/42' }),
    );
  });

  it('starts nothing and says so in the device log when the DSN is not one', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const sentry = fakeSentry();

    for (const dsn of ['key@o1.ingest.de.sentry.io/42', 'https://key@o1.ingest.de.sentry.io/42/']) {
      startCrashReports(dsn, 'beta', 'ios', undefined, sentry.load);
    }

    expect(sentry.load).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[0]?.[1])).toContain('not a Sentry DSN');
    warn.mockRestore();
  });

  it("says in the device log when Sentry's native SDK did not start, which would drop every report", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const sentry = fakeSentry();
    startCrashReports(
      'https://key@o1.ingest.de.sentry.io/42',
      'beta',
      'ios',
      undefined,
      sentry.load,
    );
    const onReady = sentry.init.mock.calls[0]?.[0]?.onReady;

    onReady?.({ didCallNativeInit: true });
    expect(warn).not.toHaveBeenCalled();
    onReady?.({ didCallNativeInit: false });
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('starts Sentry with the DSN, and the event sent carries no email, IP, user or Account id', () => {
    const sentry = fakeSentry();

    startCrashReports(
      'https://key@o1.ingest.sentry.io/1',
      'production',
      'ios',
      undefined,
      sentry.load,
    );

    expect(sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({ dsn: 'https://key@o1.ingest.sentry.io/1', sendDefaultPii: false }),
    );
    const sent = sentry.sent(crash);
    expect(sent).not.toBeNull();
    const text = JSON.stringify(sent);
    expect(text).not.toContain(EMAIL);
    expect(text).not.toContain(IP);
    expect(text).not.toContain(ACCOUNT_ID);
    expect(text).not.toContain('Reader');
    expect(sent).not.toHaveProperty('user');
    expect(sent).not.toHaveProperty('request');
    expect(sent).not.toHaveProperty('breadcrumbs');
    // What the owner needs to find the bug stays.
    expect(sent?.exception?.values?.[0]?.stacktrace?.frames?.[0]?.function).toBe('signIn');
    expect(sent?.contexts?.device?.model).toBe('iPhone17,3');
  });

  it.each(['android', 'ios'] as const)(
    'tags each report and app start with the platform it comes from, %s',
    (platform) => {
      const sentry = fakeSentry();

      startCrashReports(
        'https://key@o1.ingest.sentry.io/1',
        'production',
        platform,
        undefined,
        sentry.load,
      );

      expect(sentry.sent(crash)?.tags).toEqual(expect.objectContaining({ platform }));
      const appStart: TransactionEvent = {
        type: 'transaction',
        contexts: { trace: { op: 'app.start', span_id: 'a', trace_id: 'b' } },
      };
      expect(sentry.sentTransaction(appStart)?.tags).toEqual({ platform });
    },
  );

  it('tracks release-health sessions, so crash-free users are counted, still with no user', () => {
    const sentry = fakeSentry();

    startCrashReports(
      'https://key@o1.ingest.sentry.io/1',
      'production',
      'ios',
      undefined,
      sentry.load,
    );

    expect(sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({ enableAutoSessionTracking: true, sendDefaultPii: false }),
    );
    expect(sentry.init.mock.calls[0]?.[0]).not.toHaveProperty('initialScope');
  });

  it("names the environment by the build's update channel, so beta and the App Store stay apart", () => {
    const environmentOf = (channel: string | null) => {
      const sentry = fakeSentry();
      startCrashReports(
        'https://key@o1.ingest.sentry.io/1',
        channel,
        'ios',
        undefined,
        sentry.load,
      );
      return sentry.init.mock.calls[0]?.[0]?.environment;
    };

    expect(environmentOf('beta')).toBe('beta');
    expect(environmentOf('production')).toBe('production');
    // A development build and Expo Go run no channel.
    expect(environmentOf(null)).toBe('development');
    expect(environmentOf('')).toBe('development');
  });

  it('names the release and dist it is given, so an Android crash lands in its own release', () => {
    const sentry = fakeSentry();
    const release = { release: 'app.slovo.uk.android@1.0.1+45', dist: '45' };
    startCrashReports('https://key@o1.ingest.sentry.io/1', 'beta', 'android', release, sentry.load);

    expect(sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({ release: 'app.slovo.uk.android@1.0.1+45', dist: '45' }),
    );
  });

  it("leaves the release to Sentry's SDK when the binary names none (Expo Go)", () => {
    const sentry = fakeSentry();
    startCrashReports('https://key@o1.ingest.sentry.io/1', 'beta', 'ios', undefined, sentry.load);

    expect(sentry.init.mock.calls[0]?.[0]).not.toHaveProperty('release');
    expect(sentry.init.mock.calls[0]?.[0]).not.toHaveProperty('dist');
  });

  it('keeps no breadcrumbs', () => {
    const sentry = fakeSentry();

    startCrashReports(
      'https://key@o1.ingest.sentry.io/1',
      'production',
      'ios',
      undefined,
      sentry.load,
    );

    expect(sentry.breadcrumbKept()).toBeNull();
  });

  it('measures app start alone, on a sample of launches, and propagates no trace', () => {
    const sentry = fakeSentry();

    startCrashReports(
      'https://key@o1.ingest.sentry.io/1',
      'production',
      'ios',
      undefined,
      sentry.load,
    );

    expect(sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        tracesSampleRate: APP_START_SAMPLE_RATE,
        tracePropagationTargets: [],
        enableUserInteractionTracing: false,
        enableCaptureFailedRequests: false,
        attachScreenshot: false,
        attachViewHierarchy: false,
      }),
    );
    expect(APP_START_SAMPLE_RATE).toBeGreaterThan(0);
    expect(APP_START_SAMPLE_RATE).toBeLessThanOrEqual(0.25);
    // The defaults Sentry adds once tracing is on: navigation, network and render spans.
    const kept = sentry.integrations([
      'ReactNativeErrorHandlers',
      'ReactNativeTracing',
      'AppRegistry',
      'ExpoRouter',
      'NativeFrames',
      'StallTracking',
      'UserInteraction',
      'TimeToDisplay',
      'AppStart',
    ]);
    expect(kept).toEqual([
      { name: 'ReactNativeErrorHandlers' },
      { name: 'AppStart', standalone: true },
    ]);
  });

  it('sends an app start with its app start spans alone, and nothing personal', () => {
    const sentry = fakeSentry();
    startCrashReports(
      'https://key@o1.ingest.sentry.io/1',
      'production',
      'ios',
      undefined,
      sentry.load,
    );
    const appStart: TransactionEvent = {
      type: 'transaction',
      transaction: 'App Start',
      contexts: {
        trace: { op: 'app.start', span_id: 'a', trace_id: 'b' },
        device: { name: "Reader's iPhone", model: 'iPhone17,3' },
      },
      spans: [
        {
          op: 'app.start',
          description: 'JS Bundle Execution Start',
          span_id: 'c',
          trace_id: 'b',
          start_timestamp: 1,
          data: {},
        },
        {
          op: 'http.client',
          description: `GET https://api.example.com/v1/account?email=${EMAIL}`,
          span_id: 'd',
          trace_id: 'b',
          start_timestamp: 1,
          data: {},
        },
      ],
      user: { id: ACCOUNT_ID, email: EMAIL, ip_address: IP },
      request: { url: `https://api.example.com/?email=${EMAIL}` },
      breadcrumbs: [{ message: `typed ${EMAIL}` }],
      server_name: "Reader's iPhone",
      extra: { email: EMAIL },
    };

    const sent = sentry.sentTransaction(appStart);

    const text = JSON.stringify(sent);
    expect(text).not.toContain(EMAIL);
    expect(text).not.toContain(IP);
    expect(text).not.toContain(ACCOUNT_ID);
    expect(text).not.toContain('Reader');
    expect(text).not.toContain('api.example.com');
    expect(sent?.spans?.map(({ op }) => op)).toEqual(['app.start']);
    expect(sent?.contexts?.device?.model).toBe('iPhone17,3');
  });

  it('sends no transaction but the app start', () => {
    const sentry = fakeSentry();
    startCrashReports(
      'https://key@o1.ingest.sentry.io/1',
      'production',
      'ios',
      undefined,
      sentry.load,
    );

    const screen: TransactionEvent = {
      type: 'transaction',
      transaction: '/words/[id]',
      contexts: { trace: { op: 'navigation', span_id: 'a', trace_id: 'b' } },
    };

    expect(sentry.sentTransaction(screen)).toBeNull();
  });

  it('ends the app start once the first screen is drawn, and does nothing without a DSN', () => {
    const sentry = fakeSentry();

    startCrashReports(undefined, 'production', 'ios', undefined, sentry.load).appLoaded();
    expect(sentry.load).not.toHaveBeenCalled();

    startCrashReports(
      'https://key@o1.ingest.sentry.io/1',
      'production',
      'ios',
      undefined,
      sentry.load,
    ).appLoaded();
    expect(sentry.appLoaded).toHaveBeenCalledTimes(1);
  });
});

describe('errors the app logs', () => {
  const DSN = 'https://key@o1.ingest.sentry.io/1';

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Keeps the console quiet: the device log is not what these tests read. */
  function quietConsole() {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  }

  it('go to Sentry as handled errors, named by what failed, once crash reports are started', () => {
    quietConsole();
    const sentry = fakeSentry();
    startCrashReports(DSN, 'production', 'ios', undefined, sentry.load);

    logError('Could not open the Language Pack', new Error('disk full'));

    expect(sentry.captureException).toHaveBeenCalledTimes(1);
    const [error, hint] = sentry.captureException.mock.calls[0] ?? [];
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('disk full');
    expect(hint).toEqual({ tags: { failure: 'Could not open the Language Pack' } });
  });

  it('reach Sentry with no email, IP address or Account id in them', () => {
    quietConsole();
    const sentry = fakeSentry();
    startCrashReports(DSN, 'production', 'ios', undefined, sentry.load);

    logError(`Could not refresh ${EMAIL}`, new Error(`Account ${ACCOUNT_ID} from ${IP}`));
    logError('Could not read the settings', `refused for ${EMAIL}`);

    const sent = JSON.stringify(
      sentry.captureException.mock.calls.map(([error, hint]) => [
        error instanceof Error ? `${error.message} ${error.stack ?? ''}` : error,
        hint,
      ]),
    );
    expect(sentry.captureException).toHaveBeenCalledTimes(2);
    for (const secret of [EMAIL, IP, ACCOUNT_ID]) expect(sent).not.toContain(secret);
    const [notAnError] = sentry.captureException.mock.calls[1] ?? [];
    expect(notAnError).toBeInstanceOf(Error);
  });

  it('go once per failure per launch, so one failure in a loop does not spend the quota', () => {
    quietConsole();
    const sentry = fakeSentry();
    startCrashReports(DSN, 'production', 'ios', undefined, sentry.load);

    for (let i = 0; i < 5; i += 1)
      logError('Could not read a Recording', new Error(`try ${String(i)}`));
    logError('Could not open the store', new Error('no store'));

    expect(sentry.captureException).toHaveBeenCalledTimes(2);
  });

  it('stop going after a cap per launch', () => {
    quietConsole();
    const sentry = fakeSentry();
    startCrashReports(DSN, 'production', 'ios', undefined, sentry.load);

    for (let i = 0; i < MAX_LOGGED_ERRORS_PER_LAUNCH + 5; i += 1) {
      logError(`Failure number ${String.fromCharCode(97 + i)}`, new Error('x'));
    }

    expect(sentry.captureException).toHaveBeenCalledTimes(MAX_LOGGED_ERRORS_PER_LAUNCH);
  });

  it('stay on the device without a DSN, and warnings never go', () => {
    quietConsole();
    const started = fakeSentry();
    startCrashReports(DSN, 'production', 'ios', undefined, started.load);
    logWarning('Crash reports are off', 'just a warning');
    expect(started.captureException).not.toHaveBeenCalled();

    startCrashReports(undefined, 'production', 'ios', undefined, started.load);
    logError('Could not open the store', new Error('no store'));

    expect(started.captureException).not.toHaveBeenCalled();
  });
});
