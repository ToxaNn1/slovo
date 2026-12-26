import { describe, expect, it, vi } from 'vitest';

import type { PostHogOptions } from 'posthog-react-native';

import {
  createPostHog,
  postHogAnalytics,
  type PostHogSdk,
  type PostHogSdkClient,
} from './posthog-analytics';

/** A PostHog client that keeps what it was given. */
function fakeClient() {
  const captured: unknown[][] = [];
  const personProperties: unknown[][] = [];
  const identified: string[] = [];
  let distinctId = 'posthog-made';
  const client: PostHogSdkClient & { optedOut: boolean } = {
    optedOut: false,
    ready: () => Promise.resolve(),
    setPersistedProperty: () => undefined,
    getDistinctId: () => distinctId,
    identify: (id) => {
      if (id !== undefined) distinctId = id;
      identified.push(id ?? '');
    },
    capture: (event, properties) => {
      captured.push([event, properties]);
    },
    setPersonProperties: (...args) => {
      personProperties.push(args);
    },
    optIn: () => {
      client.optedOut = false;
      return Promise.resolve();
    },
    optOut: () => {
      client.optedOut = true;
      return Promise.resolve();
    },
  };
  return { client, captured, personProperties, identified };
}

/**
 * PostHog's SDK as it behaves on the device: each event waits in a queue kept
 * on the device until a flush sends it, and a flush sends that queue whether
 * the client is opted out or not.
 */
function queueingSdk() {
  const sent: string[] = [];
  let queue: string[] = [];
  let optedOut = false;
  class PostHog {
    get optedOut() {
      return optedOut;
    }
    getDistinctId = () => 'install-1';
    identify = () => undefined;
    setPersonProperties = () => undefined;
    capture = (event: string) => {
      if (!optedOut) queue.push(event);
    };
    optIn = () => {
      optedOut = false;
      return Promise.resolve();
    };
    optOut = () => {
      optedOut = true;
      return Promise.resolve();
    };
    ready = () => Promise.resolve();
    setPersistedProperty = (key: string) => {
      if (key === 'queue') queue = [];
    };
  }
  const sdk: PostHogSdk = { PostHog, PostHogPersistedProperty: { Queue: 'queue' } };
  return {
    sdk,
    sent,
    flush: () => {
      sent.push(...queue);
      queue = [];
    },
  };
}

/**
 * PostHog's SDK before it has loaded its storage: opting in or out and each
 * capture wait, in order, until `load`, and `optedOut` answers the state saved.
 */
function loadingSdk() {
  const sent: string[] = [];
  let queue: string[] = [];
  let optedOut = false;
  const waiting: (() => void)[] = [];
  let loaded: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => {
    loaded = resolve;
  });
  class PostHog {
    get optedOut() {
      return optedOut;
    }
    getDistinctId = () => 'install-1';
    identify = () => undefined;
    setPersonProperties = () => undefined;
    capture = (event: string) => {
      waiting.push(() => {
        if (!optedOut) queue.push(event);
      });
    };
    optIn = () => {
      waiting.push(() => {
        optedOut = false;
      });
      return Promise.resolve();
    };
    optOut = () => {
      waiting.push(() => {
        optedOut = true;
      });
      return Promise.resolve();
    };
    ready = () => ready;
    setPersistedProperty = (key: string) => {
      if (key === 'queue') queue = [];
    };
  }
  const sdk: PostHogSdk = { PostHog, PostHogPersistedProperty: { Queue: 'queue' } };
  return {
    sdk,
    sent,
    load: async () => {
      for (const step of waiting.splice(0)) step();
      loaded();
      await ready;
      await Promise.resolve();
    },
    flush: () => {
      sent.push(...queue);
      queue = [];
    },
  };
}

const seen = { entryKind: 'word', rarity: 4, categoryId: 'human-body' } as const;

/** The test device, with no switch under test. */
const reader = { distinctId: 'install-1', edition: 'uk', signedIn: false, variants: {} };

describe('The PostHog adapter', () => {
  it('makes the client for the EU host with no session recording, autocapture or location', () => {
    const { client, captured } = fakeClient();
    const PostHog = vi.fn(function (_apiKey: string, _options: PostHogOptions) {
      return client;
    });
    const sdk: PostHogSdk = { PostHog, PostHogPersistedProperty: { Queue: 'queue' } };

    postHogAnalytics('phc_test', 'ios', (apiKey) => createPostHog(apiKey, sdk)).track(
      'seen',
      seen,
      reader,
    );

    expect(PostHog).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({
        host: 'https://eu.i.posthog.com',
        enableSessionReplay: false,
        captureAppLifecycleEvents: false,
        disableGeoip: true,
        flushAt: 1,
      }),
    );
    expect(captured).toEqual([
      ['seen', { ...seen, edition: 'uk', signedIn: false, platform: 'ios' }],
    ]);
  });

  it.each(['android', 'ios'] as const)(
    'sends the platform of the device it runs on, %s, with each event',
    (platform) => {
      const { client, captured } = fakeClient();
      const analytics = postHogAnalytics('phc_test', platform, () => client);

      analytics.track('seen', seen, reader);
      analytics.track('screenViewed', { screen: 'feed' }, reader);

      expect(captured.map(([, properties]) => properties)).toEqual([
        expect.objectContaining({ platform }),
        expect.objectContaining({ platform }),
      ]);
    },
  );

  it('makes no client until the first event, then captures it with its properties and the Edition', () => {
    const { client, captured } = fakeClient();
    const create = vi.fn(() => client);
    const analytics = postHogAnalytics('phc_test', 'ios', create);

    expect(create).not.toHaveBeenCalled();
    analytics.track('seen', seen, reader);

    expect(create).toHaveBeenCalledWith('phc_test');
    expect(captured).toEqual([
      ['seen', { ...seen, edition: 'uk', signedIn: false, platform: 'ios' }],
    ]);
  });

  it('keeps each questionnaire answer as a person property of the reader', () => {
    const { client, captured, personProperties } = fakeClient();
    const analytics = postHogAnalytics('phc_test', 'ios', () => client);

    analytics.track('questionnaireAnswered', { question: 'level', answer: 'good' }, reader);
    analytics.track('questionnaireAnswered', { question: 'why', answer: 'curiosity' }, reader);

    expect(captured).toEqual([
      [
        'questionnaireAnswered',
        { question: 'level', answer: 'good', edition: 'uk', signedIn: false, platform: 'ios' },
      ],
      [
        'questionnaireAnswered',
        { question: 'why', answer: 'curiosity', edition: 'uk', signedIn: false, platform: 'ios' },
      ],
    ]);
    expect(personProperties).toEqual([
      [{ questionnaire_level: 'good' }, undefined, false],
      [{ questionnaire_why: 'curiosity' }, undefined, false],
    ]);
  });

  it('sets no person property for any other event', () => {
    const { client, personProperties } = fakeClient();
    const analytics = postHogAnalytics('phc_test', 'ios', () => client);

    analytics.track('seen', seen, reader);
    analytics.track('laterQuestionAnswered', { question: 'wordGoalChoice', answer: '10' }, reader);

    expect(personProperties).toEqual([]);
  });

  it('opts out when sharing is turned off and back in at the next event', () => {
    const { client, captured } = fakeClient();
    const analytics = postHogAnalytics('phc_test', 'ios', () => client);
    analytics.track('seen', seen, reader);

    analytics.stop();
    expect(client.optedOut).toBe(true);

    analytics.track('screenViewed', { screen: 'feed' }, reader);
    expect(client.optedOut).toBe(false);
    expect(captured).toHaveLength(2);
  });

  it('names the reader by the Install id once and sends signedIn and the Variants with each event', () => {
    const { client, captured, identified } = fakeClient();
    const analytics = postHogAnalytics('phc_test', 'ios', () => client);
    const testing = {
      distinctId: 'install-1',
      edition: 'uk',
      signedIn: true,
      variants: { variant_gameTimed: 'b' },
    };

    analytics.track('seen', seen, testing);
    analytics.track('screenViewed', { screen: 'feed' }, testing);

    expect(identified).toEqual(['install-1']);
    expect(captured).toEqual([
      ['seen', { ...seen, edition: 'uk', signedIn: true, platform: 'ios', variant_gameTimed: 'b' }],
      [
        'screenViewed',
        { screen: 'feed', edition: 'uk', signedIn: true, platform: 'ios', variant_gameTimed: 'b' },
      ],
    ]);
  });

  it('makes no client without a key', () => {
    const create = vi.fn(() => fakeClient().client);
    postHogAnalytics(undefined, 'ios', create).track('seen', seen, reader);

    expect(create).not.toHaveBeenCalled();
  });

  it('sends nothing that waited in the queue once sharing is turned off', async () => {
    const { sdk, sent, flush } = queueingSdk();
    const analytics = postHogAnalytics('phc_test', 'ios', (apiKey) => createPostHog(apiKey, sdk));

    analytics.track('seen', seen, reader);
    analytics.stop();
    await Promise.resolve();
    flush();

    expect(sent).toEqual([]);
  });

  it('sends the events of a reader who shares again', async () => {
    const { sdk, sent, flush } = queueingSdk();
    const analytics = postHogAnalytics('phc_test', 'ios', (apiKey) => createPostHog(apiKey, sdk));

    analytics.track('seen', seen, reader);
    analytics.stop();
    analytics.track('seen', seen, reader);
    await Promise.resolve();
    flush();

    expect(sent).toEqual(['seen']);
  });

  it('sends the first event of a reader who shares again before the client has loaded', async () => {
    const { sdk, sent, load, flush } = loadingSdk();
    const analytics = postHogAnalytics('phc_test', 'ios', (apiKey) => createPostHog(apiKey, sdk));

    analytics.track('seen', seen, reader);
    analytics.stop();
    analytics.track('laterQuestionAnswered', { question: 'wordGoalChoice', answer: '10' }, reader);
    await load();
    flush();

    expect(sent.at(-1)).toBe('laterQuestionAnswered');
  });
});
