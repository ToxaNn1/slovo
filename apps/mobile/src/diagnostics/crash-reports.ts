import type { ErrorEvent, TransactionEvent } from '@sentry/react-native';

import { scrubbed } from './personal-data';

type SentryOptions = Parameters<typeof import('@sentry/react-native').init>[0];
/** An integration as Sentry's options take it. */
type Integration = Extract<NonNullable<SentryOptions>['integrations'], readonly unknown[]>[number];

/** The part of Sentry's SDK the app uses. A test gives a fake. */
export interface CrashReportsSdk {
  init(options: SentryOptions): void;
  appLoaded(): void;
  appStartIntegration(
    options?: Parameters<typeof import('@sentry/react-native').appStartIntegration>[0],
  ): Integration;
}

/** What the app tells crash reports after they start. */
export interface CrashReports {
  /** The first screen is drawn: the launch's app start ends here. */
  readonly appLoaded: () => void;
}

/**
 * The share of launches whose app start goes to Sentry, the only trace the
 * app sends (ADR 0048), so Якість has a p95 of the cold start while the spans
 * stay well under half of the plan's monthly quota.
 */
export const APP_START_SAMPLE_RATE = 0.1;

/** The op of the app start transaction and of every span in it. */
const APP_START_OP = 'app.start';

/**
 * The integrations Sentry adds once tracing is on that trace more than the
 * app start: screens and navigation, network requests with their URLs and
 * trace headers, taps, frames, stalls and render times.
 */
const NOT_APP_START = new Set([
  'ReactNativeTracing',
  'AppRegistry',
  'ExpoRouter',
  'NativeFrames',
  'StallTracking',
  'UserInteraction',
  'TimeToDisplay',
]);

/**
 * The event with nothing personal left: no user, request or breadcrumbs, no
 * device or server name, and its messages scrubbed. The stack's frames, the
 * device's model and the app's release stay, so the owner can find the bug.
 */
function withoutPersonalData({
  user: _user,
  request: _request,
  breadcrumbs: _breadcrumbs,
  server_name: _serverName,
  extra: _extra,
  ...event
}: ErrorEvent): ErrorEvent {
  const { message, exception, contexts } = event;
  if (message !== undefined) event.message = scrubbed(message);
  if (exception?.values !== undefined) {
    event.exception = {
      ...exception,
      values: exception.values.map((value) =>
        value.value === undefined ? value : { ...value, value: scrubbed(value.value) },
      ),
    };
  }
  if (contexts?.device !== undefined) {
    const { name: _name, ...device } = contexts.device;
    event.contexts = { ...contexts, device };
  }
  return event;
}

/**
 * The app start with nothing personal: no user, request, breadcrumbs, device
 * or server name, and only its own spans. Any other transaction is dropped,
 * so a screen, a tap or a request never leaves the phone.
 */
function appStartOnly({
  user: _user,
  request: _request,
  breadcrumbs: _breadcrumbs,
  server_name: _serverName,
  extra: _extra,
  ...event
}: TransactionEvent): TransactionEvent | null {
  const { contexts, spans } = event;
  if (contexts?.trace?.op !== APP_START_OP) return null;
  if (spans !== undefined) {
    event.spans = spans.filter(({ op }) => op?.startsWith(APP_START_OP) === true);
  }
  if (contexts.device !== undefined) {
    const { name: _name, ...device } = contexts.device;
    event.contexts = { ...contexts, device };
  }
  return event;
}

/** Crash reports that were not started: there is nothing to tell. */
const notStarted: CrashReports = { appLoaded: () => undefined };

/** Sentry's SDK, loaded only when it is used. */
function loadSentry(): CrashReportsSdk {
  // A plain require, so a build without a DSN never runs the SDK's module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('@sentry/react-native') as CrashReportsSdk;
}

/**
 * Starts reporting crashes and unhandled errors to Sentry, once, at launch.
 * Without a DSN (`EXPO_PUBLIC_SENTRY_DSN` in the build's environment) it
 * starts nothing and the app runs as before. The environment is the build's
 * EAS Update channel (`beta` for TestFlight, `production` for the App Store),
 * or `development` with none. Release-health sessions are on, so Sentry counts
 * crash-free sessions and users (ADR 0048); a session names only the install
 * Sentry's SDK makes up for it. On a sample of launches the app start alone is
 * traced, ended by `appLoaded` once the first screen is drawn: no screen,
 * navigation, tap or network request, and no trace header on any request.
 * Sentry gets no personal data: no default PII, user, IP address, email or
 * Account id, no breadcrumbs, and no session replay.
 */
export function startCrashReports(
  dsn: string | undefined,
  channel: string | null,
  load = loadSentry,
): CrashReports {
  if (dsn === undefined || dsn === '') return notStarted;
  const sentry = load();
  sentry.init({
    dsn,
    environment: channel === null || channel === '' ? 'development' : channel,
    // The React Native SDK takes `sendDefaultPii` and leaves out `dataCollection`.
    sendDefaultPii: false,
    maxBreadcrumbs: 0,
    beforeBreadcrumb: () => null,
    enableAutoSessionTracking: true,
    // On for the native layer, which measures the app start only with it;
    // the integrations below keep the app start alone.
    enableAutoPerformanceTracing: true,
    tracesSampleRate: APP_START_SAMPLE_RATE,
    tracePropagationTargets: [],
    enableUserInteractionTracing: false,
    enableCaptureFailedRequests: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    integrations: (defaults) => [
      ...defaults.filter(({ name }) => name !== 'AppStart' && !NOT_APP_START.has(name)),
      // Its own transaction, ended by `appLoaded`, with no screen to hang on.
      sentry.appStartIntegration({ standalone: true }),
    ],
    beforeSend: withoutPersonalData,
    beforeSendTransaction: appStartOnly,
  });
  return {
    appLoaded: () => {
      sentry.appLoaded();
    },
  };
}
