import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { UpdateChannel } from '@slovo/contracts';
import { createFakeBackend, seedUserState } from '@slovo/core/testing';

import { edition } from '../edition/edition';
import { openOnce } from '../opening';

const mockPostHogAnalytics = jest.fn((_apiKey: string | undefined, _platform: string) => ({
  track: () => undefined,
  stop: () => undefined,
}));
jest.mock('../analytics/posthog-analytics', () => ({ postHogAnalytics: mockPostHogAnalytics }));
// The Language Pack opens from the device's SQLite, which these tests need nothing of.
jest.mock('../content-update/language-pack', () => ({
  languagePackOpening: () => ({ opened: () => new Promise(() => undefined) }),
}));

const KEY = 'phc_test';
const saved = { ...process.env };

beforeEach(() => {
  mockPostHogAnalytics.mockClear();
  Object.assign(process.env, { EXPO_PUBLIC_POSTHOG_KEY: KEY });
});

afterEach(() => {
  process.env = { ...saved };
});

/** The PostHog key and platform a build's Shell sends its Analytics with. */
async function analyticsOf({
  api,
  updateChannel,
}: {
  api: string;
  updateChannel: UpdateChannel | undefined;
}) {
  Object.assign(process.env, { EXPO_PUBLIC_SLOVO_API_URL: api });
  const clock = { now: () => new Date('2026-10-13T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };
  let createShell: typeof import('./app-shell').createShell | undefined;
  // The port is made once per app run, so each build gets an app run of its own.
  jest.isolateModules(() => {
    ({ createShell } = jest.requireActual<typeof import('./app-shell')>('./app-shell'));
  });
  const shell = createShell?.(edition.id, {
    backend: createFakeBackend({ clock }).backend,
    clock,
    schedule: (run) => {
      const timer = setTimeout(run, 0);
      return () => {
        clearTimeout(timer);
      };
    },
    random: { next: () => 0.5 },
    userState: openOnce(
      async () => ({ kind: 'stored', userState: await seedUserState({}, { clock }) }) as const,
      { onError: () => undefined },
    ),
    device: { appVersion: '1.2.3', platform: 'android', updateChannel, deviceModel: '' },
    writeWidgetSnapshot: () => undefined,
  });
  // The sending of the Community Counters opens over the device ports, and so over the Analytics.
  await shell?.counterSending.opened();
  return mockPostHogAnalytics.mock.calls;
}

describe('the Analytics of a build', () => {
  const production = 'https://api.slovoapp.org';

  it.each([
    { build: 'a production build', updateChannel: 'production' as const },
    { build: 'a build with no Update channel', updateChannel: undefined },
  ])('go to PostHog from $build', async ({ updateChannel }) => {
    expect(await analyticsOf({ api: production, updateChannel })).toEqual([[KEY, 'android']]);
  });

  it('never leave a beta build, which runs against production', async () => {
    expect(await analyticsOf({ api: production, updateChannel: 'beta' })).toEqual([
      [undefined, 'android'],
    ]);
  });

  it('never leave a build against the Staging Deployment, whatever its Update channel', async () => {
    expect(
      await analyticsOf({ api: 'https://staging.slovoapp.org', updateChannel: 'production' }),
    ).toEqual([[undefined, 'android']]);
  });
});
