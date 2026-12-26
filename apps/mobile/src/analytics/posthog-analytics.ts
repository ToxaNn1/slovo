import type { AnalyticsEvent, AnalyticsEvents, AnalyticsPort } from '@slovo/core';
import type { PostHog, PostHogOptions } from 'posthog-react-native';

/** What the adapter uses of PostHog's client. */
export interface PostHogClient extends Pick<
  PostHog,
  'capture' | 'identify' | 'getDistinctId' | 'setPersonProperties' | 'optIn' | 'optedOut'
> {
  /** Opts the client out and drops every event still waiting in its queue. */
  optOut(): void;
}

/** What `createPostHog` uses of the client PostHog's SDK makes. */
export type PostHogSdkClient = Pick<
  PostHog,
  | 'capture'
  | 'identify'
  | 'getDistinctId'
  | 'setPersonProperties'
  | 'optIn'
  | 'optOut'
  | 'optedOut'
  | 'ready'
> & {
  /** Clears, with `null`, a value the client keeps on the device, by its `PostHogPersistedProperty`. */
  setPersistedProperty(key: string, value: null): void;
};

/** PostHog's project in the EU (ADR 0068). */
const POSTHOG_EU_HOST = 'https://eu.i.posthog.com';

/** What the adapter uses of PostHog's SDK: its client's constructor and the key of its event queue. */
export interface PostHogSdk {
  readonly PostHog: new (apiKey: string, options: PostHogOptions) => PostHogSdkClient;
  readonly PostHogPersistedProperty: { readonly Queue: string };
}

/**
 * PostHog's client, made when the first event is sent: the EU host, with no
 * session recording, no lifecycle or screen autocapture, no surveys, no
 * preloaded feature flags and no location from the IP address. Each event is
 * sent at once, but one whose send failed stays in the queue PostHog keeps on
 * the device and goes again at its next flush, which runs at every change of
 * the app's state whether the client is opted out or not. So opting out also
 * clears that queue: at once, and again once the client has loaded its
 * storage, unless the reader shares again meanwhile (ADR 0068). Until then
 * `optedOut` answers the last choice asked for, not the one saved before.
 */
export function createPostHog(
  apiKey: string,
  // A plain require, so a build without a key, or a reader who never shares, never runs the SDK.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  sdk: PostHogSdk = require('posthog-react-native') as typeof import('posthog-react-native'),
): PostHogClient {
  const client = new sdk.PostHog(apiKey, {
    host: POSTHOG_EU_HOST,
    enableSessionReplay: false,
    captureAppLifecycleEvents: false,
    disableSurveys: true,
    preloadFeatureFlags: false,
    disableGeoip: true,
    flushAt: 1,
  });
  const queue = sdk.PostHogPersistedProperty.Queue;
  // The client applies an opt-in or opt-out only once it has loaded its
  // storage, so the last one asked for answers `optedOut` until then.
  let asked: boolean | undefined;
  return {
    get optedOut() {
      return asked ?? client.optedOut;
    },
    getDistinctId: () => client.getDistinctId(),
    identify: (...args) => {
      client.identify(...args);
    },
    capture: (...args) => {
      client.capture(...args);
    },
    setPersonProperties: (...args) => {
      client.setPersonProperties(...args);
    },
    optIn: () => {
      asked = false;
      return client.optIn();
    },
    optOut() {
      asked = true;
      void client.optOut();
      client.setPersistedProperty(queue, null);
      void client.ready().then(() => {
        if (client.optedOut) client.setPersistedProperty(queue, null);
      });
    },
  };
}

/** A questionnaire answer as a person property of the reader: `questionnaire_<question>`. */
function questionnaireAnswer(
  event: AnalyticsEvent,
  properties: AnalyticsEvents[AnalyticsEvent],
): Record<string, string> | undefined {
  if (event !== 'questionnaireAnswered' || !('question' in properties)) return undefined;
  return { [`questionnaire_${properties.question}`]: properties.answer };
}

/**
 * The Core's Analytics port over PostHog. The Core calls it only while the
 * reader shares their anonymous statistics, so the client is made at the
 * first event, never while sharing is off from launch. Turning sharing off
 * opts the client out and drops the events still waiting; the next event, once it is on again, opts it back in.
 * The Install id is the distinct id (ADR 0068, 0089): the client is told it
 * once, when its own differs. Each event carries the Variant of every switch
 * under test as `variant_<feature>`. A questionnaire answer is also kept as a
 * person property, `questionnaire_<question>`, without reloading feature flags.
 * Without a key (`EXPO_PUBLIC_POSTHOG_KEY` in the build's environment) it
 * sends nothing.
 */
export function postHogAnalytics(
  apiKey: string | undefined,
  create: (apiKey: string) => PostHogClient = createPostHog,
): AnalyticsPort {
  if (apiKey === undefined || apiKey === '')
    return { track: () => undefined, stop: () => undefined };
  let client: PostHogClient | undefined;
  return {
    track(event, properties, reader) {
      client ??= create(apiKey);
      if (client.optedOut) void client.optIn();
      if (client.getDistinctId() !== reader.distinctId) client.identify(reader.distinctId);
      client.capture(event, {
        ...properties,
        edition: reader.edition,
        signedIn: reader.signedIn,
        ...reader.variants,
      });
      const answer = questionnaireAnswer(event, properties);
      if (answer !== undefined) client.setPersonProperties(answer, undefined, false);
    },
    stop() {
      client?.optOut();
    },
  };
}

/**
 * The app's Analytics port. A build against the Staging Deployment sends
 * nothing (ADR 0168): eas.json can't blank the key of the EAS environment.
 */
export const deviceAnalytics = postHogAnalytics(
  process.env.EXPO_PUBLIC_SLOVO_API_URL === 'https://staging.slovoapp.org'
    ? undefined
    : process.env.EXPO_PUBLIC_POSTHOG_KEY,
);
